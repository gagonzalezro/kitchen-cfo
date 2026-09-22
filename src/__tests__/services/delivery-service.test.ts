import { beforeEach, describe, expect, it, vi } from "vitest";
import { BASE_WEEKLY_METRICS } from "@/__tests__/fixtures/weeklyMetrics";

const mocks = vi.hoisted(() => ({
  weeklyReport: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  restaurant: { findUnique: vi.fn() },
  reportDelivery: { findUnique: vi.fn(), upsert: vi.fn(), count: vi.fn() },
  requireModuleWrite: vi.fn(),
  assertAutomationAllowed: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    weeklyReport: mocks.weeklyReport,
    restaurant: mocks.restaurant,
    reportDelivery: mocks.reportDelivery,
  },
}));

vi.mock("@/services/modules/module-access-service", () => ({
  requireModuleWrite: mocks.requireModuleWrite,
  assertAutomationAllowed: mocks.assertAutomationAllowed,
}));

import {
  classifyResendResult,
  classifyThrownError,
  deliverReport,
  retryPendingReportDeliveries,
} from "@/services/email/delivery-service";

const REPORT = {
  id: "rep-1",
  restaurantId: "rest-1",
  status: "GENERATED",
  metricsJson: BASE_WEEKLY_METRICS,
  narrativeOwner: "Owner narrative.",
  narrativeChef: "Chef narrative.",
};
const RESTAURANT = { ownerEmail: "owner@venue.com", chefEmail: "chef@venue.com" };

const okSender = (id = "msg-1") => vi.fn(async () => ({ data: { id } }));
const noopSleep = async () => {};

describe("E04/P01: Resend result classification", () => {
  it("accepts data with a provider id", () => {
    expect(classifyResendResult({ data: { id: "msg-1" } })).toEqual({ providerMessageId: "msg-1" });
  });
  it("returned error without throw is a visible failure, never SENT", () => {
    expect(() => classifyResendResult({ data: null, error: { name: "validation_error", message: "bad to" } }))
      .toThrowError(expect.objectContaining({ transient: false }));
  });
  it("missing id with no error is transient (uncertain outcome)", () => {
    expect(() => classifyResendResult({ data: {} }))
      .toThrowError(expect.objectContaining({ transient: true, code: "missing_id" }));
  });
  it.each(["rate_limit_exceeded", "monthly_quota_exceeded", "internal_server_error"])(
    "transient SDK code %s retries",
    (code) => {
      expect(() => classifyResendResult({ data: null, error: { name: code, message: code } }))
        .toThrowError(expect.objectContaining({ transient: true }));
    },
  );
  it("thrown 429 is transient, thrown 400 is permanent", () => {
    expect(classifyThrownError({ statusCode: 429, message: "slow" })).toMatchObject({ transient: true });
    expect(classifyThrownError({ statusCode: 400, message: "bad" })).toMatchObject({ transient: false });
    expect(classifyThrownError(new Error("fetch failed"))).toMatchObject({ transient: true });
  });
});

