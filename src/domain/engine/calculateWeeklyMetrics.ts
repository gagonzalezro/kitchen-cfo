// src/domain/engine/calculateWeeklyMetrics.ts
// Kitchen CFO AI-v2 — Domain Engine Core
// Produces WeeklyMetricsJSON from raw DB data.
// DETERMINISTIC. ZERO LLM. ZERO I/O.
// src/domain/ NEVER imports from src/services/ or src/lib/

import { Decimal } from "decimal.js";
import type {
  WeeklyMetricsJSON,
  MarginDropAlert,
  WasteAlert,
  WinMetric,
  IngredientMetric,
} from "@/domain/types";
import { RULES } from "@/domain/config/rules";
import { validateRecipeCoverage } from "@/domain/prep/validateRecipeCoverage";
import { computeRecoverableMargin } from "@/domain/finance/computeRecoverableMargin";

// ─── Input Types (pre-queried from DB) ───

export interface EngineInput {
  restaurant: {
    id: string;
    name: string;
    foodCostTargetPct: number;
    ownerEmail?: string | null;
    chefEmail?: string | null;
  };
  weekStart: string; // YYYY-MM-DD
  weekEnd: string;   // YYYY-MM-DD

  salesLines: SalesLineData[];
  salesDaysCount: number; // distinct dates with sales (1-7)

  purchaseLines: PurchaseLineData[];

  ingredients: IngredientData[];

  previousReport?: {
    foodCostRealPct: number;
    varianceAud: number;
    salesTotal: number;
  } | null;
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
  // Compute mapped revenue (sales lines that have recipe ingredients)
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

  // G2: Degraded mode if coverage < 30% (was: ABORT)
  // Engine runs with zeroed theoretical values; DCI capped at DEGRADED threshold.
  const degradedMode = coverageResult.status === "ABORT";

  // ─── Theoretical Food Cost ───
  const ingredientConsumption = new Map<string, Decimal>();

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

