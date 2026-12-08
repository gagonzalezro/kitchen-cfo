import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  restaurants: vi.fn(), report: vi.fn(), validate: vi.fn(), retry: vi.fn(), run: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ prisma: { restaurant: { findMany: mocks.restaurants }, weeklyReport: { findUnique: mocks.report } } }));
vi.mock("@/lib/logger", () => ({ createRouteLogger: () => ({ info: vi.fn(), error: vi.fn(), done: vi.fn() }) }));
vi.mock("@/lib/tenant", () => ({ resolveBrandId: async (id: string) => id }));
vi.mock("@/app/api/reports/_queries", () => ({ validateReportData: mocks.validate }));
vi.mock("@/services/email/delivery-service", () => ({ retryPendingReportDeliveries: mocks.retry }));
vi.mock("@/services/reports/pipeline", () => ({
  runReportPipeline: mocks.run,
  ConcurrentRunError: class extends Error {}, ReportAlreadySentError: class extends Error {}, EngineGuardrailError: class extends Error {},
}));
import { GET } from "@/app/api/cron/weekly-reports/route";

afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

it("skips sent reports, retries generated deliveries and bounds new pipelines despite failures", async () => {
  vi.stubEnv("CRON_SECRET", "test-secret");
  mocks.restaurants.mockResolvedValue(Array.from({ length: 10 }, (_, i) => ({ id: String(i), name: `R${i}`, timezone: "Australia/Sydney" })));
  mocks.validate.mockResolvedValue([]);
  mocks.report.mockImplementation(async ({ where }) => where.restaurantId_weekStart.restaurantId === "0" ? { status: "SENT" } : where.restaurantId_weekStart.restaurantId === "1" ? { status: "GENERATED" } : null);
  mocks.retry.mockResolvedValue([]);
  let active = 0, peak = 0;
  mocks.run.mockImplementation(async ({ restaurantId }) => {
    active++; peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active--;
    if (restaurantId === "2") throw new Error("failed");
    return { status: "SENT" };
  });
  const response = await GET(new NextRequest("http://localhost/api/cron/weekly-reports", { headers: { authorization: "Bearer test-secret" } }));
  const body = await response.json();
  expect(response.status).toBe(200);
  expect(peak).toBeLessThanOrEqual(3);
  expect(mocks.run).toHaveBeenCalledTimes(8);
  expect(mocks.run.mock.calls.some(([input]) => ["0", "1"].includes(input.restaurantId))).toBe(false);
  expect(mocks.retry).toHaveBeenCalledWith({ restaurantId: "1" });
  expect(body.results).toEqual(expect.arrayContaining([expect.objectContaining({ restaurant: "R2", status: "error" }), expect.objectContaining({ restaurant: "R9", status: "SENT" })]));
});
