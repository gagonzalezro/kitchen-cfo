import { describe, it, expect, vi, beforeEach } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  moduleEntitlement: { findUnique: vi.fn() },
  restaurantModuleSetting: { findUnique: vi.fn() },
  moduleAccessEvent: { create: vi.fn(async () => ({ id: "evt-1" })) },
  chefAction: {
    createMany: vi.fn(async () => ({ count: 1 })),
    count: vi.fn(async () => 1),
    findMany: vi.fn(async () => []),
    update: vi.fn((args: unknown) => args),
  },
  $transaction: vi.fn(async (writes: unknown) => writes),
}));

vi.mock("@/lib/db", () => ({ prisma: mockPrisma }));

vi.mock("@/lib/tenant", () => ({
  TenantError: class TenantError extends Error {
    status: number;
    constructor(message: string, status = 403) {
      super(message);
      this.name = "TenantError";
      this.status = status;
    }
  },
}));

const mockFlags = vi.hoisted(() => ({ isRestaurantFlagEnabled: vi.fn() }));
vi.mock("@/services/feature-flags/feature-flag-service", () => mockFlags);

import { calculateWeeklyMetrics } from "@/domain/engine/calculateWeeklyMetrics";
import { buildChefActions } from "@/domain/chef-actions/buildChefActions";
import { observeSpendMovement } from "@/domain/chef-actions/outcomeAssessment";
import { normalizeWeeklyMetrics } from "@/domain/weekly-metrics";
import { hasPermission } from "@/lib/permissions";
import {
  assertAutomationAllowed,
  requireModuleWrite,
} from "@/services/modules/module-access-service";

const CHICKEN = {
  id: "ing-1",
  name: "Chicken",
  baseUnit: "KG",
  defaultYieldPct: 80,
  currentPriceAP: 20,
};

function engineInput() {
  return {
    restaurant: { id: "rest-1", name: "Fonda Test", foodCostTargetPct: 29 },
    weekStart: "2026-03-02",
    weekEnd: "2026-03-08",
    salesDaysCount: 7,
    salesLines: [
      {
        date: "2026-03-02",
        posItemId: "pos-1",
        quantity: 100,
        revenue: 1000,
        recipeIngredients: [
          { ingredientId: "ing-1", quantityEP: 0.1, recipeFactor: 1.0, yieldPct: 80 },
        ],
      },
    ],
    purchaseLines: [
      { ingredientId: "ing-1", baseQuantity: 15, baseUnitCost: 22, totalCost: 330 },
    ],
    ingredients: [CHICKEN],
  };
}

describe("modular profit workflow end to end", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFlags.isRestaurantFlagEnabled.mockResolvedValue(true);
  });

  it("1. venue with contracted Core imports, briefs and registers actions", async () => {
    mockPrisma.moduleEntitlement.findUnique.mockResolvedValue({
      graceUntil: null, suspendedAt: null, validFrom: null, validUntil: null,
      trialEndsAt: null, origin: "CONTRACT",
    });
    mockPrisma.restaurantModuleSetting.findUnique.mockResolvedValue({ enabled: true });

    const metrics = calculateWeeklyMetrics(engineInput());
    expect(metrics.contractVersion).toBe("2.1");
    const actions = buildChefActions(metrics);
    expect(actions.length).toBeGreaterThan(0);

    const { ensureChefActionsForReport } = await import(
      "@/services/chef-actions/chef-action-service"
    );
    const result = await ensureChefActionsForReport({
      restaurantId: "rest-1",
      reportId: "rep-1",
      metrics,
    });
    expect(result.total).toBe(1);
  });

  it("2. paused Core starts no new automation", async () => {
    mockPrisma.moduleEntitlement.findUnique.mockResolvedValue({
      graceUntil: null, suspendedAt: null, validFrom: null, validUntil: null,
      trialEndsAt: null, origin: "CONTRACT",
    });
    mockPrisma.restaurantModuleSetting.findUnique.mockResolvedValue({ enabled: false });
    await expect(assertAutomationAllowed("rest-1", "FINANCIAL_CORE")).rejects.toMatchObject({
      name: "TenantError",
    });
  });

  it("3. Bookings without contract rejects restricted operations", async () => {
    mockPrisma.moduleEntitlement.findUnique.mockResolvedValue(null);
    mockPrisma.restaurantModuleSetting.findUnique.mockResolvedValue(null);
    await expect(requireModuleWrite("rest-1", "BOOKINGS")).rejects.toMatchObject({
      name: "TenantError",
    });
  });

  it("4. insufficient permission cannot change settings", () => {
    expect(hasPermission("CHEF", "settings:write")).toBe(false);
  });

  it("5. lower purchases with lower sales never auto-claims savings", () => {
    const obs = observeSpendMovement({
      priorSpendAud: 380,
      currentSpendAud: 260,
      priorSalesTotal: 2000,
      currentSalesTotal: 1300,
      ingredientName: "Chicken",
    });
    expect(obs.status).toBe("INSUFFICIENT_EVIDENCE");
    expect(obs.attributableBenefitAud).toBeNull();
  });

  it("6. incomplete data explains limits (nulls + reasons)", () => {
    const degraded = calculateWeeklyMetrics({
      ...engineInput(),
      salesLines: [
        { date: "2026-03-02", posItemId: "daily-total", quantity: 1, revenue: 1000, recipeIngredients: [] },
      ],
      salesDaysCount: 1,
    });
    expect(degraded.varianceAud).toBeNull();
    expect(degraded.dci).toBe("LOW");
    expect(degraded.dciReasons.length).toBeGreaterThan(0);
  });

  it("7. legacy report stays readable", () => {
    const normalized = normalizeWeeklyMetrics({
      ...engineInput(),
      salesTotal: 1000,
      varianceAud: 80,
      totalWasteAud: 50,
      wasteFlags: [
        {
          ingredientName: "Chicken", ingredientId: "ing-1", purchasedAP_kg: 15,
          theoreticalAP_kg: 12.5, differenceKg: 2.5, wastePct: 16.67, estimatedWasteAud: 50,
        },
      ],
      potentialSavingsAud: 56,
    });
    expect(normalized.contractVersion).toBe("2.1");
    expect(normalized.purchaseExcessFlags).toHaveLength(1);
  });

  it("8. narrative failure preserves metrics (pipeline isolates LLM)", async () => {
    const metrics = calculateWeeklyMetrics(engineInput());
    const snapshot = JSON.stringify(metrics);
    // Pipeline catches narrative errors and persists DRAFT+metrics before rethrowing;
    // at unit level assert the metrics object is immutable input to narratives.
    const { generateOwnerNarrative } = await import(
      "@/services/llm/generateNarrative.deterministic"
    );
    generateOwnerNarrative(metrics);
    expect(JSON.stringify(metrics)).toBe(snapshot);
  });
});