  const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));

  let foodCostTheoreticalAud = new Decimal(0);
  for (const [ingId, apQty] of ingredientConsumption) {
    const ing = ingredientMap.get(ingId);
    if (ing) {
      foodCostTheoreticalAud = foodCostTheoreticalAud.plus(
        apQty.mul(ing.currentPriceAP)
      );
    }
  }

  // ─── Real Food Cost ───
  const foodCostRealAud = purchaseLines.reduce(
    (sum, pl) => sum.plus(pl.totalCost),
    new Decimal(0)
  );

  // ─── Percentages ───
  const foodCostTheoreticalPct = foodCostTheoreticalAud
    .div(salesTotal)
    .mul(100);
  const foodCostRealPct = foodCostRealAud.div(salesTotal).mul(100);

  // ─── Variance ───
  // In degraded mode: no theoretical baseline → no variance is computable.
  const variancePct = degradedMode
    ? new Decimal(0)
    : foodCostRealPct.minus(foodCostTheoreticalPct);
  const varianceAud = degradedMode
    ? new Decimal(0)
    : foodCostRealAud.minus(foodCostTheoreticalAud);

  const varianceDirection: "OVER" | "UNDER" | "ON_TARGET" = degradedMode
    ? "ON_TARGET"
    : varianceAud.greaterThan(RULES.VARIANCE_OVER_THRESHOLD_AUD)
      ? "OVER"
      : varianceAud.lessThan(RULES.VARIANCE_UNDER_THRESHOLD_AUD)
        ? "UNDER"
        : "ON_TARGET";

  // ─── Purchase aggregation per ingredient ───
  const purchaseByIngredient = new Map<
    string,
    { qty: Decimal; cost: Decimal }
  >();
  for (const pl of purchaseLines) {
    const existing = purchaseByIngredient.get(pl.ingredientId) ?? {
      qty: new Decimal(0),
      cost: new Decimal(0),
    };
    purchaseByIngredient.set(pl.ingredientId, {
      qty: existing.qty.plus(pl.baseQuantity),
      cost: existing.cost.plus(pl.totalCost),
    });
  }

  // ─── Waste Estimation + Per-Ingredient Breakdown ───
  let totalPurchasesAP_kg = new Decimal(0);
  let totalTheoreticalAP_kg = new Decimal(0);
  let totalWasteAud = new Decimal(0);

  const ingredientBreakdown: IngredientMetric[] = [];
  const wasteFlags: WasteAlert[] = [];
  const topMarginDrops: MarginDropAlert[] = [];
  const wins: WinMetric[] = [];

  // G7: suppress waste if purchase coverage LOW
  const dciPurchaseCoverage =
    ingredients.length > 0
      ? new Decimal(purchaseByIngredient.size)
          .div(ingredients.length)
          .mul(100)
          .toDecimalPlaces(1)
          .toNumber()
      : 0;
  const purchaseCoverageIsLow =
    dciPurchaseCoverage < RULES.WASTE_SUPPRESS_PURCHASE_COVERAGE_PCT;

  for (const ing of ingredients) {
    const theoreticalAP =
      ingredientConsumption.get(ing.id) ?? new Decimal(0);
    const purchased = purchaseByIngredient.get(ing.id);
    const purchasedAP = purchased?.qty ?? new Decimal(0);
    const purchasedCost = purchased?.cost ?? new Decimal(0);

    totalPurchasesAP_kg = totalPurchasesAP_kg.plus(purchasedAP);
    totalTheoreticalAP_kg = totalTheoreticalAP_kg.plus(theoreticalAP);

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

    // Waste flags (G7: suppress if purchase coverage low)
    if (!purchaseCoverageIsLow && purchasedAP.greaterThan(0)) {
      const wastePct = differenceAP.div(purchasedAP).mul(100);
      const wasteAud = differenceAP.mul(ing.currentPriceAP);

      if (wastePct.greaterThan(RULES.WASTE_FLAG_THRESHOLD_PCT)) {
        wasteFlags.push({
          ingredientName: ing.name,
          ingredientId: ing.id,
          purchasedAP_kg: purchasedAP.toDecimalPlaces(2).toNumber(),
          theoreticalAP_kg: theoreticalAP.toDecimalPlaces(2).toNumber(),
          differenceKg: differenceAP.toDecimalPlaces(2).toNumber(),
          wastePct: wastePct.toDecimalPlaces(2).toNumber(),
          estimatedWasteAud: wasteAud.toDecimalPlaces(2).toNumber(),
        });
        totalWasteAud = totalWasteAud.plus(wasteAud.isPositive() ? wasteAud : new Decimal(0));
      }
    }

    // Margin drop alerts
    // NOTE: priceAPPrevious = ing.currentPriceAP (last stored AP before this batch).
    // priceAPCurrent = invoice-derived unit cost. This ordering depends on purchase
    // normalization updating currentPriceAP AFTER the engine runs for the same week.
    if (varianceIngAud.greaterThan(RULES.VARIANCE_OVER_THRESHOLD_AUD)) {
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

    // Wins
    if (varianceIngAud.lessThan(RULES.WIN_THRESHOLD_AUD)) {
      wins.push({
        metric: `${ing.name}: $${varianceIngAud.abs().toDecimalPlaces(0)} under theoretical`,
        impactAud: varianceIngAud.abs().toDecimalPlaces(2).toNumber(),
      });
    }
  }

  // Sort by impact, limit to top N
  // In degraded mode: no theoretical → no margin drops, waste, or wins.
  if (degradedMode) {
    topMarginDrops.length = 0;
    wasteFlags.length = 0;
    wins.length = 0;
  } else {
    topMarginDrops.sort((a, b) => b.weeklyImpactAud - a.weeklyImpactAud);
    wasteFlags.sort((a, b) => b.estimatedWasteAud - a.estimatedWasteAud);
    wins.sort((a, b) => (b.impactAud ?? 0) - (a.impactAud ?? 0));
  }

  const topDrops = topMarginDrops.slice(0, RULES.TOP_MARGIN_DROPS);
  const topWaste = wasteFlags.slice(0, RULES.TOP_WASTE_FLAGS);
  const topWins = wins.slice(0, RULES.TOP_WINS);

  // ─── Waste totals ───
  // In degraded mode: no baseline → no waste can be computed.
  const totalWaste_kg = degradedMode
    ? new Decimal(0)
    : Decimal.max(0, totalPurchasesAP_kg.minus(totalTheoreticalAP_kg));
  const totalWastePct = degradedMode || totalPurchasesAP_kg.isZero()
    ? new Decimal(0)
    : totalWaste_kg.div(totalPurchasesAP_kg).mul(100);

  // ─── DCI ───
  const dciResult = computeDCI(
    salesDaysCount,
    purchaseByIngredient.size,
    ingredients.length,
    coverageResult.recipeCoveragePct
  );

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

  // ─── Recoverable Margin (step 11) ───
  // Simplified: use overall variance for now (full PV/UV decomposition optional)
  const priceVar = varianceAud.isPositive()
    ? varianceAud.mul(0.6).toNumber()
    : 0;
  const usageVar = varianceAud.isPositive()
    ? varianceAud.mul(0.4).toNumber()
    : 0;

  const recoverableMargin = computeRecoverableMargin({
    totalPriceVarianceAud: priceVar,
    totalUsageVarianceAud: usageVar,
    totalWasteAud: degradedMode ? 0 : totalWasteAud.toNumber(),
    purchaseCoverageIsLow,
  });

  const potentialSavingsAud = new Decimal(
    recoverableMargin.totalRecoverableAud
  );

  // ─── WoW Trend (steps 12-13) ───
  let wowSalesChangePct: number | undefined;
  let wowFoodCostPtChange: number | undefined;
  let wowVarianceAudChange: number | undefined;

  const prev = input.previousReport;
  if (prev) {
    const prevSales = new Decimal(prev.salesTotal);
    if (!prevSales.isZero()) {
      wowSalesChangePct = salesTotal
        .minus(prevSales)
        .div(prevSales)
        .mul(100)
        .toDecimalPlaces(1)
        .toNumber();
    }
    wowFoodCostPtChange = foodCostRealPct
      .minus(prev.foodCostRealPct)
      .toDecimalPlaces(1)
      .toNumber();
    wowVarianceAudChange = varianceAud
      .minus(prev.varianceAud)
      .toDecimalPlaces(2)
      .toNumber();
  }

  // ─── suggestedChefActions (max 3, from engine findings) ───
  const suggestedChefActions: string[] = [];

  if (degradedMode) {
    // Generic purchase/supplier/order-control actions — never recipe-based.
    const topBySpend = [...ingredientBreakdown]
      .filter((ib) => ib.costActualAud > 0)
      .sort((a, b) => b.costActualAud - a.costActualAud);

    if (topBySpend[0]) {
      suggestedChefActions.push(
        `Review supplier pricing for ${topBySpend[0].ingredientName} — largest purchase this week.`
      );
    }
    if (topBySpend[1]) {
      suggestedChefActions.push(
        `Check ordering levels for ${topBySpend[1].ingredientName}.`
      );
    }
    if (topBySpend[2]) {
      suggestedChefActions.push(
        `Verify prep and portion control on dishes using ${topBySpend[2].ingredientName}.`
      );
    }
  } else {
    const coveredInActions = new Set<string>();

    for (const flag of topWaste.slice(0, 2)) {
      suggestedChefActions.push(
        `Check ${flag.ingredientName} prep quantities — ${flag.wastePct.toFixed(1)}% above recipe target.`
      );
      coveredInActions.add(flag.ingredientId);
    }
    for (const drop of topDrops.slice(0, 1)) {
      if (!coveredInActions.has(drop.ingredientId)) {
        suggestedChefActions.push(
          `Review ${drop.ingredientName} supplier pricing — AUD $${drop.weeklyImpactAud.toFixed(2)} weekly impact.`
        );
      }
    }
  }

  // ─── Assemble ───
  return {
    restaurant: restaurant.name,
    restaurantId: restaurant.id,
    weekStart,
    weekEnd,
    currency: "AUD",
    generatedAt: new Date().toISOString(),

    salesTotal: salesTotal.toDecimalPlaces(2).toNumber(),
    salesDaysCount,
    salesLineCount,

    foodCostTheoreticalAud: foodCostTheoreticalAud.toDecimalPlaces(2).toNumber(),
    foodCostTheoreticalPct: foodCostTheoreticalPct.toDecimalPlaces(2).toNumber(),
    foodCostRealAud: foodCostRealAud.toDecimalPlaces(2).toNumber(),
    foodCostRealPct: foodCostRealPct.toDecimalPlaces(2).toNumber(),
    foodCostTargetPct: restaurant.foodCostTargetPct,

    variancePct: variancePct.toDecimalPlaces(2).toNumber(),
    varianceAud: varianceAud.toDecimalPlaces(2).toNumber(),
    varianceDirection,

    totalPurchasesAP_kg: totalPurchasesAP_kg.toDecimalPlaces(2).toNumber(),
    totalTheoreticalAP_kg: totalTheoreticalAP_kg.toDecimalPlaces(2).toNumber(),
    totalWaste_kg: totalWaste_kg.toDecimalPlaces(2).toNumber(),
    totalWastePct: totalWastePct.toDecimalPlaces(2).toNumber(),
    totalWasteAud: degradedMode ? 0 : totalWasteAud.toDecimalPlaces(2).toNumber(),

    weeklyTargetPct: restaurant.foodCostTargetPct,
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

    recipeCoveragePct: coverageResult.recipeCoveragePct,

    wowSalesChangePct,
    wowFoodCostPtChange,
    wowVarianceAudChange,

    suggestedChefActions,

    topMarginDrops: topDrops,
    wasteFlags: topWaste,
    wins: topWins,
    ingredientBreakdown,
  };
}

