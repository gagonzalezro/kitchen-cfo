import { describe, expect, it } from "vitest";
import { BASE_WEEKLY_METRICS } from "@/__tests__/fixtures/weeklyMetrics";
import {
  buildReportActions,
  buildReportArtifacts,
} from "@/services/reports/report-artifacts";
import { deriveInsights } from "@/domain/insights/derive";

describe("report artifacts", () => {
  it("builds structured actions with owner, due date and evidence", () => {
    const insights = deriveInsights(BASE_WEEKLY_METRICS);
    const actions = buildReportActions(BASE_WEEKLY_METRICS, insights);

    expect(actions.length).toBeGreaterThan(0);
    expect(actions[0]).toMatchObject({
      owner: "Shared",
      due: "This week",
      ingredientId: "ing-1",
    });
    expect(actions[0].evidence.length).toBeGreaterThan(0);
  });

  it("builds owner and chef evidence blocks from the same action plan", () => {
    const artifacts = buildReportArtifacts({
      metrics: BASE_WEEKLY_METRICS,
    });

    expect(artifacts.ownerEvidence.length).toBeGreaterThan(0);
    expect(artifacts.chefEvidence.length).toBeGreaterThan(0);
    expect(
      artifacts.ownerEvidence.some((item) => item.label === "Food cost gap"),
    ).toBe(true);
    expect(
      artifacts.chefEvidence.some((item) => item.label === "Purchase-excess exposure"),
    ).toBe(true);
  });

  it("reuses stored actions for backward-compatible report reads", () => {
    const artifacts = buildReportArtifacts({
      metrics: BASE_WEEKLY_METRICS,
      storedActions: [
        {
          id: "manual",
          title: "Stored action",
          detail: "Keep this action",
          owner: "Owner",
          due: "This week",
          priority: "notable",
          impactAud: 42,
          sourceInsightTypes: ["price_spike"],
          evidence: [{ label: "Impact at stake", value: "$42.00" }],
        },
      ],
    });

    expect(artifacts.actions).toHaveLength(1);
    expect(artifacts.actions[0].title).toBe("Stored action");
  });
});
