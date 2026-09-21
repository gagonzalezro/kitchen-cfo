// src/domain/engine/calculateWeeklyMetrics.ts
// Kitchen CFO AI-v2 — Domain Engine Core
// Produces WeeklyMetricsJSON from raw DB data.
// DETERMINISTIC. ZERO LLM. ZERO I/O.
// src/domain/ NEVER imports from src/services/ or src/lib/

import { Decimal } from "decimal.js";
import type {
  WeeklyMetricsJSON,
  EngineMode,
  MarginDropAlert,
  PurchaseExcessAlert,
  WinMetric,
  IngredientMetric,
  ActionFollowUp,
  VarianceBreakdown,
  RecoverableBreakdownItem,
  SupplierRecommendation,
  HealthcheckAlert,
} from "@/domain/types";
import { RULES } from "@/domain/config/rules";
import { validateRecipeCoverage } from "@/domain/prep/validateRecipeCoverage";
import { computeRecoverableMargin } from "@/domain/finance/computeRecoverableMargin";
import { selectEngineMode } from "@/domain/engine/selectEngineMode";
import { computeDCI, buildConfidenceMap } from "@/domain/engine/computeDCI";
import { detectPriceVariance } from "@/domain/engine/detectors/detectPriceVariance";
import { detectPurchaseAnomalies } from "@/domain/engine/detectors/detectPurchaseAnomalies";
import { detectUsageDrift } from "@/domain/engine/detectors/detectUsageDrift";
import { detectRecipeDrift } from "@/domain/engine/detectors/detectRecipeDrift";
import { detectPrepLoss } from "@/domain/engine/detectors/detectPrepLoss";

// ─── Input Types (pre-queried from DB) ───

export interface EngineInput {
  restaurant: {
    id: string;
    name: string;
    foodCostTargetPct: number;
    ownerEmail?: string | null;
    chefEmail?: string | null;
    concept?: string | null;
    chefPhone?: string | null;
    ownerPhone?: string | null;
  };
  weekStart: string; // YYYY-MM-DD
  weekEnd: string;   // YYYY-MM-DD

  salesLines: SalesLineData[];
  salesDaysCount: number; // distinct dates with sales (1-7)

  purchaseLines: PurchaseLineData[];

  ingredients: IngredientData[];

  previousReport?: {
    foodCostRealPct: number;
    varianceAud: number | null;
    salesTotal: number;
    salesDaysCount?: number;
    suggestedChefActions?: string[];
  } | null;

  /** Previous week's purchase lines — for price variance detection (D-MM-5) */
  previousPurchaseLines?: PurchaseLineData[];

  /**
   * Prior weeks' purchase lines for anomaly baseline.
   * Each entry is an array of PurchaseLineData for that week. Newest first.
   */
  priorWeeksPurchaseLines?: PurchaseLineData[][];

  /**
   * Prior weeks' per-ingredient expected vs actual for recipe drift detection.
   * Each entry = one week (newest first). Map<ingredientId, { expected, actual }>.
   * Only needed for RECIPE_LIGHT + FULL_VARIANCE modes.
   */
  priorWeeksIngredientUsage?: Map<string, { expectedQty: number; actualQty: number }>[];

  /**
   * Detectors to skip (from feature flags). If a detector's flag id is in this
   * set, the detector call is bypassed and an empty result is returned.
   * E.g. new Set(["detector.priceVariance", "detector.prepLoss"])
   */
  disabledDetectors?: Set<string>;
}

export interface SalesLineData {
  date: string;
  posItemId: string;
  quantity: number;
  revenue: number; // AUD
  recipeIngredients: {
    ingredientId: string;
    quantityEP: number;   // EP quantity per recipe serving
    recipeFactor: number; // from PosItemRecipe.recipeFactor
    yieldPct: number;     // ingredient's yield
  }[];
}

export interface PurchaseLineData {
  ingredientId: string;
  baseQuantity: number;  // normalized to base unit
  baseUnitCost: number;  // AUD per base unit
  totalCost: number;     // AUD
}

export interface IngredientData {
  id: string;
  name: string;
  baseUnit: string;
  defaultYieldPct: number;
  currentPriceAP: number;
}

// ─── Guardrail Errors ───

export class EngineGuardrailError extends Error {
  constructor(
    message: string,
    public readonly code: "ABORT_SALES" | "ABORT_RECIPE_COVERAGE"
  ) {
    super(message);
    this.name = "EngineGuardrailError";
  }
}

// ─── Helpers ───

/** Aggregate purchase lines into Map<ingredientId, { qty, cost, name }> */
function aggregatePurchases(
  lines: PurchaseLineData[],
  ingredientMap: Map<string, IngredientData>,
): Map<string, { qty: Decimal; cost: Decimal; name: string }> {
  const result = new Map<string, { qty: Decimal; cost: Decimal; name: string }>();
  for (const pl of lines) {
    const existing = result.get(pl.ingredientId);
    const name = ingredientMap.get(pl.ingredientId)?.name ?? pl.ingredientId;
    if (existing) {
      existing.qty = existing.qty.plus(pl.baseQuantity);
      existing.cost = existing.cost.plus(pl.totalCost);
    } else {
      result.set(pl.ingredientId, {
        qty: new Decimal(pl.baseQuantity),
        cost: new Decimal(pl.totalCost),
        name,
      });
    }
  }
  return result;
}

