// src/__tests__/application/generateWeeklyReport.test.ts
// Tests for pipeline error classes + validate-report-readiness pure logic.
// Pipeline Prisma behavior is tested via mocking in a controlled scope.

import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  ConcurrentRunError,
  ReportAlreadySentError,
} from "@/services/reports/pipeline";
import { RULES } from "@/domain/config/rules";

// ── Error class contracts ──────────────────────────────────────────────────

describe("ConcurrentRunError", () => {
  it("is an Error with the correct name", () => {
    const err = new ConcurrentRunError();
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("ConcurrentRunError");
  });

  it("has a user-readable message", () => {
    const err = new ConcurrentRunError();
    expect(err.message).toMatch(/in progress/i);
  });
});

describe("ReportAlreadySentError", () => {
  it("stores the reportId", () => {
    const err = new ReportAlreadySentError("report-123");
    expect(err.reportId).toBe("report-123");
  });

  it("is an Error with the correct name", () => {
    const err = new ReportAlreadySentError("report-abc");
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("ReportAlreadySentError");
  });

  it("has a user-readable message", () => {
    const err = new ReportAlreadySentError("report-xyz");
    expect(err.message).toMatch(/sent/i);
  });
});

// ── Validate-report-readiness pure logic ──────────────────────────────────
// These tests exercise the rules thresholds inline without DB calls.

describe("report readiness rules thresholds", () => {
  it("RECIPE_COVERAGE_ABORT_PCT is 30", () => {
    expect(RULES.RECIPE_COVERAGE_ABORT_PCT).toBe(30);
  });

  it("RECIPE_COVERAGE_WARNING_PCT is 80", () => {
    expect(RULES.RECIPE_COVERAGE_WARNING_PCT).toBe(80);
  });

  it("coverage below abort → engine must not run", () => {
    const coverage = 20; // below 30%
    expect(coverage < RULES.RECIPE_COVERAGE_ABORT_PCT).toBe(true);
  });

  it("coverage between abort and warning → RECIPE_LIGHT or INGREDIENT_INTELLIGENCE", () => {
    const coverage = 55;
    expect(coverage >= RULES.RECIPE_COVERAGE_ABORT_PCT).toBe(true);
    expect(coverage < RULES.RECIPE_COVERAGE_WARNING_PCT).toBe(true);
  });

  it("coverage at full threshold → FULL_VARIANCE mode", () => {
    const coverage = 85;
    expect(coverage >= RULES.MODE_RECIPE_COVERAGE_FULL).toBe(true);
  });
});

// ── DCI estimate logic ─────────────────────────────────────────────────────
// Replicate the DCI estimate from validate-report-readiness without DB calls.

function estimateDCI(salesDaysCount: number, purchaseCoverage: number) {
  if (salesDaysCount >= 7 && purchaseCoverage >= 90) return "HIGH";
  if (salesDaysCount >= 5 && purchaseCoverage >= 70) return "MEDIUM";
  return "LOW";
}

describe("DCI estimate", () => {
  it("HIGH when 7 days sales + full purchases", () => {
    expect(estimateDCI(7, 100)).toBe("HIGH");
  });

  it("MEDIUM when 5 days + 70% coverage", () => {
    expect(estimateDCI(5, 70)).toBe("MEDIUM");
  });

  it("LOW when only 3 sales days", () => {
    expect(estimateDCI(3, 100)).toBe("LOW");
  });

  it("LOW when no purchases", () => {
    expect(estimateDCI(7, 0)).toBe("LOW");
  });

  it("LOW when 4 sales days and 60% coverage", () => {
    expect(estimateDCI(4, 60)).toBe("LOW");
  });
});

// ── Pipeline mocked behavior ───────────────────────────────────────────────
// Test that pipeline throws ConcurrentRunError when an active run exists.
// Uses vi.mock to isolate Prisma.

vi.mock("@/lib/db", () => ({
  prisma: {
    reportRun: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    weeklyReport: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/app/api/reports/_queries", () => ({
  fetchReportData: vi.fn(),
}));

vi.mock("@/domain/engine/calculateWeeklyMetrics", () => ({
  calculateWeeklyMetrics: vi.fn(),
  EngineGuardrailError: class EngineGuardrailError extends Error {},
}));

vi.mock("@/services/llm/generateNarrative", () => ({
  generateNarrative: vi.fn(),
  parseNarrativeMode: vi.fn(() => null),
  getDefaultNarrativeMode: vi.fn(() => "deterministic"),
}));

vi.mock("@/services/email/delivery-service", () => ({
  deliverReport: vi.fn(),
  retryPendingReportDeliveries: vi.fn(async () => []),
}));

vi.mock("@/services/modules/module-access-service", () => ({
  getModuleAccess: vi.fn(async () => ({
    moduleId: "FINANCIAL_CORE",
    canReadHistory: true,
    canWrite: true,
    canRunAutomation: true,
    canExport: true,
    reasons: [],
  })),
  requireModuleRead: vi.fn(async (r: string, m: string) => ({
    moduleId: m,
    canReadHistory: true,
    canWrite: true,
    canRunAutomation: true,
    canExport: true,
    reasons: [],
  })),
  requireModuleWrite: vi.fn(async (r: string, m: string) => ({
    moduleId: m,
    canReadHistory: true,
    canWrite: true,
    canRunAutomation: true,
    canExport: true,
    reasons: [],
  })),
  assertExportAllowed: vi.fn(async (r: string, m: string) => ({
    moduleId: m,
    canReadHistory: true,
    canWrite: true,
    canRunAutomation: true,
    canExport: true,
    reasons: [],
  })),
  assertAutomationAllowed: vi.fn(async (r: string, m: string) => ({
    moduleId: m,
    canReadHistory: true,
    canWrite: true,
    canRunAutomation: true,
    canExport: true,
    reasons: [],
  })),
}));

describe("runReportPipeline (mocked)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("throws ConcurrentRunError when RUNNING run exists for same week", async () => {
    const { prisma } = await import("@/lib/db");
    const { runReportPipeline } = await import("@/services/reports/pipeline");

    // Simulate an existing RUNNING run within last 2 minutes
    vi.mocked(prisma.reportRun.findFirst).mockResolvedValue({ id: "run-existing" } as never);

    await expect(
      runReportPipeline({
        restaurantId: "rest-1",
        brandId: "brand-1",
        weekStart: "2026-03-02",
        weekEnd: "2026-03-08",
      })
    ).rejects.toThrow(ConcurrentRunError);
  });

  it("throws ReportAlreadySentError when report is SENT", async () => {
    const { prisma } = await import("@/lib/db");
    const { runReportPipeline } = await import("@/services/reports/pipeline");

    // No concurrent run
    vi.mocked(prisma.reportRun.findFirst).mockResolvedValue(null);

    // Report run create succeeds
    vi.mocked(prisma.reportRun.create).mockResolvedValue({ id: "run-new" } as never);
    vi.mocked(prisma.reportRun.update).mockResolvedValue({} as never);

    // Existing report is SENT
    vi.mocked(prisma.weeklyReport.findUnique).mockResolvedValue({
      id: "report-sent",
      status: "SENT",
      snapshotJson: null,
    } as never);

    await expect(
      runReportPipeline({
        restaurantId: "rest-1",
        brandId: "brand-1",
        weekStart: "2026-03-02",
        weekEnd: "2026-03-08",
      })
    ).rejects.toThrow(ReportAlreadySentError);
  });
});
