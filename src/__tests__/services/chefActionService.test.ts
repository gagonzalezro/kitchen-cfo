// src/__tests__/services/chefActionService.test.ts
// P0-3 — Chef Control Loop service: idempotent ensure, completion,
// week N+1 verification. Prisma is mocked; bulk-write shape is asserted.

import { describe, it, expect, vi, beforeEach } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  chefAction: {
    createMany: vi.fn(),
    count: vi.fn(),
    findMany: vi.fn(),
    findFirst: vi.fn(),
    findFirstOrThrow: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(),
  },
  actionOutcomeAssessment: {
    createMany: vi.fn(),
    findMany: vi.fn(),
  },
  weeklyReport: {
    findFirst: vi.fn(),
  },
  $transaction: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: mockPrisma,
}));

import {
  ensureChefActionsForReport,
  listChefActionsForReport,
  updateChefAction,
  verifyPriorChefActions,
} from "@/services/chef-actions/chef-action-service";
import { ChefActionStatus, ChefActionOwner } from "@prisma/client";

const METRICS = {
  suggestedChefActions: [
    "Check Chicken Breast prep quantities — 12.0% above recipe target.",
    "Review Avocado supplier pricing — AUD $60.00 weekly impact.",
  ],
  ingredientBreakdown: [
    {
      ingredientName: "Chicken Breast",
      ingredientId: "ing-chicken",
      costActualAud: 288,
      varianceAud: 48,
    },
    {
      ingredientName: "Avocado",
      ingredientId: "ing-avo",
      costActualAud: 310,
      varianceAud: 60,
    },
  ],
  purchaseExcessFlags: [],
  topMarginDrops: [],
  weekEnd: "2026-09-13",
} as unknown as Parameters<typeof ensureChefActionsForReport>[0]["metrics"];

function row(overrides = {}) {
  return {
    id: "act-1",
    restaurantId: "rest-1",
    weeklyReportId: "rep-1",
    actionKey: "abc123",
    title: "Check Chicken Breast prep quantities",
    detail: "Variance $48 this week",
    ingredientId: "ing-chicken",
    ingredientName: "Chicken Breast",
    owner: ChefActionOwner.KITCHEN,
    dueDate: new Date("2026-09-20"),
    status: ChefActionStatus.PENDING,
    completedAt: null,
    verifiedOutcome: null,
    verifiedDeltaAud: null,
    verificationNote: null,
    impactAud: { toString: () => "48" },
    ...overrides,
  };
}

describe("ensureChefActionsForReport", () => {
  beforeEach(() => vi.clearAllMocks());

  it("bulk-creates with skipDuplicates for idempotent regen", async () => {
    mockPrisma.chefAction.createMany.mockResolvedValue({ count: 2 });
    mockPrisma.chefAction.count.mockResolvedValue(2);

    const result = await ensureChefActionsForReport({
      restaurantId: "rest-1",
      reportId: "rep-1",
      metrics: METRICS,
    });

    expect(mockPrisma.chefAction.createMany).toHaveBeenCalledOnce();
    const args = mockPrisma.chefAction.createMany.mock.calls[0][0];
    expect(args.skipDuplicates).toBe(true);
    expect(args.data).toHaveLength(2);
    expect(args.data[0]).toMatchObject({
      restaurantId: "rest-1",
      weeklyReportId: "rep-1",
      owner: ChefActionOwner.KITCHEN,
    });
    expect(result).toEqual({ created: 2, total: 2 });
  });

  it("skips DB writes when the engine suggests nothing", async () => {
    const result = await ensureChefActionsForReport({
      restaurantId: "rest-1",
      reportId: "rep-1",
      metrics: { ...METRICS, suggestedChefActions: [] },
    });
    expect(result).toEqual({ created: 0, total: 0 });
    expect(mockPrisma.chefAction.createMany).not.toHaveBeenCalled();
  });
});

describe("listChefActionsForReport", () => {
  beforeEach(() => vi.clearAllMocks());

  it("enforces report ownership before listing", async () => {
    mockPrisma.weeklyReport.findFirst.mockResolvedValue(null);
    await expect(listChefActionsForReport("rep-x", "rest-1")).rejects.toThrow();
    expect(mockPrisma.chefAction.findMany).not.toHaveBeenCalled();
  });

  it("serializes rows to JSON-safe actions", async () => {
    mockPrisma.weeklyReport.findFirst.mockResolvedValue({ id: "rep-1" });
    mockPrisma.chefAction.findMany.mockResolvedValue([row()]);
    const actions = await listChefActionsForReport("rep-1", "rest-1");
    expect(actions[0]).toMatchObject({
      id: "act-1",
      dueDate: "2026-09-20",
      impactAud: 48,
      status: "PENDING",
    });
  });
});

