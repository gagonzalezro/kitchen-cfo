import { beforeEach, describe, expect, it, vi } from "vitest";
import { BASE_WEEKLY_METRICS } from "@/__tests__/fixtures/weeklyMetrics";

const reportRunFindFirst = vi.fn();
const reportRunCreate = vi.fn();
const reportRunUpdate = vi.fn();
const weeklyReportFindUnique = vi.fn();
const weeklyReportFindMany = vi.fn();
const weeklyReportUpdate = vi.fn();
const prismaTransaction = vi.fn();
const txWeeklyReportFindUnique = vi.fn();
const txWeeklyReportUpsert = vi.fn();
const fetchReportData = vi.fn();
const calculateWeeklyMetrics = vi.fn();
const generateNarrative = vi.fn();
const resolveFlags = vi.fn();

vi.mock("@/lib/db", () => ({
  prisma: {
    $transaction: prismaTransaction,
    reportRun: {
      findFirst: reportRunFindFirst,
      create: reportRunCreate,
      update: reportRunUpdate,
    },
    weeklyReport: {
      findUnique: weeklyReportFindUnique,
      findMany: weeklyReportFindMany,
      update: weeklyReportUpdate,
    },
  },
}));

vi.mock("@/app/api/reports/_queries", () => ({
  fetchReportData,
}));

vi.mock("@/domain/engine/calculateWeeklyMetrics", () => ({
  calculateWeeklyMetrics,
  EngineGuardrailError: class EngineGuardrailError extends Error {},
}));

vi.mock("@/services/llm/generateNarrative", () => ({
  generateNarrative,
  parseNarrativeMode: vi.fn(() => null),
  getDefaultNarrativeMode: vi.fn(() => "deterministic"),
}));

vi.mock("@/services/email/delivery-service", () => ({
  deliverReport: vi.fn(),
  retryPendingReportDeliveries: vi.fn(async () => []),
}));

vi.mock("@/services/feature-flags/feature-flag-service", () => ({
  resolveFlags,
}));

vi.mock("@/services/modules/module-access-service", () => ({
  assertAutomationAllowed: vi.fn(async () => ({
    moduleId: "FINANCIAL_CORE",
    canReadHistory: true,
    canWrite: true,
    canRunAutomation: true,
    canExport: true,
    reasons: [],
  })),
}));

describe("runReportPipeline narrative isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    reportRunFindFirst.mockResolvedValue(null);
    reportRunCreate.mockResolvedValue({ id: "run-1" });
    reportRunUpdate.mockResolvedValue({});

    weeklyReportFindUnique.mockResolvedValue(null);
    weeklyReportFindMany.mockResolvedValue([]);
    weeklyReportUpdate.mockResolvedValue({});

    txWeeklyReportFindUnique.mockResolvedValue(null);
    txWeeklyReportUpsert.mockResolvedValue({ id: "report-1" });
    prismaTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        weeklyReport: {
          findUnique: txWeeklyReportFindUnique,
          upsert: txWeeklyReportUpsert,
        },
      }),
    );

    fetchReportData.mockResolvedValue({
      restaurant: {
        id: "rest-1",
        name: "Fonda Test",
        foodCostTargetPct: 29,
        ownerEmail: null,
        chefEmail: null,
      },
      weekStart: "2026-03-02",
      weekEnd: "2026-03-08",
      salesDaysCount: 7,
      salesLines: [],
      purchaseLines: [],
      ingredients: [],
    });
    calculateWeeklyMetrics.mockReturnValue(BASE_WEEKLY_METRICS);
    generateNarrative.mockRejectedValue(new Error("ollama down"));
    resolveFlags.mockResolvedValue({
      flags: {},
      overrides: {},
      disabledDetectors: new Set(),
    });
  });

  it("keeps the report generated when the narrative layer fails", async () => {
    const { runReportPipeline } = await import("@/services/reports/pipeline");

    const result = await runReportPipeline({
      restaurantId: "rest-1",
      brandId: "brand-1",
      weekStart: "2026-03-02",
      weekEnd: "2026-03-08",
    });

    expect(result.status).toBe("GENERATED");
    expect(result.narrativeStatus).toBe("FAILED");
    expect(result.narrativeError).toContain("ollama down");

    expect(txWeeklyReportUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          actionsJson: expect.any(Array),
          snapshotJson: expect.objectContaining({
            version: 2,
            engineInput: expect.objectContaining({
              weekStart: "2026-03-02",
              weekEnd: "2026-03-08",
            }),
          }),
          narrativeStatus: "PENDING",
          status: "DRAFT",
        }),
        create: expect.objectContaining({
          actionsJson: expect.any(Array),
          snapshotJson: expect.objectContaining({
            version: 2,
            engineInput: expect.objectContaining({
              weekStart: "2026-03-02",
              weekEnd: "2026-03-08",
            }),
          }),
          narrativeStatus: "PENDING",
          status: "DRAFT",
        }),
      }),
    );

    expect(weeklyReportUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "report-1" },
        data: expect.objectContaining({
          status: "GENERATED",
          narrativeStatus: "FAILED",
          narrativeOwner: null,
          narrativeChef: null,
        }),
      }),
    );
  });
});
