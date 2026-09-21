import type {
  InsightRule,
  InsightRuleMetric,
  InsightRuleScope,
  InsightRuleSeverity,
} from "@prisma/client";
import { getOptionalPrismaDelegate, missingPrismaClientError } from "@/lib/prisma-compat";
import { getHqOverview } from "@/services/intelligence/hq-overview";
import { getIngredientIntelligence } from "@/services/intelligence/ingredient-intelligence";
import { getSupplierScorecards } from "@/services/intelligence/supplier-scorecards";
import type {
  HqOverviewResult,
  IngredientIntelligenceResult,
  InsightRuleEvaluation,
  InsightRuleMatch,
  SupplierScorecardResult,
} from "@/services/intelligence/types";

export interface CreateInsightRuleInput {
  restaurantId: string;
  name: string;
  metric: InsightRuleMetric;
  scope?: InsightRuleScope;
  severity?: InsightRuleSeverity;
  threshold: number;
  minOccurrences?: number;
  note?: string | null;
}

export async function createInsightRule(input: CreateInsightRuleInput) {
  const insightRule = getOptionalPrismaDelegate<{
    create: (args: unknown) => Promise<InsightRule>;
  }>("insightRule", "Insight rules");

  if (!insightRule?.create) {
    throw missingPrismaClientError("Insight rules");
  }

  return insightRule.create({
    data: {
      restaurantId: input.restaurantId,
      name: input.name.trim(),
      metric: input.metric,
      scope: input.scope ?? "RESTAURANT",
      severity: input.severity ?? "WATCH",
      threshold: input.threshold,
      minOccurrences: input.minOccurrences ?? 1,
      note: input.note ?? null,
    },
  });
}

export async function updateInsightRule(params: {
  restaurantId: string;
  id: string;
  name?: string;
  metric?: InsightRuleMetric;
  scope?: InsightRuleScope;
  severity?: InsightRuleSeverity;
  threshold?: number;
  minOccurrences?: number;
  note?: string | null;
  isActive?: boolean;
}) {
  const insightRule = getOptionalPrismaDelegate<{
    findFirst: (args: unknown) => Promise<{ id: string } | null>;
    update: (args: unknown) => Promise<InsightRule>;
  }>("insightRule", "Insight rules");

  if (!insightRule?.findFirst || !insightRule?.update) {
    throw missingPrismaClientError("Insight rules");
  }

  const existing = await insightRule.findFirst({
    where: { id: params.id, restaurantId: params.restaurantId },
    select: { id: true },
  });

  if (!existing) {
    throw new Error("Insight rule not found");
  }

  return insightRule.update({
    where: { id: params.id },
    data: {
      ...(params.name !== undefined ? { name: params.name.trim() } : {}),
      ...(params.metric !== undefined ? { metric: params.metric } : {}),
      ...(params.scope !== undefined ? { scope: params.scope } : {}),
      ...(params.severity !== undefined ? { severity: params.severity } : {}),
      ...(params.threshold !== undefined ? { threshold: params.threshold } : {}),
      ...(params.minOccurrences !== undefined
        ? { minOccurrences: params.minOccurrences }
        : {}),
      ...(params.note !== undefined ? { note: params.note } : {}),
      ...(params.isActive !== undefined ? { isActive: params.isActive } : {}),
    },
  });
}

export async function deleteInsightRule(restaurantId: string, id: string) {
  const insightRule = getOptionalPrismaDelegate<{
    findFirst: (args: unknown) => Promise<{ id: string } | null>;
    delete: (args: unknown) => Promise<unknown>;
  }>("insightRule", "Insight rules");

  if (!insightRule?.findFirst || !insightRule?.delete) {
    throw missingPrismaClientError("Insight rules");
  }

  const existing = await insightRule.findFirst({
    where: { id, restaurantId },
    select: { id: true },
  });

  if (!existing) {
    throw new Error("Insight rule not found");
  }

  await insightRule.delete({ where: { id } });
}

