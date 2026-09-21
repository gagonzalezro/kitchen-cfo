import { describe, it, expect } from "vitest";
import { BASE_WEEKLY_METRICS } from "@/__tests__/fixtures/weeklyMetrics";
import { ownerReportHtml } from "@/services/email/templates/ownerReport";
import { chefReportHtml } from "@/services/email/templates/chefReport";
import { generateOwnerNarrative } from "@/services/llm/generateNarrative.deterministic";
import { buildReportDecisionBrief } from "@/services/reports/report-decision-brief";
import { buildReportActions } from "@/services/reports/report-artifacts";
import { deriveInsights } from "@/domain/insights/derive";

const BANNED = [
  /action worked/i,
  /is working\./i,
  /waste confirmed/i,
  /could recover up to/i,
  /\bis recoverable\b/i,
];

describe("report honesty — no claim stronger than the evidence", () => {
  const insights = deriveInsights(BASE_WEEKLY_METRICS);
  const actions = buildReportActions(BASE_WEEKLY_METRICS, insights);

  it("owner email separates estimate from cash", () => {
    const html = ownerReportHtml(BASE_WEEKLY_METRICS, "Summary.", "rep-1");
    for (const pattern of BANNED) expect(html).not.toMatch(pattern);
    expect(html).toMatch(/not recovered cash/i);
  });

  it("chef email never claims confirmed waste", () => {
    const html = chefReportHtml(BASE_WEEKLY_METRICS, "Brief.", "rep-1");
    expect(html).not.toMatch(/waste confirmed/i);
    expect(html).not.toMatch(/action worked/i);
  });

  it("deterministic narrative labels opportunity as estimate", () => {
    const text = generateOwnerNarrative(BASE_WEEKLY_METRICS);
    expect(text).not.toMatch(/could recover up to/i);
    expect(text).toMatch(/estimate/i);
  });

  it("decision brief never sums opportunity, addressed and savings", () => {
    const brief = buildReportDecisionBrief({
      metrics: BASE_WEEKLY_METRICS,
      insights,
      actions,
      status: "GENERATED",
      narrativeStatus: "GENERATED",
    });
    expect(brief.recoveryLine).toMatch(/estimate/i);
    expect(brief.recoveryLine).not.toMatch(/\bis recoverable\b/i);
  });
});
