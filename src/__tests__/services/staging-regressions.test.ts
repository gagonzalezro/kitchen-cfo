import { beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeWeeklyMetrics } from "@/domain/weekly-metrics";
import { getTotalPurchaseExcessAud, getTotalPurchaseExcessKg } from "@/domain/finance/financial-semantics";
import { assessPriceChange } from "@/domain/chef-actions/outcomeAssessment";
import { BASE_WEEKLY_METRICS } from "@/__tests__/fixtures/weeklyMetrics";

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  prepItem: { findMany: vi.fn() },
  prepTask: { findMany: vi.fn(), createMany: vi.fn() },
}));
vi.mock("@/lib/db", () => ({ prisma: mocks }));
vi.mock("@/services/modules/module-access-service", () => ({ getModuleAccess: mocks.access }));
import { getTasksForDate } from "@/services/prep/prep-service";

describe("staging review regressions", () => {
  beforeEach(() => vi.resetAllMocks());

  it.each(["not contracted", "paused", "suspended"])("PREP %s preserves history without generating tasks", async () => {
    mocks.access.mockResolvedValue({ canRunAutomation: false });
    mocks.prepItem.findMany.mockResolvedValue([{ id: "new-item" }]);
    mocks.prepTask.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "historical-task" }]);
    expect(await getTasksForDate("restaurant-a", new Date("2026-09-21"))).toEqual([{ id: "historical-task" }]);
    expect(mocks.prepTask.createMany).not.toHaveBeenCalled();
    expect(mocks.access).toHaveBeenCalledWith("restaurant-a", "PREP");
  });

  it("canonical null stays unavailable even if old aliases contain values", () => {
    const metrics = { ...BASE_WEEKLY_METRICS, totalPurchaseExcessAud: null, totalPurchaseExcess_kg: null, totalWasteAud: 99, totalWaste_kg: 9 };
    expect(getTotalPurchaseExcessAud(metrics)).toBeNull();
    expect(getTotalPurchaseExcessKg(metrics)).toBeNull();
    const normalized = normalizeWeeklyMetrics(metrics);
    expect(normalized.totalPurchaseExcessAud).toBeNull();
    expect(normalized.totalPurchaseExcess_kg).toBeNull();
  });

  it("legacy breakdown keeps historical monetary values and methodology", () => {
    const normalized = normalizeWeeklyMetrics({ ...BASE_WEEKLY_METRICS, contractVersion: "2.0", methodologyVersion: undefined, recoverableMarginAud: 50, recoverableBreakdown: [{ source: "waste", amountAud: 100, recoveryRate: 0.5, recoverableAud: 50 }] });
    expect(normalized.methodologyVersion).toBe("v2.0-legacy");
    expect(normalized.recoverableBreakdown?.[0].recoverableAud).toBe(50);
    expect(normalized.recoverableMarginAud).toBe(50);
  });

  it("V1 retains its legacy methodology without inventing a new financial breakdown", () => {
    const legacy = Object.fromEntries(Object.entries(BASE_WEEKLY_METRICS).filter(
      ([key]) => !["contractVersion", "methodologyVersion"].includes(key),
    ));
    const normalized = normalizeWeeklyMetrics(legacy);
    expect(normalized.methodologyVersion).toBe("v1-legacy");
    expect(normalized.recoverableBreakdown).toEqual([]);
    expect(normalized.potentialSavingsAud).toBe(BASE_WEEKLY_METRICS.potentialSavingsAud);
  });

  it.each([
    { eligibleQtyAP: Infinity }, { baselinePriceAP: Infinity }, { currentPriceAP: NaN },
    { ingredientId: " " }, { baselineLabel: " " }, { baselineUnit: "", currentUnit: "" },
  ])("price-change rejects missing or non-finite evidence: %j", (override) => {
    const result = assessPriceChange({ ingredientId: "ingredient-a", ingredientName: "Chicken", baselineUnit: "KG", currentUnit: "KG", baselinePriceAP: 22, currentPriceAP: 20, baselineLabel: "2026-09-07/2026-09-13", priceVerified: true, conditionsComparable: true, eligibleQtyAP: 10, ...override });
    expect(result.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(result.attributableBenefitAud).toBeNull();
  });
});