describe("updateChefAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("stamps completedAt when marked DONE", async () => {
    mockPrisma.chefAction.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.chefAction.findFirstOrThrow.mockResolvedValue(
      row({ status: ChefActionStatus.DONE, completedAt: new Date() }),
    );
    const action = await updateChefAction("act-1", "rest-1", { status: "DONE" });
    const data = mockPrisma.chefAction.updateMany.mock.calls[0][0].data;
    expect(data.status).toBe(ChefActionStatus.DONE);
    expect(data.completedAt).toBeInstanceOf(Date);
    expect(action.status).toBe("DONE");
  });

  it("rejects VERIFIED — verification is system-owned", async () => {
    await expect(
      // @ts-expect-error VERIFIED is intentionally not patchable
      updateChefAction("act-1", "rest-1", { status: "VERIFIED" }),
    ).rejects.toThrow(/Invalid status/);
  });

  it("throws 404-shaped error for foreign actions", async () => {
    mockPrisma.chefAction.updateMany.mockResolvedValue({ count: 0 });
    await expect(updateChefAction("act-x", "rest-1", { status: "DONE" })).rejects.toThrow(
      "Chef action not found",
    );
  });
});

describe("verifyPriorChefActions", () => {
  beforeEach(() => vi.clearAllMocks());

  const breakdown = (entries: Array<{ id: string; name: string; spend: number }>) =>
    entries.map((e) => ({
      ingredientId: e.id,
      ingredientName: e.name,
      costActualAud: e.spend,
    }));

  const metricsWithSales = (
    entries: Array<{ id: string; name: string; spend: number }>,
    salesTotal = 2000,
  ) => ({
    ingredientBreakdown: breakdown(entries),
    salesTotal,
    salesDaysCount: 7,
  });

  it("closes DONE actions as VERIFIED with observation (never attributed benefit)", async () => {
    mockPrisma.chefAction.findMany.mockResolvedValue([
      row({ id: "act-1", status: ChefActionStatus.DONE }),
    ]);
    mockPrisma.chefAction.update.mockImplementation((args: unknown) => args);
    mockPrisma.actionOutcomeAssessment.createMany.mockResolvedValue({ id: "ass-1" });
    mockPrisma.$transaction.mockResolvedValue([]);

    const summary = await verifyPriorChefActions({
      restaurantId: "rest-1",
      priorReportId: "rep-n",
      evaluatedReportId: "rep-n-plus-one",
      priorMetrics: metricsWithSales([{ id: "ing-chicken", name: "Chicken Breast", spend: 380 }]) as never,
      currentMetrics: metricsWithSales([{ id: "ing-chicken", name: "Chicken Breast", spend: 260 }]) as never,
    });

    expect(summary).toMatchObject({ checked: 1, verified: 1, improved: 1 });
    expect(mockPrisma.$transaction).toHaveBeenCalledOnce();
    const writes = mockPrisma.$transaction.mock.calls[0][0] as Array<{
      data: Record<string, unknown>;
    }>;
    // update() mock returns its args object: { where, data }
    expect(writes).toHaveLength(2);
    expect((writes[0] as unknown as { data: Record<string, unknown> }).data).toMatchObject({
      verifiedOutcome: "improved",
      verifiedDeltaAud: 120,
      status: ChefActionStatus.VERIFIED,
    });
    // Assessment appended with null attributable benefit (legacy methodology).
    expect(mockPrisma.actionOutcomeAssessment.createMany).toHaveBeenCalledOnce();
    const assessment = mockPrisma.actionOutcomeAssessment.createMany.mock.calls[0][0] as {
      data: Record<string, unknown>;
    };
    expect(assessment.data).toMatchObject({
      observedOutcome: "OBSERVED_IMPROVEMENT",
      attributableBenefitAud: null,
    });
  });

  it("keeps PENDING actions open even when spend improved (no execution, no close)", async () => {
    mockPrisma.chefAction.findMany.mockResolvedValue([
      row({ id: "act-pending", status: ChefActionStatus.PENDING }),
    ]);
    mockPrisma.chefAction.update.mockImplementation((args: unknown) => args);
    mockPrisma.actionOutcomeAssessment.createMany.mockResolvedValue({ id: "ass-2" });
    mockPrisma.$transaction.mockResolvedValue([]);

    const summary = await verifyPriorChefActions({
      restaurantId: "rest-1",
      priorReportId: "rep-n",
      evaluatedReportId: "rep-n-plus-one",
      priorMetrics: metricsWithSales([{ id: "ing-chicken", name: "Chicken Breast", spend: 380 }]) as never,
      currentMetrics: metricsWithSales([{ id: "ing-chicken", name: "Chicken Breast", spend: 260 }]) as never,
    });

    expect(summary).toMatchObject({ checked: 1, verified: 0, improved: 1 });
    const writes = mockPrisma.$transaction.mock.calls[0][0] as Array<unknown>;
    const data = (writes[0] as unknown as { data: Record<string, unknown> }).data;
    expect(data.status).toBeUndefined();
    expect(mockPrisma.actionOutcomeAssessment.createMany).toHaveBeenCalledOnce();
  });

  it("records INSUFFICIENT_EVIDENCE when spend falls with sales (volume unresolved)", async () => {
    mockPrisma.chefAction.findMany.mockResolvedValue([
      row({ id: "act-3", status: ChefActionStatus.PENDING }),
    ]);
    mockPrisma.chefAction.update.mockImplementation((args: unknown) => args);
    mockPrisma.actionOutcomeAssessment.createMany.mockResolvedValue({ id: "ass-3" });
    mockPrisma.$transaction.mockResolvedValue([]);

    const summary = await verifyPriorChefActions({
      restaurantId: "rest-1",
      priorReportId: "rep-n",
      evaluatedReportId: "rep-n-plus-one",
      priorMetrics: metricsWithSales([{ id: "ing-chicken", name: "Chicken Breast", spend: 380 }], 2000) as never,
      currentMetrics: metricsWithSales([{ id: "ing-chicken", name: "Chicken Breast", spend: 260 }], 1300) as never,
    });

    expect(summary).toMatchObject({ checked: 1, verified: 0, insufficientEvidence: 1 });
    const assessment = mockPrisma.actionOutcomeAssessment.createMany.mock.calls[0][0] as {
      data: Record<string, unknown>;
    };
    expect(assessment.data).toMatchObject({
      observedOutcome: "INSUFFICIENT_EVIDENCE",
      attributableBenefitAud: null,
    });
  });

  it("retry uses the same assessment identity and skips duplicates", async () => {
    mockPrisma.chefAction.findMany.mockResolvedValue([
      row({ id: "act-1", status: ChefActionStatus.DONE }),
    ]);
    mockPrisma.chefAction.update.mockImplementation((args: unknown) => args);
    mockPrisma.actionOutcomeAssessment.createMany.mockResolvedValue({ id: "ass-x" });
    mockPrisma.$transaction.mockResolvedValue([]);

    const input = {
      restaurantId: "rest-1",
      priorReportId: "rep-n",
      evaluatedReportId: "rep-n-plus-one",
      priorMetrics: metricsWithSales([{ id: "ing-chicken", name: "Chicken Breast", spend: 380 }]) as never,
      currentMetrics: metricsWithSales([{ id: "ing-chicken", name: "Chicken Breast", spend: 260 }]) as never,
    };
    await verifyPriorChefActions(input);
    await verifyPriorChefActions(input);

    expect(mockPrisma.actionOutcomeAssessment.createMany).toHaveBeenCalledTimes(2);
    const [first, retry] = mockPrisma.actionOutcomeAssessment.createMany.mock.calls;
    expect(first[0].data.id).toBe(retry[0].data.id);
    expect(first[0].skipDuplicates).toBe(true);
    for (const call of mockPrisma.actionOutcomeAssessment.createMany.mock.calls) {
      const data = (call[0] as { data: Record<string, unknown> }).data;
      expect(data.attributableBenefitAud).toBeNull();
    }
  });

  it("keeps worsened PENDING actions open with evidence attached", async () => {
    mockPrisma.chefAction.findMany.mockResolvedValue([
      row({ id: "act-2", status: ChefActionStatus.PENDING }),
    ]);
    mockPrisma.chefAction.update.mockImplementation((args: unknown) => args);
    mockPrisma.actionOutcomeAssessment.createMany.mockResolvedValue({ id: "ass-4" });
    mockPrisma.$transaction.mockResolvedValue([]);

    const summary = await verifyPriorChefActions({
      restaurantId: "rest-1",
      priorReportId: "rep-n",
      evaluatedReportId: "rep-n-plus-one",
      priorMetrics: metricsWithSales([{ id: "ing-chicken", name: "Chicken Breast", spend: 200 }]) as never,
      currentMetrics: metricsWithSales([{ id: "ing-chicken", name: "Chicken Breast", spend: 260 }]) as never,
    });

    expect(summary).toMatchObject({ checked: 1, verified: 0, worsened: 1 });
    const writes = mockPrisma.$transaction.mock.calls[0][0] as Array<unknown>;
    const data = (writes[0] as unknown as { data: Record<string, unknown> }).data;
    expect(data.verifiedOutcome).toBe("worsened");
    expect(data.status).toBeUndefined();
    expect(String(data.verificationNote)).toMatch(/still \$260/i);
  });
});