// ─── DCI Calculation (Weighted Score) ───

interface DCIResult {
  level: "HIGH" | "MEDIUM" | "LOW";
  score: number;           // 0-100, weighted percentage
  reasons: string[];
  purchaseCoverage: number;
}

function computeDCI(
  salesDays: number,
  purchasedIngredientCount: number,
  totalActiveIngredients: number,
  recipeCoveragePct: number
): DCIResult {
  // Component coverages (each 0-100)
  const salesCoverage = new Decimal(salesDays).div(7).mul(100)
    .toDecimalPlaces(1).toNumber();

  const purchaseCoverage =
    totalActiveIngredients > 0
      ? new Decimal(purchasedIngredientCount)
          .div(totalActiveIngredients)
          .mul(100)
          .toDecimalPlaces(1)
          .toNumber()
      : 0;

  // Weighted score: sales (40%) + purchases (35%) + recipes (25%)
  const score = new Decimal(salesCoverage).mul(RULES.DCI_WEIGHT_SALES)
    .plus(new Decimal(purchaseCoverage).mul(RULES.DCI_WEIGHT_PURCHASES))
    .plus(new Decimal(recipeCoveragePct).mul(RULES.DCI_WEIGHT_RECIPES))
    .div(100)
    .toDecimalPlaces(1)
    .toNumber();

  // Level from score thresholds
  let level: "HIGH" | "MEDIUM" | "LOW";
  if (score >= RULES.DCI_SCORE_HIGH) {
    level = "HIGH";
  } else if (score >= RULES.DCI_SCORE_MEDIUM) {
    level = "MEDIUM";
  } else {
    level = "LOW";
  }

  // Reasons: explain coverage gaps
  const reasons: string[] = [];
  if (salesCoverage < 100) {
    reasons.push(`Sales data covers ${salesDays}/7 days`);
  }
  if (purchaseCoverage < 100) {
    reasons.push(
      `Purchase data covers ${purchasedIngredientCount}/${totalActiveIngredients} ingredients (${purchaseCoverage}%)`
    );
  }
  if (recipeCoveragePct < 100) {
    reasons.push(`Recipe coverage at ${recipeCoveragePct.toFixed(0)}%`);
  }

  return { level, score, reasons, purchaseCoverage };
}
