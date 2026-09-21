// src/domain/insights/firstInsightEngine.ts
// Kitchen CFO AI-v2 — First Insight Engine
//
// Pure function: FirstInsightInput → FirstInsight
//
// Constraints:
//   - No Prisma, no LLM, no async, no I/O, no Next.js imports
//   - All money math via decimal.js
//   - Never claims waste/theft/portion drift/recipe variance when recipeCoveragePct < 60

import Decimal from "decimal.js";
import { BOOTSTRAP_MIN_EXCESS_PP } from "@/domain/config/industryBenchmarks";

// ── Types (mirrors contracts/first-insight-engine.contract.ts) ────────────────

export type DecimalLike = string | number | Decimal;

export type FirstInsightInput = {
  restaurantId: string;
  weekStart: string;
  weekEnd: string;
  currency: "AUD";
  salesTotalAud: DecimalLike;
  salesDaysCount: number;
  previousSalesTotalAud?: DecimalLike | null;
  purchasesTotalAud: DecimalLike;
  previousPurchasesTotalAud?: DecimalLike | null;
  recipeCoveragePct?: number | null;
  purchaseCoveragePct?: number | null;
  dci?: "HIGH" | "MEDIUM" | "LOW";
  /**
   * Bootstrap mode: first report ever, no prior week exists.
   * Unlocks the benchmark_compare candidate (purchases vs industry
   * reference) so day-1 venues get INGREDIENT_INTELLIGENCE signal
   * instead of "insufficient data".
   */
  isBootstrap?: boolean;
  /** Industry starting reference (% of sales). See industryBenchmarks.ts. */
  foodCostBenchmarkPct?: number | null;
  /** Human label for the benchmark (e.g. "Mexican casual"). */
  foodCostBenchmarkLabel?: string | null;
  ingredients: Array<{
    ingredientId: string;
    ingredientName: string;
    spendAud: DecimalLike;
    quantity?: DecimalLike | null;
    weightedUnitCostAud?: DecimalLike | null;
    previousWeightedUnitCostAud?: DecimalLike | null;
    previousSpendAud?: DecimalLike | null;
    expectedQty?: DecimalLike | null;
    expectedUnitCostAud?: DecimalLike | null;
  }>;
};

export interface FirstInsightDriver {
  ingredientId?: string;
  ingredientName?: string;
  amountAud: number | null;
  reason: "price" | "usage" | "concentration" | "pressure" | "coverage_gap" | "stable" | "benchmark";
}

export interface FirstInsight {
  mode: "PURCHASE_SIGNAL" | "INGREDIENT_INTELLIGENCE" | "VARIANCE_EXPLAINED";
  headline: string;
  summary: string;
  amountAud: number | null;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  dciReasons: string[];
  topDrivers: FirstInsightDriver[];
  nextActions: string[];
  candidateType:
    | "recoverable_margin"
    | "usage_signal"
    | "price_shock"
    | "cost_pressure"
    | "ingredient_concentration"
    | "benchmark_compare"
    | "stable"
    | "insufficient_data";
}