describe("E04/P01: deliverReport ledger", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireModuleWrite.mockResolvedValue({ canWrite: true });
    mocks.assertAutomationAllowed.mockResolvedValue({ canRunAutomation: true });
    mocks.weeklyReport.findUnique.mockResolvedValue(REPORT);
    mocks.restaurant.findUnique.mockResolvedValue(RESTAURANT);
    mocks.reportDelivery.findUnique.mockResolvedValue(null);
    mocks.reportDelivery.upsert.mockImplementation(async (args: unknown) => args);
  });

  it("zero recipients is never SENT and sends nothing", async () => {
    mocks.restaurant.findUnique.mockResolvedValue({ ownerEmail: null, chefEmail: null });
    const sender = okSender();
    const result = await deliverReport({ restaurantId: "rest-1", reportId: "rep-1", sender, sleep: noopSleep });
    expect(result).toMatchObject({ allAccepted: false, results: [] });
    expect(sender).not.toHaveBeenCalled();
    expect(mocks.weeklyReport.update).not.toHaveBeenCalled();
  });

  it("partial failure persists per-recipient states and keeps GENERATED", async () => {
    const sender = vi.fn(async ({ to }: { to: string }) =>
      to === "owner@venue.com"
        ? { data: { id: "msg-owner" } }
        : { data: null, error: { name: "validation_error", message: "bad chef address" } },
    );
    const result = await deliverReport({ restaurantId: "rest-1", reportId: "rep-1", sender, sleep: noopSleep });
    expect(result.allAccepted).toBe(false);
    expect(result.results).toMatchObject([
      { channel: "EMAIL_OWNER", status: "ACCEPTED", providerMessageId: "msg-owner" },
      { channel: "EMAIL_CHEF", status: "FAILED_PERMANENT" },
    ]);
    expect(mocks.reportDelivery.upsert).toHaveBeenCalledTimes(2);
    // Never SENT on partial delivery.
    expect(mocks.weeklyReport.update).not.toHaveBeenCalled();
  });

  it("retry resends only the failed recipient and then marks SENT", async () => {
    const store = new Map<string, { status: string; providerMessageId?: string | null; attempts: number }>();
    mocks.reportDelivery.findUnique.mockImplementation(async ({ where }: never) =>
      (store.get((where as { idempotencyKey: string }).idempotencyKey) as never) ?? null,
    );
    mocks.reportDelivery.upsert.mockImplementation(async ({ where, create, update }: never) => {
      const key = (where as { idempotencyKey: string }).idempotencyKey;
      const next = { ...(update as object), ...(create as object) };
      store.set(key, next as never);
      return next;
    });
    const failing = vi.fn(async ({ to }: { to: string }) =>
      to === "owner@venue.com"
        ? { data: { id: "msg-owner" } }
        : { data: null, error: { name: "validation_error", message: "bad" } },
    );
    const first = await deliverReport({ restaurantId: "rest-1", reportId: "rep-1", sender: failing, sleep: noopSleep });
    expect(first.allAccepted).toBe(false);

    const succeeding = vi.fn(async ({ to }: { to: string }) => ({ data: { id: `msg-${to}` } }));
    const second = await deliverReport({ restaurantId: "rest-1", reportId: "rep-1", sender: succeeding, sleep: noopSleep });
    // Owner already ACCEPTED under the same content key: not resent.
    expect(second.results).toMatchObject([
      { channel: "EMAIL_OWNER", status: "SKIPPED_ACCEPTED", resent: false },
      { channel: "EMAIL_CHEF", status: "ACCEPTED", resent: true },
    ]);
    expect(succeeding).toHaveBeenCalledTimes(1);
    expect(second.allAccepted).toBe(true);
    expect(mocks.weeklyReport.update).toHaveBeenCalledWith({
      where: { id: "rep-1" },
      data: { status: "SENT" },
    });
  });

  it("429 retries inline with the persisted idempotency key, then accepts", async () => {
    let calls = 0;
    const sender = vi.fn(async () => {
      calls += 1;
      return calls === 1
        ? { data: null, error: { name: "rate_limit_exceeded", message: "slow down" } }
        : { data: { id: "msg-retry" } };
    });
    mocks.restaurant.findUnique.mockResolvedValue({ ownerEmail: "owner@venue.com", chefEmail: null });
    const result = await deliverReport({ restaurantId: "rest-1", reportId: "rep-1", sender, sleep: noopSleep });
    expect(result.allAccepted).toBe(true);
    expect(sender).toHaveBeenCalledTimes(2);
    const keys = (sender.mock.calls as unknown[][]).map((c) => (c[0] as { idempotencyKey: string }).idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
    expect(mocks.reportDelivery.upsert).toHaveBeenCalledOnce();
  });

  it("timeout becomes FAILED_TRANSIENT with a next retry time", async () => {
    const hanging = vi.fn(async () => new Promise<never>(() => {}));
    mocks.restaurant.findUnique.mockResolvedValue({ ownerEmail: "owner@venue.com", chefEmail: null });
    const result = await deliverReport({
      restaurantId: "rest-1",
      reportId: "rep-1",
      sender: hanging,
      sleep: noopSleep,
      timeoutMs: 5,
    });
    expect(result.results).toMatchObject([{ status: "FAILED_TRANSIENT", attempts: 3 }]);
    expect(mocks.reportDelivery.upsert).toHaveBeenCalledOnce();
    const upsertArg = mocks.reportDelivery.upsert.mock.calls[0][0] as {
      create: { nextRetryAt: Date | null; lastError: string };
    };
    expect(upsertArg.create.nextRetryAt).toBeInstanceOf(Date);
    expect(upsertArg.create.lastError).toMatch(/timed out/i);
  });

  it("worker crash between provider accept and ledger persist recovers by key", async () => {
    const keys: string[] = [];
    const sender = vi.fn(async ({ idempotencyKey }: { idempotencyKey: string }) => {
      keys.push(idempotencyKey);
      return { data: { id: `pg-msg-${keys.length}` } };
    });
    mocks.restaurant.findUnique.mockResolvedValue({ ownerEmail: "owner@venue.com", chefEmail: null });
    // First attempt: provider accepts, then the worker dies before persist.
    mocks.reportDelivery.upsert.mockRejectedValueOnce(new Error("worker died"));
    await expect(
      deliverReport({ restaurantId: "rest-1", reportId: "rep-1", sender, sleep: noopSleep }),
    ).rejects.toThrow("worker died");
    // Retry recomputes the identical key: provider dedupes, ledger keeps one row.
    mocks.reportDelivery.upsert.mockImplementation(async (args: unknown) => args);
    const retry = await deliverReport({ restaurantId: "rest-1", reportId: "rep-1", sender, sleep: noopSleep });
    expect(retry.allAccepted).toBe(true);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
    // Two physical upsert calls (one crashed, one persisted) against the same
    // unique key: a single logical row, provider-deduped by the stable key.
    expect(mocks.reportDelivery.upsert).toHaveBeenCalledTimes(2);
    for (const call of mocks.reportDelivery.upsert.mock.calls) {
      expect((call[0] as { where: { idempotencyKey: string } }).where.idempotencyKey).toBe(keys[0]);
    }
  });

  it("suspended module denies delivery before any send or row", async () => {
    const { TenantError } = await import("@/lib/tenant").catch(() => ({ TenantError: Error }));
    mocks.assertAutomationAllowed.mockRejectedValue(new TenantError("suspended"));
    const sender = okSender();
    await expect(
      deliverReport({ restaurantId: "rest-1", reportId: "rep-1", sender, sleep: noopSleep }),
    ).rejects.toThrow();
    expect(sender).not.toHaveBeenCalled();
    expect(mocks.reportDelivery.upsert).not.toHaveBeenCalled();
  });

  it("paused module blocks automated sends but allows an explicit manual resend", async () => {
    const { TenantError } = await import("@/lib/tenant").catch(() => ({ TenantError: Error }));
    mocks.assertAutomationAllowed.mockRejectedValue(new TenantError("paused"));
    mocks.requireModuleWrite.mockResolvedValue({ canWrite: true });
    const sender = okSender();
    await expect(
      deliverReport({ restaurantId: "rest-1", reportId: "rep-1", sender, sleep: noopSleep }),
    ).rejects.toThrow();
    expect(sender).not.toHaveBeenCalled();
    expect(mocks.reportDelivery.upsert).not.toHaveBeenCalled();
    // D10 manual resend: same content, write access, paused is fine.
    const manual = await deliverReport({
      restaurantId: "rest-1",
      reportId: "rep-1",
      mode: "manual",
      sender,
      sleep: noopSleep,
    });
    expect(manual.allAccepted).toBe(true);
    expect(sender).toHaveBeenCalledTimes(2);
  });
});

