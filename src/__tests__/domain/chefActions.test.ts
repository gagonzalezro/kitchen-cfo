// src/__tests__/domain/chefActions.test.ts
// P0-3 — Chef Control Loop: structured checklist builder + N+1 verification.
// Pure domain: no Prisma, no I/O.

import { describe, it, expect } from "vitest";
import {
  buildChefActions,
  extractActionIngredient,
  inferActionOwner,
  actionKeyForTitle,
  MAX_CHEF_ACTIONS,
} from "@/domain/chef-actions/buildChefActions";
import {
  verifyActionOutcome,
  VERIFY_DELTA_THRESHOLD_AUD,
} from "@/domain/chef-actions/verifyChefActions";

const BREAKDOWN = [
  {
    ingredientName: "Chicken Breast",
    ingredientId: "ing-chicken",
    baseUnit: "KG",
    currentPriceAP: 12,
    yieldPct: 100,
    theoreticalConsumptionAP: 20,
    actualPurchasedAP: 24,
    differenceAP: 4,
    costTheoreticalAud: 240,
    costActualAud: 288,
    varianceAud: 48,
  },
  {
    ingredientName: "Avocado",
    ingredientId: "ing-avo",
    baseUnit: "EACH",
    currentPriceAP: 2.5,
    yieldPct: 100,
    theoreticalConsumptionAP: 100,
    actualPurchasedAP: 100,
    differenceAP: 0,
    costTheoreticalAud: 250,
    costActualAud: 310,
    varianceAud: 60,
  },
];

const METRICS = {
  suggestedChefActions: [
    "Check Chicken Breast prep quantities — 12.0% above recipe target.",
    "Review Avocado supplier pricing — AUD $60.00 weekly impact.",
    "Check ordering levels for Rice — largest purchase this week.",
  ],
  ingredientBreakdown: BREAKDOWN,
  purchaseExcessFlags: [],
  topMarginDrops: [],
  weekEnd: "2026-09-13",
} as unknown as Parameters<
  typeof import("@/services/chef-actions/chef-action-service").ensureChefActionsForReport
>[0]["metrics"];

describe("extractActionIngredient", () => {
  it("parses Check/Review patterns", () => {
    expect(extractActionIngredient("Check Chicken Breast prep quantities — 12% over.")).toBe(
      "Chicken Breast",
    );
    expect(extractActionIngredient("Review Avocado supplier pricing — up 5%.")).toBe("Avocado");
  });

  it("returns null when no ingredient is identifiable", () => {
    expect(extractActionIngredient("Operations appear stable this week")).toBeNull();
  });
});

describe("inferActionOwner", () => {
  it("routes supplier/pricing/ordering to SHARED, prep to KITCHEN", () => {
    expect(inferActionOwner("Review Avocado supplier pricing")).toBe("SHARED");
    expect(inferActionOwner("Check ordering levels for Rice")).toBe("SHARED");
    expect(inferActionOwner("Check Chicken prep quantities")).toBe("KITCHEN");
  });
});

describe("buildChefActions", () => {
  it("structures engine strings with owner + ingredient evidence", () => {
    const actions = buildChefActions(METRICS);
    expect(actions).toHaveLength(3);
    expect(actions[0]).toMatchObject({
      ingredientId: "ing-chicken",
      ingredientName: "Chicken Breast",
      owner: "KITCHEN",
    });
    expect(actions[0].detail).toMatch(/\$48/);
    expect(actions[1].owner).toBe("SHARED");
  });

  it(`caps at ${MAX_CHEF_ACTIONS} actions`, () => {
    const metrics = {
      ...METRICS,
      suggestedChefActions: ["Check A prep x", "Check B prep x", "Check C prep x", "Check D prep x"],
    } as never;
    expect(buildChefActions(metrics)).toHaveLength(MAX_CHEF_ACTIONS);
  });

  it("dedups REPEAT escalations of the same action via stable key", () => {
    const title = "Check Chicken Breast prep quantities — 12% above target.";
    const repeat = `REPEAT: ${title} — issue persisted from last week.`;
    expect(actionKeyForTitle(title)).toBe(actionKeyForTitle(repeat));
    const metrics = {
      ...METRICS,
      suggestedChefActions: [title, repeat],
    } as never;
    expect(buildChefActions(metrics)).toHaveLength(1);
  });

  it("returns [] when the engine suggests nothing", () => {
    expect(buildChefActions({ ...METRICS, suggestedChefActions: [] } as never)).toEqual([]);
  });
});

describe("verifyActionOutcome", () => {
  it("marks improved when spend fell beyond the threshold", () => {
    const result = verifyActionOutcome(380, 260, "Chicken Breast");
    expect(result).toMatchObject({ outcome: "improved", deltaAud: 120 });
    expect(result!.note).toMatch(/Down \$120/);
  });

  it("marks worsened with 'still $260' evidence when spend persists", () => {
    const result = verifyActionOutcome(260, 260 + 5, "Avocado");
    // +5 move is within threshold → unchanged; force worsened with a real gap
    expect(result!.outcome).toBe("unchanged");
    const worse = verifyActionOutcome(200, 260, "Avocado");
    expect(worse).toMatchObject({ outcome: "worsened", deltaAud: -60 });
    expect(worse!.note).toMatch(/still \$260/i);
  });

  it(`stays unchanged within ±$${VERIFY_DELTA_THRESHOLD_AUD}`, () => {
    expect(verifyActionOutcome(260, 250, "Rice")!.outcome).toBe("unchanged");
  });

  it("returns null when either week has no spend", () => {
    expect(verifyActionOutcome(null, 200, "Rice")).toBeNull();
    expect(verifyActionOutcome(200, undefined, "Rice")).toBeNull();
  });
});