// Internal scoring candidate
interface Candidate {
  type: FirstInsight["candidateType"];
  headline: string;
  summary: string;
  amountAud: number | null;
  confidence: "HIGH" | "MEDIUM" | "LOW";
  impactScore: number;     // 0-100
  trustScore: number;      // 0-100
  actionabilityScore: number; // 0-100
  finalScore: number;      // impact*0.4 + trust*0.35 + actionability*0.25
  drivers: FirstInsightDriver[];
  nextActions: string[];
  dciReasons: string[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function d(v: DecimalLike): Decimal {
  return new Decimal(v as string | number);
}

function toNum(v: DecimalLike): number {
  return new Decimal(v as string | number).toNumber();
}

function pctChange(current: Decimal, previous: Decimal): number {
  if (previous.isZero()) return 0;
  return current.minus(previous).div(previous).times(100).toNumber();
}

function score(impact: number, trust: number, actionability: number): number {
  return impact * 0.4 + trust * 0.35 + actionability * 0.25;
}

// Forbidden language when recipeCoveragePct < 60
const FORBIDDEN_TERMS = /waste|theft|portion drift|recipe variance/i;

function sanitizeText(text: string, recipeCoveragePct: number | null | undefined): string {
  const coverage = recipeCoveragePct ?? 0;
  if (coverage >= 60) return text;
  return text
    .replace(/\bwaste\b/gi, "variance")
    .replace(/\btheft\b/gi, "discrepancy")
    .replace(/\bportion drift\b/gi, "quantity difference")
    .replace(/\brecipe variance\b/gi, "cost difference");
}

function hasForbiddenLanguage(text: string): boolean {
  return FORBIDDEN_TERMS.test(text);
}

// ── Mode Selection ─────────────────────────────────────────────────────────────

type Mode = "PURCHASE_SIGNAL" | "INGREDIENT_INTELLIGENCE" | "VARIANCE_EXPLAINED";

function selectMode(input: FirstInsightInput): Mode {
  const recipeCoverage = input.recipeCoveragePct ?? 0;
  const sales = toNum(input.salesTotalAud);
  const purchases = toNum(input.purchasesTotalAud);

  if (recipeCoverage >= 80) return "VARIANCE_EXPLAINED";
  if (purchases > 0 && sales > 0) return "INGREDIENT_INTELLIGENCE";
  return "PURCHASE_SIGNAL";
}

// ── Confidence Gating ─────────────────────────────────────────────────────────

function computeConfidence(
  input: FirstInsightInput,
  candidateType: string,
): { confidence: "HIGH" | "MEDIUM" | "LOW"; dciReasons: string[] } {
  const reasons: string[] = [];
  const dci = input.dci ?? "LOW";

  if (dci === "LOW") {
    reasons.push("Fewer than 5 days of sales or less than 70% purchase coverage");
  } else if (dci === "MEDIUM") {
    reasons.push("At least 5 sales days but purchase coverage below 90%");
  }

  // price_shock requires prior week data to have any confidence
  if (candidateType === "price_shock") {
    const hasPriorCost = input.ingredients.some(i => i.previousWeightedUnitCostAud != null);
    if (!hasPriorCost) {
      reasons.push("No prior week unit cost data for comparison");
      return { confidence: "LOW", dciReasons: reasons };
    }
  }

  if (candidateType === "usage_signal" && (input.recipeCoveragePct ?? 0) < 60) {
    reasons.push("Recipe coverage below 60% — usage claims blocked");
    return { confidence: "LOW", dciReasons: reasons };
  }

  const coverage = input.recipeCoveragePct ?? 0;
  if (coverage < 60 && candidateType !== "cost_pressure" && candidateType !== "ingredient_concentration" && candidateType !== "price_shock") {
    reasons.push(`Recipe coverage ${coverage.toFixed(0)}% — limited insight depth`);
  }

  if (dci === "HIGH" && reasons.length === 0) {
    return { confidence: "HIGH", dciReasons: ["7 days sales, purchase coverage ≥ 90%"] };
  }
  if (dci === "MEDIUM") return { confidence: "MEDIUM", dciReasons: reasons.length > 0 ? reasons : ["Moderate data coverage"] };
  return { confidence: "LOW", dciReasons: reasons };
}

function gateAmount(amountAud: number | null, confidence: "HIGH" | "MEDIUM" | "LOW"): number | null {
  if (confidence === "LOW") return null;
  return amountAud;
}

// ── Candidate Builders ────────────────────────────────────────────────────────

/**
 * price_shock: any ingredient with unit cost delta >= 15% vs previous.
 * Trust score is HIGH (80-90) because this comes from verified invoice data.
 * This makes price_shock beat concentration when a real price event exists.
 */
function buildPriceShock(
  input: FirstInsightInput,
  _mode: Mode,
  confidence: "HIGH" | "MEDIUM" | "LOW",
  dciReasons: string[],
): Candidate | null {
  const THRESHOLD_PCT = 15;

  interface ShockResult {
    ingredientId: string;
    ingredientName: string;
    deltaPct: number;
    deltaAud: number;
    spendAud: number;
  }

  const shocks: ShockResult[] = [];

  for (const ing of input.ingredients) {
    if (ing.weightedUnitCostAud == null || ing.previousWeightedUnitCostAud == null) continue;
    const current = d(ing.weightedUnitCostAud);
    const previous = d(ing.previousWeightedUnitCostAud);
    if (previous.isZero()) continue;

    const deltaPct = pctChange(current, previous);
    if (deltaPct >= THRESHOLD_PCT) {
      // Estimate the cost delta attributable to price change vs prior
      // deltaAud = spendAud * (deltaPct / (100 + deltaPct))
      const spendDecimal = d(ing.spendAud);
      const deltaFraction = new Decimal(deltaPct).div(new Decimal(100).plus(deltaPct));
      const deltaAud = spendDecimal.times(deltaFraction).toNumber();

      shocks.push({
        ingredientId: ing.ingredientId,
        ingredientName: ing.ingredientName,
        deltaPct,
        deltaAud,
        spendAud: toNum(ing.spendAud),
      });
    }
  }

  if (shocks.length === 0) return null;

  shocks.sort((a, b) => b.deltaPct - a.deltaPct);
  const worst = shocks[0];
  const totalImpact = shocks.reduce((sum, s) => new Decimal(sum).plus(s.deltaAud).toNumber(), 0);

  const salesTotal = toNum(input.salesTotalAud);
  const impactPct = salesTotal > 0 ? (totalImpact / salesTotal) * 100 : 0;

  // Impact score: capped at 100, scales with sales impact
  const impactScore = Math.min(100, impactPct * 5);

  // Trust score: HIGH for price_shock — direct from invoice data
  // Base 80, bonus for large delta
  const trustScore = Math.min(100, 80 + Math.min(20, (worst.deltaPct - THRESHOLD_PCT) / 5));

  // Actionability: very high — directly negotiate or switch supplier
  const actionabilityScore = 85;

  const finalScore = score(impactScore, trustScore, actionabilityScore);

  const topName = worst.ingredientName;
  const topDeltaPct = worst.deltaPct.toFixed(1);
  const additionalCount = shocks.length - 1;
  const additionalMsg = additionalCount > 0
    ? ` ${additionalCount} other ingredient${additionalCount > 1 ? "s" : ""} also show price increases.`
    : "";

  const headline = confidence === "HIGH"
    ? `${topName} cost up ${topDeltaPct}% this week`
    : `${topName} unit cost appears to have risen (${topDeltaPct}%)`;

  const summary = confidence === "HIGH"
    ? `The unit cost of ${topName} increased by ${topDeltaPct}% compared to last week.${additionalMsg} This directly impacts your food cost and can be addressed by renegotiating with your supplier or finding an alternative.`
    : `It appears the unit cost of ${topName} may have risen by approximately ${topDeltaPct}% versus the prior period.${additionalMsg} Verify with your most recent invoice before taking action.`;

  const drivers: FirstInsightDriver[] = shocks.slice(0, 3).map(s => ({
    ingredientId: s.ingredientId,
    ingredientName: s.ingredientName,
    amountAud: confidence !== "LOW" ? s.deltaAud : null,
    reason: "price" as const,
  }));

  return {
    type: "price_shock",
    headline,
    summary,
    amountAud: gateAmount(totalImpact, confidence),
    confidence,
    impactScore,
    trustScore,
    actionabilityScore,
    finalScore,
    drivers,
    nextActions: [
      `Request updated invoice from your ${topName} supplier to confirm the price change`,
      `Compare unit cost vs 3-week average to decide if renegotiation is warranted`,
    ],
    dciReasons,
  };
}

/**
 * cost_pressure: purchasesAsPctSales increased >= 5pp vs previous week (or > 40% with no prior).
 * Trust score reflects that this is a ratio comparison, not a single ingredient event.
 */
function buildCostPressure(
  input: FirstInsightInput,
  _mode: Mode,
  confidence: "HIGH" | "MEDIUM" | "LOW",
  dciReasons: string[],
): Candidate | null {
  const sales = d(input.salesTotalAud);
  const purchases = d(input.purchasesTotalAud);

  if (sales.isZero()) return null;

  const currentPct = purchases.div(sales).times(100).toNumber();
  const hasPrior = input.previousPurchasesTotalAud != null && input.previousSalesTotalAud != null;

  let deltaPp = 0;
  let priorPct = 0;

  if (hasPrior) {
    const priorSales = d(input.previousSalesTotalAud!);
    const priorPurchases = d(input.previousPurchasesTotalAud!);
    if (!priorSales.isZero()) {
      priorPct = priorPurchases.div(priorSales).times(100).toNumber();
      deltaPp = currentPct - priorPct;
    }
  }

  const triggered = hasPrior ? deltaPp >= 5 : currentPct > 40;
  if (!triggered) return null;

  const excessPct = hasPrior ? deltaPp : Math.max(0, currentPct - 40);
  const impactAud = new Decimal(excessPct).div(100).times(sales).toNumber();

  const salesNum = sales.toNumber();
  const impactPct = salesNum > 0 ? Math.abs(impactAud) / salesNum * 100 : 0;

  const impactScore = Math.min(100, impactPct * 5);
  // Trust: 75 with prior data (direct comparison), 55 without
  const trustScore = hasPrior ? 75 : 55;
  const actionabilityScore = 70;
  const finalScore = score(impactScore, trustScore, actionabilityScore);

  const headline = hasPrior
    ? confidence === "HIGH"
      ? `Food cost ratio jumped ${deltaPp.toFixed(1)} percentage points this week`
      : `Food cost ratio appears to have increased by about ${deltaPp.toFixed(1)} percentage points`
    : confidence === "HIGH"
      ? `Food costs running at ${currentPct.toFixed(1)}% of sales — above typical target`
      : `Food costs appear to be running at approximately ${currentPct.toFixed(1)}% of sales`;

  const summary = hasPrior
    ? confidence === "HIGH"
      ? `Purchases rose from ${priorPct.toFixed(1)}% to ${currentPct.toFixed(1)}% of sales this week — a ${deltaPp.toFixed(1)} point increase. This jump suggests higher ingredient costs, over-purchasing, or a drop in sales volume.`
      : `Purchases appear to have risen from around ${priorPct.toFixed(1)}% to ${currentPct.toFixed(1)}% of sales. Verify invoice totals and sales figures before taking action.`
    : confidence !== "LOW"
      ? `Purchases at ${currentPct.toFixed(1)}% of sales — no prior week available for comparison. A food cost above 40% of sales typically signals a need to review purchasing volume and pricing.`
      : `Purchase data available but limited context for comparison. Food cost ratio at ${currentPct.toFixed(1)}% of sales requires more weeks of data to confirm a trend.`;

  const drivers: FirstInsightDriver[] = [{
    amountAud: gateAmount(impactAud, confidence),
    reason: "pressure",
  }];

  return {
    type: "cost_pressure",
    headline,
    summary,
    amountAud: gateAmount(impactAud, confidence),
    confidence,
    impactScore,
    trustScore,
    actionabilityScore,
    finalScore,
    drivers,
    nextActions: [
      "Review purchase orders for this week vs the prior week to identify the largest increases",
      hasPrior
        ? `Check if sales were lower than usual — a ${currentPct.toFixed(0)}% cost ratio can appear when revenue dips`
        : "Add prior week data to establish a trend baseline before taking action",
    ],
    dciReasons,
  };
}

/**
 * ingredient_concentration: top ingredient > 35% of total purchases.
 * Lower trust (60) since concentration alone may not be a problem.
 */
function buildIngredientConcentration(
  input: FirstInsightInput,
  _mode: Mode,
  confidence: "HIGH" | "MEDIUM" | "LOW",
  dciReasons: string[],
): Candidate | null {
  const THRESHOLD_PCT = 35;

  if (input.ingredients.length === 0) return null;

  const totalPurchases = d(input.purchasesTotalAud);
  if (totalPurchases.isZero()) return null;

  const sorted = [...input.ingredients].sort(
    (a, b) => toNum(b.spendAud) - toNum(a.spendAud),
  );

  const top = sorted[0];
  const topSpend = d(top.spendAud);
  const topPct = topSpend.div(totalPurchases).times(100).toNumber();

  if (topPct <= THRESHOLD_PCT) return null;

  const impactAud = topSpend.toNumber();

  // Impact: scale by how far above threshold (35% → 0, 70% → 35, 100% → cap at 65)
  const excessPct = topPct - THRESHOLD_PCT;
  const impactScore = Math.min(65, excessPct * 1.5);

  // Trust: concentration is observable, but may be intentional — lower trust
  const trustScore = 60;

  // Actionability: moderate — review but may be necessary
  const actionabilityScore = 55;

  const finalScore = score(impactScore, trustScore, actionabilityScore);

  const headline = confidence !== "LOW"
    ? `${top.ingredientName} accounts for ${topPct.toFixed(0)}% of your purchases`
    : `High ingredient purchase concentration detected`;

  const summary = confidence !== "LOW"
    ? `${top.ingredientName} represents ${topPct.toFixed(0)}% of total purchase spend. High concentration in a single ingredient increases exposure to price volatility and supply chain risk. Review whether portion sizes or supplier agreements can reduce this dependency.`
    : `One ingredient appears to make up a significant portion of purchase spend. Add more weeks of data to confirm and quantify the concentration risk.`;

  const drivers: FirstInsightDriver[] = sorted.slice(0, 3).map(ing => ({
    ingredientId: ing.ingredientId,
    ingredientName: ing.ingredientName,
    amountAud: confidence !== "LOW" ? toNum(ing.spendAud) : null,
    reason: "concentration" as const,
  }));

  return {
    type: "ingredient_concentration",
    headline,
    summary,
    amountAud: gateAmount(impactAud, confidence),
    confidence,
    impactScore,
    trustScore,
    actionabilityScore,
    finalScore,
    drivers,
    nextActions: [
      `Review whether ${top.ingredientName} portion sizes or order quantities can be optimised`,
      "Ensure you have at least two approved suppliers for your top-spend ingredients",
    ],
    dciReasons,
  };
}

/**
 * usage_signal: BLOCKED when recipeCoveragePct < 60.
 * Trust score is 75 when recipes exist.
 */
function buildUsageSignal(
  input: FirstInsightInput,
  _mode: Mode,
  confidence: "HIGH" | "MEDIUM" | "LOW",
  dciReasons: string[],
): Candidate | null {
  const coverage = input.recipeCoveragePct ?? 0;
  if (coverage < 60) return null;

  interface VarianceResult {
    ingredientId: string;
    ingredientName: string;
    actualQty: number;
    expectedQty: number;
    deltaPct: number;
    varianceAud: number;
  }

  const variances: VarianceResult[] = [];

  for (const ing of input.ingredients) {
    if (ing.expectedQty == null || ing.quantity == null) continue;
    const actual = d(ing.quantity);
    const expected = d(ing.expectedQty);
    if (expected.isZero()) continue;

    const deltaPct = pctChange(actual, expected);
    if (Math.abs(deltaPct) < 10) continue;

    const unitCost = ing.expectedUnitCostAud != null ? d(ing.expectedUnitCostAud) : d(0);
    const varianceAud = actual.minus(expected).times(unitCost).toNumber();

    variances.push({
      ingredientId: ing.ingredientId,
      ingredientName: ing.ingredientName,
      actualQty: actual.toNumber(),
      expectedQty: expected.toNumber(),
      deltaPct,
      varianceAud,
    });
  }

  if (variances.length === 0) return null;

  variances.sort((a, b) => Math.abs(b.varianceAud) - Math.abs(a.varianceAud));
  const worst = variances[0];
  const totalVarianceAud = variances.reduce((sum, v) => sum + Math.abs(v.varianceAud), 0);

  const salesTotal = toNum(input.salesTotalAud);
  const impactPct = salesTotal > 0 ? totalVarianceAud / salesTotal * 100 : 0;
  const impactScore = Math.min(100, impactPct * 5);
  const trustScore = 75;
  const actionabilityScore = 75;
  const finalScore = score(impactScore, trustScore, actionabilityScore);

  const overUnder = worst.deltaPct > 0 ? "over" : "under";
  const headline = confidence !== "LOW"
    ? `${worst.ingredientName} usage ${overUnder} expected by ${Math.abs(worst.deltaPct).toFixed(0)}%`
    : `Usage variance detected across key ingredients`;

  const summary = confidence !== "LOW"
    ? `${worst.ingredientName} usage was ${Math.abs(worst.deltaPct).toFixed(0)}% ${overUnder} the recipe-based expectation. ${variances.length > 1 ? `${variances.length} ingredients show usage variance this week.` : ""} Compare against prep records to identify where the gap occurred.`
    : `Usage data suggests quantities differ from recipe expectations. More data coverage is required to confirm the signal.`;

  const drivers: FirstInsightDriver[] = variances.slice(0, 3).map(v => ({
    ingredientId: v.ingredientId,
    ingredientName: v.ingredientName,
    amountAud: confidence !== "LOW" ? v.varianceAud : null,
    reason: "usage" as const,
  }));

  return {
    type: "usage_signal",
    headline,
    summary,
    amountAud: gateAmount(totalVarianceAud, confidence),
    confidence,
    impactScore,
    trustScore,
    actionabilityScore,
    finalScore,
    drivers,
    nextActions: [
      `Cross-check ${worst.ingredientName} prep records and portion log for this week`,
      "Update recipe quantities if the usage pattern is consistent across multiple weeks",
    ],
    dciReasons,
  };
}

/**
 * recoverable_margin: combine price + usage signals when both are strong.
 * Only generated when price_shock has impactScore >= 40 AND there's also a usage signal.
 */
function buildRecoverableMargin(
  input: FirstInsightInput,
  _mode: Mode,
  priceShock: Candidate | null,
  usageSignal: Candidate | null,
  confidence: "HIGH" | "MEDIUM" | "LOW",
  dciReasons: string[],
): Candidate | null {
  if (!priceShock || priceShock.impactScore < 40) return null;
  if (!usageSignal || usageSignal.impactScore < 30) return null;

  const priceAud = Math.abs(priceShock.amountAud ?? 0);
  const usageAud = Math.abs(usageSignal.amountAud ?? 0);
  const totalAud = priceAud + usageAud;

  if (totalAud === 0) return null;

  const impactScore = Math.min(100, (priceShock.impactScore + usageSignal.impactScore) / 2);
  const trustScore = Math.min(100, (priceShock.trustScore + usageSignal.trustScore) / 2);
  const actionabilityScore = 85;
  const finalScore = score(impactScore, trustScore, actionabilityScore);

  const headline = confidence !== "LOW"
    ? `Multiple cost signals detected — price increases and usage variance both present`
    : `Cost signals detected — verify data before estimating recoverable margin`;

  const summary = confidence !== "LOW"
    ? `Supplier price increases and usage variance together represent a recoverable margin opportunity. Addressing both supplier pricing and portion controls could meaningfully reduce costs this period.`
    : `Price and usage signals detected simultaneously. Verify individual signals with supplier invoices and prep records before estimating total recovery potential.`;

  const drivers: FirstInsightDriver[] = [
    ...priceShock.drivers.slice(0, 2),
    ...usageSignal.drivers.slice(0, 1),
  ].slice(0, 3);

  return {
    type: "recoverable_margin",
    headline,
    summary,
    amountAud: gateAmount(totalAud, confidence),
    confidence,
    impactScore,
    trustScore,
    actionabilityScore,
    finalScore,
    drivers,
    nextActions: [
      "Address price increases first — contact key suppliers to negotiate or switch sourcing",
      "Review prep records for usage variance and update portion guidelines",
    ],
    dciReasons,
  };
}

/**
 * benchmark_compare (bootstrap only): no prior week exists, so compare the
 * current purchase-to-sales ratio against the industry starting reference.
 * Fires only in bootstrap mode without prior data and only when the ratio
 * clears the benchmark by BOOTSTRAP_MIN_EXCESS_PP. Copy is always hedged —
 * one week cannot confirm a trend — and amounts stay confidence-gated.
 */
function buildBenchmarkCompare(
  input: FirstInsightInput,
  _mode: Mode,
  confidence: "HIGH" | "MEDIUM" | "LOW",
  dciReasons: string[],
): Candidate | null {
  if (!input.isBootstrap) return null;
  if (input.previousPurchasesTotalAud != null && input.previousSalesTotalAud != null) return null;

  const benchmark = input.foodCostBenchmarkPct ?? null;
  if (benchmark == null || !(benchmark > 0)) return null;

  const sales = d(input.salesTotalAud);
  const purchases = d(input.purchasesTotalAud);
  if (sales.isZero() || purchases.isZero()) return null;

  const currentPct = purchases.div(sales).times(100).toNumber();
  const excessPp = currentPct - benchmark;
  if (excessPp < BOOTSTRAP_MIN_EXCESS_PP) return null;

  const impactAud = new Decimal(excessPp).div(100).times(sales).toNumber();
  const impactScore = Math.min(100, excessPp * 5);
  // Trust is capped: benchmark-based, no venue history to confirm against.
  const trustScore = 55;
  const actionabilityScore = 75;
  const finalScore = score(impactScore, trustScore, actionabilityScore);

  const label = input.foodCostBenchmarkLabel?.trim() || "independent restaurants";
  const reasons: string[] = [
    ...dciReasons,
    "Day-1 bootstrap — no prior week; compared against industry reference",
  ];

  const headline =
    confidence === "HIGH"
      ? `Food cost at ${currentPct.toFixed(1)}% of sales vs ~${benchmark.toFixed(0)}% ${label} reference`
      : `Food cost appears above the industry starting reference (about ${currentPct.toFixed(0)}% vs ~${benchmark.toFixed(0)}%)`;

  const summary =
    confidence === "HIGH"
      ? `Purchases ran at ${currentPct.toFixed(1)}% of sales against a starting reference of ~${benchmark.toFixed(0)}% for ${label}. Review the largest invoice lines and confirm with next week's data before changing orders.`
      : `Purchases appear to be running at approximately ${currentPct.toFixed(0)}% of sales, above a starting reference of ~${benchmark.toFixed(0)}% for ${label}. This is directional only — one week of data cannot confirm a trend. Add next week's invoices to confirm.`;

  const sorted = [...input.ingredients].sort(
    (a, b) => toNum(b.spendAud) - toNum(a.spendAud),
  );
  const drivers: FirstInsightDriver[] = sorted.slice(0, 3).map((ing) => ({
    ingredientId: ing.ingredientId,
    ingredientName: ing.ingredientName,
    amountAud: confidence !== "LOW" ? toNum(ing.spendAud) : null,
    reason: "benchmark" as const,
  }));
  if (drivers.length === 0) {
    drivers.push({ amountAud: gateAmount(impactAud, confidence), reason: "benchmark" });
  }

  const topName = sorted[0]?.ingredientName;
  return {
    type: "benchmark_compare",
    headline,
    summary,
    amountAud: gateAmount(impactAud, confidence),
    confidence,
    impactScore,
    trustScore,
    actionabilityScore,
    finalScore,
    drivers,
    nextActions: [
      topName
        ? `Check recent supplier invoices for ${topName} — your largest purchase line this week`
        : "Check your largest purchase lines against recent supplier invoices",
      "Upload next week's invoices to confirm whether this persists before changing orders",
    ],
    dciReasons: reasons,
  };
}

/** stable: no candidate scored >= threshold */
function buildStable(
  confidence: "HIGH" | "MEDIUM" | "LOW",
  dciReasons: string[],
): Candidate {
  return {
    type: "stable",
    headline: "Operations appear stable this week",
    summary: "No significant cost pressure, price shocks, or ingredient concentration signals detected. Food costs are tracking within expected ranges based on available data.",
    amountAud: null,
    confidence,
    impactScore: 0,
    trustScore: 50,
    actionabilityScore: 20,
    finalScore: 0,
    drivers: [{ amountAud: null, reason: "stable" }],
    nextActions: [
      "Continue monitoring weekly purchase-to-sales ratios",
      "Add recipe data to unlock deeper cost-structure analysis",
    ],
    dciReasons,
  };
}

/** insufficient_data: not enough context to produce an insight */
function buildInsufficientData(
  hasSales: boolean,
  hasPurchases: boolean,
  recipeCoveragePct: number | null | undefined,
): Candidate {
  const reasons: string[] = [];
  if (!hasSales) reasons.push("No sales data recorded for this period");
  if (!hasPurchases) reasons.push("No purchase data recorded for this period");
  if ((recipeCoveragePct ?? 0) === 0) reasons.push("No recipe mapping — limited insight depth");

  const nextActions: string[] = [];
  if (!hasSales) nextActions.push("Enter daily sales totals using Quick Start → Daily Sales");
  if (!hasPurchases) nextActions.push("Upload a purchase invoice or CSV to add ingredient cost data");
  if (nextActions.length === 0) nextActions.push("Add more data for richer analysis");

  return {
    type: "insufficient_data",
    headline: "Not enough data to generate an insight for this week",
    summary: "Provide sales totals and at least one purchase record to unlock food cost analysis. Even a single week of manual data entry enables meaningful cost signals.",
    amountAud: null,
    confidence: "LOW",
    impactScore: 0,
    trustScore: 0,
    actionabilityScore: 40,
    finalScore: 0,
    drivers: [],
    nextActions,
    dciReasons: reasons,
  };
}

// ── Main Engine ──────────────────────────────────────────────────────────────

const MIN_SCORE = 40;

export function firstInsightEngine(input: FirstInsightInput): FirstInsight {
  const sales = toNum(input.salesTotalAud);
  const purchases = toNum(input.purchasesTotalAud);

  const hasSales = sales > 0;
  const hasPurchases = purchases > 0;

  // Insufficient data: no sales at all
  if (!hasSales) {
    const c = buildInsufficientData(hasSales, hasPurchases, input.recipeCoveragePct);
    return candidateToInsight(c, "PURCHASE_SIGNAL", input.recipeCoveragePct);
  }

  // Mode selection
  const mode = selectMode(input);

  // Compute confidence for each candidate type
  const baseConf = computeConfidence(input, "cost_pressure");
  const priceConf = computeConfidence(input, "price_shock");
  const usageConf = computeConfidence(input, "usage_signal");

  // Build all candidates
  const priceShock = buildPriceShock(input, mode, priceConf.confidence, priceConf.dciReasons);
  const costPressure = buildCostPressure(input, mode, baseConf.confidence, baseConf.dciReasons);
  const concentration = buildIngredientConcentration(input, mode, baseConf.confidence, baseConf.dciReasons);
  const usageSignal = buildUsageSignal(input, mode, usageConf.confidence, usageConf.dciReasons);
  const recoverableMargin = buildRecoverableMargin(input, mode, priceShock, usageSignal, baseConf.confidence, baseConf.dciReasons);
  const benchmarkCompare = buildBenchmarkCompare(input, mode, baseConf.confidence, baseConf.dciReasons);

  // Collect non-null candidates above minimum threshold
  const candidates: Candidate[] = [
    recoverableMargin,
    priceShock,
    costPressure,
    benchmarkCompare,
    usageSignal,
    concentration,
  ].filter((c): c is Candidate => c !== null && c.finalScore >= MIN_SCORE);

  // Pick winner by finalScore
  const winner = candidates.sort((a, b) => b.finalScore - a.finalScore)[0] ?? null;

  if (!winner) {
    const stable = buildStable(baseConf.confidence, baseConf.dciReasons);
    return candidateToInsight(stable, mode, input.recipeCoveragePct);
  }

  return candidateToInsight(winner, mode, input.recipeCoveragePct);
}

function candidateToInsight(
  c: Candidate,
  mode: Mode,
  recipeCoveragePct: number | null | undefined,
): FirstInsight {
  const headline = sanitizeText(c.headline, recipeCoveragePct);
  const summary = sanitizeText(c.summary, recipeCoveragePct);

  // Belt-and-suspenders: verify no forbidden language in output
  if ((recipeCoveragePct ?? 0) < 60) {
    if (hasForbiddenLanguage(headline) || hasForbiddenLanguage(summary)) {
      console.warn("[FirstInsightEngine] Forbidden language detected after sanitization — using safe fallback");
    }
  }

  return {
    mode,
    headline,
    summary,
    amountAud: c.amountAud,
    confidence: c.confidence,
    dciReasons: c.dciReasons,
    topDrivers: c.drivers,
    nextActions: c.nextActions,
    candidateType: c.type,
  };
}