describe("E04/JOB-03: retryPendingReportDeliveries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireModuleWrite.mockResolvedValue({ canWrite: true });
    mocks.assertAutomationAllowed.mockResolvedValue({ canRunAutomation: true });
    mocks.weeklyReport.findUnique.mockResolvedValue(REPORT);
    mocks.restaurant.findUnique.mockResolvedValue(RESTAURANT);
    mocks.reportDelivery.findUnique.mockResolvedValue(null);
    mocks.reportDelivery.upsert.mockImplementation(async (args: unknown) => args);
  });

  it("retries GENERATED with failed rows and skips fully accepted ones", async () => {
    mocks.weeklyReport.findMany.mockResolvedValue([{ id: "rep-1" }, { id: "rep-2" }]);
    mocks.reportDelivery.count.mockImplementation(async ({ where }: never) => {
      const w = where as { weeklyReportId: string; status?: { not: string } };
      if (w.weeklyReportId === "rep-1") return w.status ? 1 : 2; // one failed
      return w.status ? 0 : 1; // rep-2 fully accepted
    });
    const outcomes = await retryPendingReportDeliveries({
      restaurantId: "rest-1",
      sender: okSender(),
      sleep: noopSleep,
    });
    expect(outcomes.map((o) => o.reportId)).toEqual(["rep-1"]);
  });
});