function evaluateIngredientRule(
  metric: InsightRuleMetric,
  threshold: number,
  minOccurrences: number,
  ingredientData: IngredientIntelligenceResult,
): InsightRuleMatch[] {
  switch (metric) {
    case "RECURRING_INGREDIENT_LEAKAGE":
      return ingredientData.rows
        .filter(
          (row) =>
            row.totalLeakageAud >= threshold && row.weeksFlagged >= minOccurrences,
        )
        .map((row) => ({
          label: row.ingredientName,
          value: row.totalLeakageAud,
          detail: `${row.weeksFlagged} weeks flagged`,
        }));

    case "RECURRENT_WASTE":
      return ingredientData.rows
        .filter(
          (row) =>
            row.totalWasteAud + row.totalPrepLossAud >= threshold &&
            row.wasteWeeks + row.prepLossWeeks >= minOccurrences,
        )
        .map((row) => ({
          label: row.ingredientName,
          value: row.totalWasteAud + row.totalPrepLossAud,
          detail: `${row.wasteWeeks + row.prepLossWeeks} waste-heavy weeks`,
        }));

    case "PURCHASE_SURGE":
      return ingredientData.rows
        .filter(
          (row) =>
            row.totalPurchaseAud >= threshold &&
            row.purchaseWeeks >= minOccurrences,
        )
        .map((row) => ({
          label: row.ingredientName,
          value: row.totalPurchaseAud,
          detail: `${row.purchaseWeeks} purchase-surged weeks`,
        }));

    default:
      return [];
  }
}

function evaluateSupplierRule(
  threshold: number,
  minOccurrences: number,
  supplierData: SupplierScorecardResult,
): InsightRuleMatch[] {
  return supplierData.rows
    .filter(
      (row) =>
        row.averageAbsPriceChangePct >= threshold &&
        row.priceIncreaseCount >= minOccurrences,
    )
    .map((row) => ({
      label: row.supplierName,
      value: row.averageAbsPriceChangePct,
      detail: `${row.priceIncreaseCount} price increase events`,
    }));
}

function evaluateBranchVarianceRule(
  threshold: number,
  hqData: HqOverviewResult,
): InsightRuleMatch[] {
  return hqData.locations
    .filter((row) => (row.varianceAud ?? 0) >= threshold)
    .map((row) => ({
      label: row.name,
      value: row.varianceAud ?? 0,
      detail: row.latestWeekStart ? `Latest week ${row.latestWeekStart}` : "No recent report",
    }));
}

export async function getInsightRuleEvaluations(params: {
  restaurantId: string;
  brandId: string;
  userId: string;
}) {
  const insightRule = getOptionalPrismaDelegate<{
    findMany: (args: unknown) => Promise<InsightRule[]>;
  }>("insightRule", "Insight rules");

  if (!insightRule?.findMany) {
    return [] satisfies InsightRuleEvaluation[];
  }

  const rules = await insightRule.findMany({
    where: { restaurantId: params.restaurantId },
    orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }],
  });

  if (rules.length === 0) {
    return [] satisfies InsightRuleEvaluation[];
  }

  const needsIngredientData = rules.some((rule) =>
    [
      "RECURRING_INGREDIENT_LEAKAGE",
      "RECURRENT_WASTE",
      "PURCHASE_SURGE",
    ].includes(rule.metric),
  );
  const needsSupplierData = rules.some(
    (rule) => rule.metric === "SUPPLIER_PRICE_VOLATILITY",
  );
  const needsHqData = rules.some((rule) => rule.metric === "BRANCH_VARIANCE");

  const [ingredientData, supplierData, hqData] = await Promise.all([
    needsIngredientData ? getIngredientIntelligence(params.restaurantId) : null,
    needsSupplierData ? getSupplierScorecards(params.restaurantId) : null,
    needsHqData ? getHqOverview(params.userId, params.brandId) : null,
  ]);

  return rules.map((rule) => {
    let matches: InsightRuleMatch[] = [];
    const threshold = Number(rule.threshold);

    switch (rule.metric) {
      case "RECURRING_INGREDIENT_LEAKAGE":
      case "RECURRENT_WASTE":
      case "PURCHASE_SURGE":
        if (ingredientData) {
          matches = evaluateIngredientRule(
            rule.metric,
            threshold,
            rule.minOccurrences,
            ingredientData,
          );
        }
        break;
      case "SUPPLIER_PRICE_VOLATILITY":
        if (supplierData) {
          matches = evaluateSupplierRule(
            threshold,
            rule.minOccurrences,
            supplierData,
          );
        }
        break;
      case "BRANCH_VARIANCE":
        if (hqData) {
          matches = evaluateBranchVarianceRule(threshold, hqData);
        }
        break;
    }

    return {
      id: rule.id,
      name: rule.name,
      metric: rule.metric,
      scope: rule.scope,
      severity: rule.severity,
      threshold,
      minOccurrences: rule.minOccurrences,
      isActive: rule.isActive,
      note: rule.note,
      matchCount: rule.isActive ? matches.length : 0,
      topMatches: rule.isActive
        ? matches.toSorted((a, b) => b.value - a.value).slice(0, 3)
        : [],
      updatedAt: rule.updatedAt.toISOString(),
    };
  });
}
