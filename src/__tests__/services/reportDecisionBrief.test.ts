import { describe, expect, it } from "vitest";
import type { Insight } from "@/domain/insights/types";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { BASE_WEEKLY_METRICS } from "@/__tests__/fixtures/weeklyMetrics";
import { buildReportDecisionBrief } from "@/services/reports/report-decision-brief";
import type { ReportActionItem } from "@/services/reports/report-artifacts";

function buildMetrics(overrides: Partial<WeeklyMetricsJSON>): WeeklyMetricsJSON {
  return {
    ...BASE_WEEKLY_METRICS,
    varianceAud: 0,
    varianceDirection: "ON_TARGET",
    priceVarianceDetails: [],
    purchaseAnomalies: [],
    usageVarianceDetails: [],
    recipeDriftFlags: [],
    varianceBreakdown: null,
    prepLossSignals: [],
    wasteFlags: [],
    topMarginDrops: [],
    dciReasons: ["Coverage is partial"],
    narrativeStatus: "GENERATED",
    recoverableMarginAud: 120,
    supplierRecommendations: [],
    healthcheck: [],
    ...overrides,
  };
}

function buildInsights(count: number): Insight[] {
  return Array.from({ length: count }, (_, index) => ({
    type: "price_spike",
    severity: "critical",
    ingredientId: `ing-${index + 1}`,
    ingredientName: `Ingredient ${index + 1}`,
    headline: `Ingredient ${index + 1} price moved`,
    explanation: `Ingredient ${index + 1} moved against plan.`,
    actionable: `Review Ingredient ${index + 1} pricing.`,
    impactAud: 300 - index * 10,
  }));
}

function buildActions(count: number): ReportActionItem[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `price:${index + 1}`,
    title: `Legacy action ${index + 1}`,
    detail: `Action detail ${index + 1}`,
    owner: "Owner",
    due: "This week",
    priority: index === 0 ? "critical" : "notable",
    impactAud: 300 - index * 20,
    sourceInsightTypes: ["price_spike"],
    ingredientId: `ing-${index + 1}`,
    ingredientName: `Ingredient ${index + 1}`,
    evidence: [],
  }));
}

describe("buildReportDecisionBrief", () => {
  it("shows the decision numbers in the right order and caps actions at 3", () => {
    const brief = buildReportDecisionBrief({
      metrics: buildMetrics({ dci: "LOW", dciScore: 42 }),
      insights: buildInsights(6),
      actions: buildActions(6),
      status: "GENERATED",
      narrativeStatus: "GENERATED",
    });

    expect(brief.numbers.map((item) => item.label)).toEqual([
      "Variance",
      "Recoverable",
      "Sales",
    ]);
    expect(brief.actions).toHaveLength(3);
    expect(brief.actions[0].title).toContain("Ingredient 1");
    expect(brief.confidenceNote).toContain("partial");
  });

  it("caps driver signals at 3 for LOW confidence and 5 for HIGH confidence", () => {
    const lowBrief = buildReportDecisionBrief({
      metrics: buildMetrics({ dci: "LOW", dciScore: 42 }),
      insights: buildInsights(6),
      actions: buildActions(6),
      status: "GENERATED",
      narrativeStatus: "GENERATED",
    });

    const highBrief = buildReportDecisionBrief({
      metrics: buildMetrics({ dci: "HIGH", dciScore: 92 }),
      insights: buildInsights(6),
      actions: buildActions(6),
      status: "GENERATED",
      narrativeStatus: "GENERATED",
    });

    expect(lowBrief.drivers).toHaveLength(3);
    expect(highBrief.drivers).toHaveLength(5);
  });
});