/**
 * v2.1 unit rule: kg totals aggregate mass-compatible units only (KG/G → KG).
 * L/ML/EACH are never mixed into kg totals; AUD stays additive.
 */
function isMassUnit(unit: string): boolean {
  return unit === "KG" || unit === "G";
}

function toKg(qty: Decimal, unit: string): Decimal {
  if (unit === "G") return qty.div(1000);
  return qty; // KG
}

function buildHealthcheck(params: {
  recipeCoveragePct: number;
  dci: "HIGH" | "MEDIUM" | "LOW";
  dciReasons: string[];
  dciPurchaseCoverage: number;
  priceVarianceDetailsCount: number;
  usageVarianceDetailsCount: number;
}): HealthcheckAlert[] {
  const alerts: HealthcheckAlert[] = [];

  if (params.recipeCoveragePct < 80) {
    alerts.push({
      code: "INCOMPLETE_RECIPES",
      severity: params.recipeCoveragePct < 40 ? "critical" : "watch",
      title: "Recipe coverage is incomplete",
      detail: `${params.recipeCoveragePct.toFixed(1)}% of revenue is recipe-mapped.`,
      action: "Complete recipe coverage before treating usage variance as exact.",
    });
  }

  if (params.dciPurchaseCoverage < 70) {
    alerts.push({
      code: "LOW_COVERAGE",
      severity: params.dciPurchaseCoverage < 50 ? "critical" : "watch",
      title: "Purchase coverage is low",
      detail: `${params.dciPurchaseCoverage.toFixed(1)}% of active ingredients had purchases this week.`,
      action: "Import missing purchase lines to reduce unexplained variance.",
    });
  }

  if (params.dci !== "HIGH") {
    alerts.push({
      code: "DCI_BIAS",
      severity: params.dci === "LOW" ? "critical" : "watch",
      title: "Data confidence is degraded",
      detail: params.dciReasons[0] ?? `DCI is ${params.dci}.`,
      action: "Use the report directionally and improve coverage before making large changes.",
    });
  }

  if (params.priceVarianceDetailsCount === 0 && params.usageVarianceDetailsCount === 0) {
    alerts.push({
      code: "HIGH_CONCENTRATION",
      severity: "info",
      title: "Variance is weakly decomposed",
      detail: "No strong price or usage driver cleared the detector thresholds.",
      action: "Review unexplained variance and improve recipe/purchase fidelity.",
    });
  }

  return alerts;
}

function buildSupplierRecommendations(
  priceVarianceDetails: WeeklyMetricsJSON["priceVarianceDetails"],
): SupplierRecommendation[] {
  return priceVarianceDetails
    .filter((detail) => detail.impactAud > 0)
    .slice(0, 3)
    .map((detail, index) => ({
      ingredientId: detail.ingredientId,
      ingredientName: detail.ingredientName,
      recommendation:
        index === 0
          ? "renegotiate_cost"
          : index === 1
            ? "compare_supplier"
            : "review_price",
      reason: `Price moved ${detail.priceDeltaPct > 0 ? "+" : ""}${detail.priceDeltaPct.toFixed(1)}% versus the previous purchase.`,
      impactAud: detail.impactAud,
    }));
}

// ─── Main Engine Function ───

export function calculateWeeklyMetrics(input: EngineInput): WeeklyMetricsJSON {
  const {
    restaurant,
    weekStart,
    weekEnd,
    salesLines,
    salesDaysCount,
    purchaseLines,
    ingredients,
  } = input;

  // ─── G1: Sales guardrail ───
  const salesTotal = salesLines.reduce(
    (sum, sl) => sum.plus(sl.revenue),
    new Decimal(0)
  );

  if (salesTotal.lessThanOrEqualTo(0)) {
    throw new EngineGuardrailError(
      "Sales total is zero or negative. Cannot generate report.",
      "ABORT_SALES"
    );
  }

  const salesLineCount = salesLines.length;

  // ─── Recipe Coverage Validation (G2-G4) ───
  const mappedRevenue = salesLines.reduce((sum, sl) => {
    if (sl.recipeIngredients.length > 0) {
      return sum.plus(sl.revenue);
    }
    return sum;
  }, new Decimal(0));

  const coverageResult = validateRecipeCoverage(
    mappedRevenue.toNumber(),
    salesTotal.toNumber()
  );

  // ─── Engine Mode Selection (auto, D-MM-1) ───
  const engineMode: EngineMode = selectEngineMode({
    recipeCoveragePct: coverageResult.recipeCoveragePct,
  });

  // Degraded mode = INGREDIENT_INTELLIGENCE (no theoretical baseline)
  const degradedMode = engineMode === "INGREDIENT_INTELLIGENCE";

  // ─── Narrative Notes (guardrails for LLM/composer) ───
  const narrativeNotes: string[] = [];
  if (degradedMode) {
    narrativeNotes.push("No recipes available — operating in anomaly detection mode");
  } else if (engineMode === "RECIPE_LIGHT") {
    narrativeNotes.push(`Recipe coverage ${coverageResult.recipeCoveragePct.toFixed(0)}% — variance estimates have moderate confidence`);
  }
  if (salesDaysCount < 7) {
    narrativeNotes.push(`Sales data covers ${salesDaysCount}/7 days`);
  }

  // ─── Theoretical Food Cost ───
  const ingredientConsumption = new Map<string, Decimal>();

  if (!degradedMode) {
    for (const sl of salesLines) {
      for (const ri of sl.recipeIngredients) {
        const apConsumption = new Decimal(ri.quantityEP)
          .mul(ri.recipeFactor)
          .mul(sl.quantity)
          .div(new Decimal(ri.yieldPct).div(100));

        const existing =
          ingredientConsumption.get(ri.ingredientId) ?? new Decimal(0);
        ingredientConsumption.set(ri.ingredientId, existing.plus(apConsumption));
      }
    }
  }

  const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));

  let foodCostTheoreticalAud = new Decimal(0);
  if (!degradedMode) {
    for (const [ingId, apQty] of ingredientConsumption) {
      const ing = ingredientMap.get(ingId);
      if (ing) {
        foodCostTheoreticalAud = foodCostTheoreticalAud.plus(
          apQty.mul(ing.currentPriceAP)
        );
      }
    }
  }

  // ─── Real Food Cost ───
  const foodCostRealAud = purchaseLines.reduce(
    (sum, pl) => sum.plus(pl.totalCost),
    new Decimal(0)
  );

  // ─── Percentages ───
  const foodCostTheoreticalPct = degradedMode
    ? new Decimal(0)
    : foodCostTheoreticalAud.div(salesTotal).mul(100);
  const foodCostRealPct = foodCostRealAud.div(salesTotal).mul(100);

  // ─── Variance ───
  // v2.1: unavailable theoretical baseline → null, never 0-as-unknown.
  const variancePct = degradedMode
    ? null
    : foodCostRealPct.minus(foodCostTheoreticalPct);
  const varianceAud = degradedMode
    ? null
    : foodCostRealAud.minus(foodCostTheoreticalAud);

  const varianceDirection: "OVER" | "UNDER" | "ON_TARGET" = degradedMode
    ? "ON_TARGET"
    : varianceAud!.greaterThan(RULES.VARIANCE_OVER_THRESHOLD_AUD)
      ? "OVER"
      : varianceAud!.lessThan(RULES.VARIANCE_UNDER_THRESHOLD_AUD)
        ? "UNDER"
        : "ON_TARGET";

  // ─── Purchase aggregation per ingredient ───
  const purchaseByIngredient = aggregatePurchases(purchaseLines, ingredientMap);

  // ─── Purchase Excess vs Theoretical + Per-Ingredient Breakdown ───
  let totalPurchasesAP_kg = new Decimal(0);
  let totalTheoreticalAP_kg = new Decimal(0);
  let totalPurchaseExcessAud = new Decimal(0);
  let hasMassIngredient = false;

  const ingredientBreakdown: IngredientMetric[] = [];
  const purchaseExcessFlags: PurchaseExcessAlert[] = [];
  const topMarginDrops: MarginDropAlert[] = [];
  const wins: WinMetric[] = [];

  // G7: suppress purchase excess flags if purchase coverage LOW
  const dciPurchaseCoverage =
    ingredients.length > 0
      ? new Decimal(purchaseByIngredient.size)
          .div(ingredients.length)
          .mul(100)
          .toDecimalPlaces(1)
          .toNumber()
      : 0;
  const purchaseCoverageIsLow =
    dciPurchaseCoverage < RULES.PURCHASE_EXCESS_SUPPRESS_PURCHASE_COVERAGE_PCT;

  for (const ing of ingredients) {
    const theoreticalAP =
      ingredientConsumption.get(ing.id) ?? new Decimal(0);
    const purchased = purchaseByIngredient.get(ing.id);
    const purchasedAP = purchased?.qty ?? new Decimal(0);
    const purchasedCost = purchased?.cost ?? new Decimal(0);

    // v2.1: kg totals aggregate mass-compatible units only — never mix L/ML/EACH.
    if (isMassUnit(ing.baseUnit)) {
      hasMassIngredient = true;
      totalPurchasesAP_kg = totalPurchasesAP_kg.plus(toKg(purchasedAP, ing.baseUnit));
      totalTheoreticalAP_kg = totalTheoreticalAP_kg.plus(toKg(theoreticalAP, ing.baseUnit));
    }

    const differenceAP = purchasedAP.minus(theoreticalAP);
    const costTheoretical = theoreticalAP.mul(ing.currentPriceAP);
    const varianceIngAud = purchasedCost.minus(costTheoretical);

    ingredientBreakdown.push({
      ingredientName: ing.name,
      ingredientId: ing.id,
      baseUnit: ing.baseUnit as IngredientMetric["baseUnit"],
      currentPriceAP: ing.currentPriceAP,
      yieldPct: ing.defaultYieldPct,
      theoreticalConsumptionAP: theoreticalAP.toDecimalPlaces(4).toNumber(),
      actualPurchasedAP: purchasedAP.toDecimalPlaces(4).toNumber(),
      differenceAP: differenceAP.toDecimalPlaces(4).toNumber(),
      costTheoreticalAud: costTheoretical.toDecimalPlaces(2).toNumber(),
      costActualAud: purchasedCost.toDecimalPlaces(2).toNumber(),
      varianceAud: varianceIngAud.toDecimalPlaces(2).toNumber(),
    });

    // Purchase excess flags (G7: suppress if purchase coverage low; skip in degraded mode)
    // This is NOT waste — it's purchases exceeding theoretical consumption.
    // Real waste requires stock counts: opening + purchases - closing - theoretical.
    // This flag signals: investigate (portioning, spoilage, stock build, recipe gaps).
    if (!degradedMode && !purchaseCoverageIsLow && purchasedAP.greaterThan(0)) {
      const excessPct = differenceAP.div(purchasedAP).mul(100);
      const excessAud = differenceAP.mul(ing.currentPriceAP);

      if (excessPct.greaterThan(RULES.PURCHASE_EXCESS_FLAG_THRESHOLD_PCT)) {
        purchaseExcessFlags.push({
          ingredientName: ing.name,
          ingredientId: ing.id,
          purchasedAP_kg: purchasedAP.toDecimalPlaces(2).toNumber(),
          theoreticalAP_kg: theoreticalAP.toDecimalPlaces(2).toNumber(),
          differenceKg: differenceAP.toDecimalPlaces(2).toNumber(),
          excessPct: excessPct.toDecimalPlaces(2).toNumber(),
          estimatedExcessAud: excessAud.toDecimalPlaces(2).toNumber(),
        });
        totalPurchaseExcessAud = totalPurchaseExcessAud.plus(excessAud.isPositive() ? excessAud : new Decimal(0));
      }
    }

    // Margin drop alerts (skip in degraded mode)
    if (!degradedMode && varianceIngAud.greaterThan(RULES.VARIANCE_OVER_THRESHOLD_AUD)) {
      topMarginDrops.push({
        ingredientName: ing.name,
        ingredientId: ing.id,
        priceAPPrevious: ing.currentPriceAP,
        priceAPCurrent:
          purchasedAP.greaterThan(0)
            ? purchasedCost.div(purchasedAP).toDecimalPlaces(2).toNumber()
            : ing.currentPriceAP,
        priceChangePct: purchasedAP.greaterThan(0) && ing.currentPriceAP > 0
          ? purchasedCost.div(purchasedAP).minus(ing.currentPriceAP)
              .div(ing.currentPriceAP).mul(100).toDecimalPlaces(1).toNumber()
          : 0,
        marginPrevPct: costTheoretical.greaterThan(0)
          ? costTheoretical.div(salesTotal).mul(100).toDecimalPlaces(2).toNumber()
          : 0,
        marginCurrPct: purchasedCost.greaterThan(0)
          ? purchasedCost.div(salesTotal).mul(100).toDecimalPlaces(2).toNumber()
          : 0,
        weeklyImpactAud: varianceIngAud.toDecimalPlaces(2).toNumber(),
      });
    }

    // Wins (skip in degraded mode)
    if (!degradedMode && varianceIngAud.lessThan(RULES.WIN_THRESHOLD_AUD)) {
      wins.push({
        metric: `${ing.name}: $${varianceIngAud.abs().toDecimalPlaces(0)} under theoretical`,
        impactAud: varianceIngAud.abs().toDecimalPlaces(2).toNumber(),
      });
    }
  }

  // Sort by impact, limit to top N
  topMarginDrops.sort((a, b) => b.weeklyImpactAud - a.weeklyImpactAud);
  purchaseExcessFlags.sort((a, b) => b.estimatedExcessAud - a.estimatedExcessAud);

  const topDrops = topMarginDrops.slice(0, RULES.TOP_MARGIN_DROPS);
  const topPurchaseExcess = purchaseExcessFlags.slice(0, RULES.TOP_PURCHASE_EXCESS_FLAGS);
  // topWins deferred — action follow-up may add more wins below

  // ─── Purchase Excess totals (NOT waste — requires stock counts) ───
  // v2.1: null when baseline unavailable or no mass-compatible ingredients.
  const totalPurchaseExcess_kg: Decimal | null =
    degradedMode || !hasMassIngredient
      ? null
      : Decimal.max(0, totalPurchasesAP_kg.minus(totalTheoreticalAP_kg));
  const totalPurchaseExcessPct: Decimal | null =
    degradedMode || !hasMassIngredient || totalPurchasesAP_kg.isZero() || !totalPurchaseExcess_kg
      ? null
      : totalPurchaseExcess_kg.div(totalPurchasesAP_kg).mul(100);
  const totalPurchasesAPorNull: Decimal | null =
    degradedMode || !hasMassIngredient ? null : totalPurchasesAP_kg;
  const totalTheoreticalAPorNull: Decimal | null =
    degradedMode || !hasMassIngredient ? null : totalTheoreticalAP_kg;
  const totalPurchaseExcessAudOrNull: Decimal | null = degradedMode
    ? null
    : totalPurchaseExcessAud;

  // ─── DCI ───
  const dciResult = computeDCI({
    salesDays: salesDaysCount,
    purchasedIngredientCount: purchaseByIngredient.size,
    totalActiveIngredients: ingredients.length,
    recipeCoveragePct: coverageResult.recipeCoveragePct,
  });

  // Degraded mode: force DCI LOW + cap score at degraded threshold
  if (degradedMode) {
    dciResult.level = "LOW";
    dciResult.score = Math.min(dciResult.score, RULES.DCI_SCORE_CAP_DEGRADED);
    dciResult.reasons.unshift(
      "Recipe coverage below 30% — operating in degraded mode. Only actual purchase pressure is available, not theoretical variance."
    );
  }

  // G3: Force DCI LOW if recipe coverage is LOW + cap score ≤ 59
  if (!degradedMode && coverageResult.status === "LOW") {
    dciResult.level = "LOW";
    dciResult.score = Math.min(dciResult.score, RULES.DCI_SCORE_MEDIUM - 1);
    if (coverageResult.reason) {
      dciResult.reasons.unshift(coverageResult.reason);
    }
  }
  // G4: Add warning if recipe coverage is WARNING
  if (coverageResult.status === "WARNING" && coverageResult.reason) {
    dciResult.reasons.push(coverageResult.reason);
  }

  // ─── Per-Metric Confidence ───
  const confidence = buildConfidenceMap(
    engineMode,
    dciResult.level,
    dciPurchaseCoverage,
    !!input.previousReport,
  );

  // ─── Detectors (all modes — only need purchases) ───
  const currentPurchaseAgg = aggregatePurchases(purchaseLines, ingredientMap);

  const disabled = input.disabledDetectors ?? new Set<string>();

  // Price variance: compare with previous week's purchases
  const priceVarianceDetails = !disabled.has("detector.priceVariance")
    ? detectPriceVariance({
        currentPurchases: currentPurchaseAgg,
        previousPurchases: input.previousPurchaseLines
          ? aggregatePurchases(input.previousPurchaseLines, ingredientMap)
          : new Map(),
      })
    : [];

  // Purchase anomalies: compare with baseline from prior weeks
  const priorWeeksPurchaseAggs = (input.priorWeeksPurchaseLines ?? []).map(
    (lines) => {
      const agg = new Map<string, { qty: Decimal; cost: Decimal }>();
      for (const pl of lines) {
        const existing = agg.get(pl.ingredientId);
        if (existing) {
          existing.qty = existing.qty.plus(pl.baseQuantity);
          existing.cost = existing.cost.plus(pl.totalCost);
        } else {
          agg.set(pl.ingredientId, {
            qty: new Decimal(pl.baseQuantity),
            cost: new Decimal(pl.totalCost),
          });
        }
      }
      return agg;
    }
  );

  const purchaseAnomalies = !disabled.has("detector.purchaseAnomalies")
    ? detectPurchaseAnomalies({
        currentPurchases: currentPurchaseAgg,
        priorWeeksPurchases: priorWeeksPurchaseAggs,
      })
    : [];

  // ─── V1.1 Detectors (RECIPE_LIGHT + FULL_VARIANCE only) ───
  const usageVarianceDetails = !degradedMode && !disabled.has("detector.usageDrift")
    ? detectUsageDrift({
        expectedConsumption: ingredientConsumption,
        actualPurchases: currentPurchaseAgg,
      })
    : [];

  // Recipe drift: needs prior weeks' ingredient-level expected vs actual
  const recipeDriftFlags = !degradedMode && !disabled.has("detector.recipeDrift") && input.priorWeeksIngredientUsage
    ? (() => {
        const history = new Map<string, {
          name: string;
          recipeUsagePerServing: number | null;
          weeks: { expectedQty: number; actualQty: number }[];
        }>();

        // Current week
        for (const ing of ingredients) {
          const expected = ingredientConsumption.get(ing.id);
          const actual = currentPurchaseAgg.get(ing.id);
          if (!expected && !actual) continue;

          history.set(ing.id, {
            name: ing.name,
            recipeUsagePerServing: null, // per-serving not available at aggregate level
            weeks: [{
              expectedQty: expected?.toNumber() ?? 0,
              actualQty: actual?.qty.toNumber() ?? 0,
            }],
          });
        }

        // Prior weeks
        for (const weekUsage of input.priorWeeksIngredientUsage) {
          for (const [ingId, usage] of weekUsage) {
            const existing = history.get(ingId);
            if (existing) {
              existing.weeks.push(usage);
            }
          }
        }

        return detectRecipeDrift({ ingredientHistory: history });
      })()
    : [];

  // ─── Prep Loss Signals (FULL_VARIANCE only, V1.2) ───
  const prepLossSignals = engineMode === "FULL_VARIANCE" && !disabled.has("detector.prepLoss")
    ? detectPrepLoss({
        ingredients: ingredients.map((ing) => ({
          id: ing.id,
          name: ing.name,
          yieldPct: ing.defaultYieldPct,
          currentPriceAP: ing.currentPriceAP,
        })),
        purchasedByIngredient: new Map(
          [...currentPurchaseAgg].map(([id, v]) => [id, v.qty])
        ),
        expectedConsumption: ingredientConsumption,
      })
    : [];

  // ─── Variance Breakdown (formal PV/UV/unexplained) ───
  // price/usage/unexplained are exclusive parts of the SAME variance.
  // purchaseExcess is an alternative lens — never added on top (no double count).
  let varianceBreakdownResult: VarianceBreakdown | null = null;
  if (!degradedMode && varianceAud && varianceAud.abs().greaterThan(0)) {
    // Sum price impacts from price variance detector
    const totalPriceVar = priceVarianceDetails.reduce(
      (sum, pv) => sum.plus(pv.impactAud), new Decimal(0)
    );
    // Sum usage impacts from usage drift detector
    const totalUsageVar = usageVarianceDetails.reduce(
      (sum, uv) => sum.plus(uv.impactAud), new Decimal(0)
    );
    const unexplained = varianceAud.minus(totalPriceVar).minus(totalUsageVar);

    varianceBreakdownResult = {
      priceVarianceAud: totalPriceVar.toDecimalPlaces(2).toNumber(),
      usageVarianceAud: totalUsageVar.toDecimalPlaces(2).toNumber(),
      unexplainedAud: unexplained.toDecimalPlaces(2).toNumber(),
    };
  }

  // Add narrative notes from detectors
  if (priceVarianceDetails.length > 0) {
    const topPV = priceVarianceDetails[0];
    narrativeNotes.push(
      `${priceVarianceDetails.length} ingredient(s) with price change >5% — top: ${topPV.ingredientName} (${topPV.priceDeltaPct > 0 ? "+" : ""}${topPV.priceDeltaPct.toFixed(1)}%)`
    );
  }
  if (purchaseAnomalies.length > 0) {
    narrativeNotes.push(
      `${purchaseAnomalies.length} purchase anomaly(ies) detected vs baseline`
    );
  }
  if (usageVarianceDetails.length > 0) {
    narrativeNotes.push(
      `${usageVarianceDetails.length} ingredient(s) with usage drift >15%`
    );
  }
  if (recipeDriftFlags.length > 0) {
    narrativeNotes.push(
      `${recipeDriftFlags.length} recipe(s) may need recalibration (3+ weeks drift)`
    );
  }
  if (prepLossSignals.length > 0) {
    narrativeNotes.push(
      `${prepLossSignals.length} ingredient(s) with unexplained prep loss`
    );
  }
  if (purchaseExcessFlags.length > 0) {
    const topPE = purchaseExcessFlags[0];
    narrativeNotes.push(
      `${purchaseExcessFlags.length} ingredient(s) with purchases > theoretical — top: ${topPE.ingredientName} (${topPE.excessPct.toFixed(1)}% excess)`
    );
  }

  // ─── Estimated Leak (INGREDIENT_INTELLIGENCE mode) ───
  let estimatedLeakAud: number | null = null;
  if (degradedMode && foodCostRealPct.greaterThan(restaurant.foodCostTargetPct)) {
    estimatedLeakAud = foodCostRealAud
      .minus(salesTotal.mul(restaurant.foodCostTargetPct).div(100))
      .toDecimalPlaces(2)
      .toNumber();
  }

  // ─── Recoverable Margin ───
  // Use real PV/UV from detectors when available, else estimate from total variance.
  // Recovery rates are estimation assumptions (v2.1-purchase-variance), not recovered cash.
  const priceVar = varianceBreakdownResult
    ? Math.max(0, varianceBreakdownResult.priceVarianceAud)
    : !degradedMode && varianceAud && varianceAud.isPositive() ? varianceAud.mul(0.6).toNumber() : 0;
  const usageVar = varianceBreakdownResult
    ? Math.max(0, varianceBreakdownResult.usageVarianceAud)
    : !degradedMode && varianceAud && varianceAud.isPositive() ? varianceAud.mul(0.4).toNumber() : 0;
  const unexplainedVar = varianceBreakdownResult
    ? Math.max(0, varianceBreakdownResult.unexplainedAud)
    : 0;

  const recoverableMargin = computeRecoverableMargin({
    totalPriceVarianceAud: priceVar,
    totalUsageVarianceAud: usageVar,
    totalUnexplainedVarianceAud: unexplainedVar,
    purchaseCoverageIsLow,
  });

  const recoverableBreakdown: RecoverableBreakdownItem[] = [
    {
      source: "price" as const,
      amountAud: Number(priceVar.toFixed(2)),
      recoveryRate: RULES.RECOVERY_RATE_PRICE,
      recoverableAud: recoverableMargin.recoverableFromPriceAud,
    },
    {
      source: "usage" as const,
      amountAud: Number(usageVar.toFixed(2)),
      recoveryRate: RULES.RECOVERY_RATE_USAGE,
      recoverableAud: recoverableMargin.recoverableFromUsageAud,
    },
    {
      source: "unexplained" as const,
      amountAud: Number(unexplainedVar.toFixed(2)),
      recoveryRate: RULES.RECOVERY_RATE_UNEXPLAINED,
      recoverableAud: recoverableMargin.recoverableFromUnexplainedAud,
    },
  ].filter((item) => item.amountAud > 0 || item.recoverableAud > 0);

  const recoverableMarginAud = new Decimal(recoverableMargin.totalRecoverableAud);
  const potentialSavingsAud = recoverableMarginAud;

  // ─── WoW Trend ───
  let wowSalesChangePct: number | undefined;
  let wowFoodCostPtChange: number | undefined;
  let wowVarianceAudChange: number | undefined;

  const prev = input.previousReport;
  if (prev) {
    // Suppress WoW metrics when prior week had too few sales days to be a meaningful baseline
    const priorHasSufficientData =
      (prev.salesDaysCount ?? 0) >= RULES.WOW_MIN_PRIOR_SALES_DAYS;

    const prevSales = new Decimal(prev.salesTotal);
    if (priorHasSufficientData && !prevSales.isZero()) {
      wowSalesChangePct = salesTotal
        .minus(prevSales)
        .div(prevSales)
        .mul(100)
        .toDecimalPlaces(1)
        .toNumber();
    }
    if (priorHasSufficientData) {
      wowFoodCostPtChange = foodCostRealPct
        .minus(prev.foodCostRealPct)
        .toDecimalPlaces(1)
        .toNumber();
    }
    if (priorHasSufficientData && !degradedMode && varianceAud != null && prev.varianceAud != null) {
      wowVarianceAudChange = varianceAud
        .minus(prev.varianceAud)
        .toDecimalPlaces(2)
        .toNumber();
    }
  }

  // ─── Chef Control Loop: Action Follow-Up ───
  const actionFollowUp: ActionFollowUp[] = [];
  if (prev?.suggestedChefActions && prev.suggestedChefActions.length > 0) {
    for (const action of prev.suggestedChefActions) {
      // Extract ingredient name from action text (pattern: "Check X prep" or "Review X supplier")
      const nameMatch = action.match(/(?:Check |Review |Verify .+ using )([A-Z][A-Za-z\s&'-]+?)(?:\s+(?:prep|supplier|ordering))/i);
      const ingredientName = nameMatch?.[1]?.trim();

      if (ingredientName) {
        // Find this ingredient in current breakdown
        const currIng = ingredientBreakdown.find(
          (ib) => ib.ingredientName.toLowerCase() === ingredientName.toLowerCase()
        );
        // Find in previous metrics (from previousReport's ingredient breakdown if available)
        // We use variance as a proxy: if variance improved, the action worked
        if (currIng) {
          const improvementAud = -currIng.varianceAud; // negative variance = saved

          const outcome: ActionFollowUp["outcome"] =
            currIng.varianceAud < -20 ? "improved"
            : currIng.varianceAud > 20 ? "worsened"
            : "unchanged";

          actionFollowUp.push({
            action,
            ingredientName,
            outcome,
            deltaAud: improvementAud,
            note: outcome === "improved"
              ? `${ingredientName} variance improved — ${outcome} action is working.`
              : outcome === "worsened"
                ? `${ingredientName} variance continued — repeat action with more attention.`
                : `${ingredientName} variance stable — monitor next week.`,
          });
        }
      }
    }
  }

  // Add follow-up wins
  for (const fu of actionFollowUp.filter((f) => f.outcome === "improved")) {
    wins.push({
      metric: `${fu.ingredientName}: improved after last week's action — ${fu.deltaAud > 0 ? "$" + fu.deltaAud.toFixed(0) + " saved" : "on track"}`,
      impactAud: Math.abs(fu.deltaAud),
    });
  }

  // Now that all wins (including action follow-ups) are collected, sort and slice
  wins.sort((a, b) => (b.impactAud ?? 0) - (a.impactAud ?? 0));
  const topWins = wins.slice(0, RULES.TOP_WINS);

  // ─── suggestedChefActions (max 3, from engine findings) ───
  const suggestedChefActions: string[] = [];
  const supplierRecommendations = buildSupplierRecommendations(priceVarianceDetails);
  const healthcheck = buildHealthcheck({
    recipeCoveragePct: coverageResult.recipeCoveragePct,
    dci: dciResult.level,
    dciReasons: dciResult.reasons,
    dciPurchaseCoverage,
    priceVarianceDetailsCount: priceVarianceDetails.length,
    usageVarianceDetailsCount: usageVarianceDetails.length,
  });
  const whatIfSuggestions = [
    ...supplierRecommendations.slice(0, 2).map((item) => `Test a lower cost for ${item.ingredientName}.`),
    ...usageVarianceDetails.slice(0, 1).map((item) => `Test a tighter portion for ${item.ingredientName}.`),
  ].slice(0, 3);

  if (degradedMode) {
    // INGREDIENT_INTELLIGENCE: focus on purchase patterns + price changes
    // Price variance-based actions first
    for (const pv of priceVarianceDetails.slice(0, 2)) {
      if (pv.priceDeltaPct > 0) {
        suggestedChefActions.push(
          `Review ${pv.ingredientName} supplier pricing — price up ${pv.priceDeltaPct.toFixed(1)}%, ${pv.impactAud > 0 ? "$" + pv.impactAud.toFixed(0) + " impact" : ""}.`
        );
      }
    }
    // Fill remaining with top spend
    const topBySpend = [...ingredientBreakdown]
      .filter((ib) => ib.costActualAud > 0)
      .sort((a, b) => b.costActualAud - a.costActualAud);

    for (const ib of topBySpend) {
      if (suggestedChefActions.length >= 3) break;
      if (suggestedChefActions.some((a) => a.includes(ib.ingredientName))) continue;
      suggestedChefActions.push(
        `Check ordering levels for ${ib.ingredientName} — largest purchase this week.`
      );
    }
  } else {
    // Repeat worsened actions from prior week (escalated)
    for (const fu of actionFollowUp.filter((f) => f.outcome === "worsened").slice(0, 1)) {
      suggestedChefActions.push(
        `REPEAT: ${fu.action.replace(/\.$/, "")} — issue persisted from last week.`
      );
    }

    const coveredInActions = new Set<string>();

    for (const flag of topPurchaseExcess.slice(0, 2)) {
      if (suggestedChefActions.length >= 3) break;
      suggestedChefActions.push(
        `Check ${flag.ingredientName} prep quantities — ${flag.excessPct.toFixed(1)}% above recipe target.`
      );
      coveredInActions.add(flag.ingredientId);
    }
    for (const drop of topDrops.slice(0, 1)) {
      if (suggestedChefActions.length >= 3) break;
      if (!coveredInActions.has(drop.ingredientId)) {
        suggestedChefActions.push(
          drop.priceChangePct > 5
            ? `Review ${drop.ingredientName} supplier pricing — AUD $${drop.weeklyImpactAud.toFixed(2)} weekly impact.`
            : `Review ${drop.ingredientName} ordering quantities — AUD $${drop.weeklyImpactAud.toFixed(2)} weekly impact.`
        );
      }
    }
  }

  if (degradedMode) {
    narrativeNotes.push(
      "Theoretical baseline unavailable — variance and purchase-excess totals are null (not zero). Use purchase pressure only."
    );
  }
  if (!hasMassIngredient && !degradedMode) {
    narrativeNotes.push(
      "No mass-compatible (KG/G) ingredients — kg totals are null; AUD totals remain additive."
    );
  }

  // ─── Assemble ───
  return {
    contractVersion: "2.1",
    methodologyVersion: "v2.1-purchase-variance",
    restaurant: restaurant.name,
    restaurantId: restaurant.id,
    weekStart,
    weekEnd,
    currency: "AUD",
    generatedAt: new Date().toISOString(),

    engineMode,

    salesTotal: salesTotal.toDecimalPlaces(2).toNumber(),
    salesDaysCount,
    salesLineCount,

    foodCostTheoreticalAud: foodCostTheoreticalAud.toDecimalPlaces(2).toNumber(),
    foodCostTheoreticalPct: foodCostTheoreticalPct.toDecimalPlaces(2).toNumber(),
    foodCostRealAud: foodCostRealAud.toDecimalPlaces(2).toNumber(),
    foodCostRealPct: foodCostRealPct.toDecimalPlaces(2).toNumber(),
    foodCostTargetPct: restaurant.foodCostTargetPct,

    variancePct: variancePct == null ? null : variancePct.toDecimalPlaces(2).toNumber(),
    varianceAud: varianceAud == null ? null : varianceAud.toDecimalPlaces(2).toNumber(),
    varianceDirection,

    totalPurchasesAP_kg: totalPurchasesAPorNull == null ? null : totalPurchasesAPorNull.toDecimalPlaces(2).toNumber(),
    totalTheoreticalAP_kg: totalTheoreticalAPorNull == null ? null : totalTheoreticalAPorNull.toDecimalPlaces(2).toNumber(),
    totalPurchaseExcess_kg: totalPurchaseExcess_kg == null ? null : totalPurchaseExcess_kg.toDecimalPlaces(2).toNumber(),
    totalPurchaseExcessPct: totalPurchaseExcessPct == null ? null : totalPurchaseExcessPct.toDecimalPlaces(2).toNumber(),
    totalPurchaseExcessAud: totalPurchaseExcessAudOrNull == null ? null : totalPurchaseExcessAudOrNull.toDecimalPlaces(2).toNumber(),

    weeklyTargetPct: restaurant.foodCostTargetPct,
    recoverableMarginAud: recoverableMarginAud.toDecimalPlaces(2).toNumber(),
    recoverableBreakdown,
    potentialSavingsAud: potentialSavingsAud.toDecimalPlaces(2).toNumber(),

    dci: dciResult.level,
    dciScore: dciResult.score,
    dciReasons: dciResult.reasons,
    dciSalesCoverage: new Decimal(salesDaysCount)
      .div(7)
      .mul(100)
      .toDecimalPlaces(1)
      .toNumber(),
    dciPurchaseCoverage: dciResult.purchaseCoverage,

    confidence,

    recipeCoveragePct: coverageResult.recipeCoveragePct,

    estimatedLeakAud,
    priceVarianceDetails,
    purchaseAnomalies,
    usageVarianceDetails,
    recipeDriftFlags,
    varianceBreakdown: varianceBreakdownResult,
    prepLossSignals,
    narrativeNotes,

    wowSalesChangePct,
    wowFoodCostPtChange,
    wowVarianceAudChange,

    suggestedChefActions,
    actionFollowUp: actionFollowUp.length > 0 ? actionFollowUp : undefined,
    supplierRecommendations,
    healthcheck,
    whatIfSuggestions,

    topMarginDrops: topDrops,
    purchaseExcessFlags: topPurchaseExcess,
    wins: topWins,
    ingredientBreakdown,
  };
}
