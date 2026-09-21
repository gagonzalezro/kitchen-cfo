/**
 * E04 delivery proof against independent PostgreSQL — NOT part of the mocked suite.
 * Runs only when VALIDATION_PG_RUN=1 (see scripts/validation/delivery-pg.sh):
 * disposable cluster, full `prisma migrate deploy`, fake SMTP sender (no real
 * provider calls). Plain `npm test` skips this file.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BASE_WEEKLY_METRICS } from "@/__tests__/fixtures/weeklyMetrics";

// Real tenant/requireModuleWrite chain, but Next/Neon server imports cannot
// load under vitest — stub the two server-only leaves (unused on this path:
// requireModuleWrite resolves membership via prisma, no cookies/Auth call).
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: { getSession: vi.fn() } }));

const enabled = process.env.VALIDATION_PG_RUN === "1";

describe.skipIf(!enabled)("E04 delivery ledger on real PostgreSQL", () => {
  let prisma: typeof import("@/lib/db").prisma;
  let deliverReport: typeof import("@/services/email/delivery-service").deliverReport;
  let restaurantId: string;
  let reportId: string;

  beforeAll(async () => {
    ({ prisma } = await import("@/lib/db"));
    ({ deliverReport } = await import("@/services/email/delivery-service"));
    const restaurant = await prisma.restaurant.create({
      data: { name: "Delivery PG Venue", ownerEmail: "owner@pg.test", chefEmail: "chef@pg.test" },
    });
    restaurantId = restaurant.id;
    await prisma.moduleEntitlement.create({
      data: { restaurantId, moduleId: "FINANCIAL_CORE", origin: "CONTRACT" },
    });
    const report = await prisma.weeklyReport.create({
      data: {
        restaurantId,
        weekStart: new Date("2026-09-14"),
        weekEnd: new Date("2026-09-20"),
        status: "GENERATED",
        metricsJson: JSON.parse(JSON.stringify(BASE_WEEKLY_METRICS)),
        narrativeOwner: "Owner narrative.",
        narrativeChef: "Chef narrative.",
      },
    });
    reportId = report.id;
  });

  afterAll(async () => {
    await prisma.reportDelivery.deleteMany({ where: { restaurantId } });
    await prisma.weeklyReport.deleteMany({ where: { restaurantId } });
    await prisma.moduleEntitlement.deleteMany({ where: { restaurantId } });
    await prisma.restaurantModuleSetting.deleteMany({ where: { restaurantId } });
    await prisma.restaurant.deleteMany({ where: { id: restaurantId } });
    await prisma.$disconnect();
  });

  it("partial failure persists per-recipient rows and keeps GENERATED", async () => {
    const calls: string[] = [];
    const sender = async ({ to }: { to: string }) => {
      calls.push(to);
      if (to === "owner@pg.test") return { data: { id: "pg-msg-owner" } };
      return { data: null, error: { name: "validation_error", message: "bad chef address" } };
    };
    const result = await deliverReport({
      restaurantId,
      reportId,
      sender,
      sleep: async () => {},
    });
    expect(result.allAccepted).toBe(false);
    expect(result.results).toMatchObject([
      { channel: "EMAIL_OWNER", status: "ACCEPTED" },
      { channel: "EMAIL_CHEF", status: "FAILED_PERMANENT" },
    ]);
    expect(await prisma.reportDelivery.count({ where: { weeklyReportId: reportId } })).toBe(2);
    const report = await prisma.weeklyReport.findUnique({ where: { id: reportId } });
    expect(report?.status).toBe("GENERATED");
  });

  it("retry sends only the failed recipient and then marks SENT", async () => {
    const calls: string[] = [];
    const sender = async ({ to }: { to: string }) => {
      calls.push(to);
      return { data: { id: `pg-msg-${to}` } };
    };
    const result = await deliverReport({
      restaurantId,
      reportId,
      sender,
      sleep: async () => {},
    });
    expect(result.allAccepted).toBe(true);
    // Owner was already ACCEPTED under the same content key: not resent.
    expect(calls).toEqual(["chef@pg.test"]);
    expect(result.results).toMatchObject([
      { channel: "EMAIL_OWNER", status: "SKIPPED_ACCEPTED", resent: false },
      { channel: "EMAIL_CHEF", status: "ACCEPTED", resent: true },
    ]);
    expect(await prisma.reportDelivery.count({ where: { weeklyReportId: reportId } })).toBe(2);
    const report = await prisma.weeklyReport.findUnique({ where: { id: reportId } });
    expect(report?.status).toBe("SENT");
  });

  it("paused module blocks the worker with zero sends; resume accepts once", async () => {
    const paused = await prisma.weeklyReport.create({
      data: {
        restaurantId,
        weekStart: new Date("2026-08-31"),
        weekEnd: new Date("2026-09-06"),
        status: "GENERATED",
        metricsJson: JSON.parse(JSON.stringify(BASE_WEEKLY_METRICS)),
        narrativeOwner: "Owner narrative.",
        narrativeChef: "Chef narrative.",
      },
    });
    // Create a pending delivery: both recipients fail transiently.
    const failing = async () => ({ data: null, error: { name: "rate_limit_exceeded", message: "slow" } });
    const first = await deliverReport({ restaurantId, reportId: paused.id, sender: failing, sleep: async () => {} });
    expect(first.allAccepted).toBe(false);

    // Pause FINANCIAL_CORE before the worker runs.
    await prisma.restaurantModuleSetting.upsert({
      where: { restaurantId_moduleId: { restaurantId, moduleId: "FINANCIAL_CORE" } },
      update: { enabled: false, updatedBy: "admin-pg" },
      create: { restaurantId, moduleId: "FINANCIAL_CORE", enabled: false, updatedBy: "admin-pg" },
    });
    const calls: string[] = [];
    const good = async ({ to }: { to: string }) => {
      calls.push(to);
      return { data: { id: `pg-msg-${to}` } };
    };
    await expect(
      deliverReport({ restaurantId, reportId: paused.id, sender: good, sleep: async () => {} }),
    ).rejects.toThrow();
    expect(calls).toEqual([]);
    // Recoverable: rows stay FAILED_TRANSIENT, report stays GENERATED.
    expect(
      await prisma.reportDelivery.count({ where: { weeklyReportId: paused.id, status: "FAILED_TRANSIENT" } }),
    ).toBe(2);
    expect((await prisma.weeklyReport.findUnique({ where: { id: paused.id } }))?.status).toBe("GENERATED");

    // Resume: exactly one send per recipient, then SENT, no duplicates.
    await prisma.restaurantModuleSetting.update({
      where: { restaurantId_moduleId: { restaurantId, moduleId: "FINANCIAL_CORE" } },
      data: { enabled: true },
    });
    const resumed = await deliverReport({ restaurantId, reportId: paused.id, sender: good, sleep: async () => {} });
    expect(resumed.allAccepted).toBe(true);
    expect(calls.sort()).toEqual(["chef@pg.test", "owner@pg.test"]);
    expect(await prisma.reportDelivery.count({ where: { weeklyReportId: paused.id, status: "ACCEPTED" } })).toBe(2);
    expect((await prisma.weeklyReport.findUnique({ where: { id: paused.id } }))?.status).toBe("SENT");

    await prisma.reportDelivery.deleteMany({ where: { weeklyReportId: paused.id } });
    await prisma.weeklyReport.delete({ where: { id: paused.id } });
  });

  it("concurrent identical deliveries keep one row per channel with one key", async () => {
    const keys: string[] = [];
    const sender = async ({ idempotencyKey }: { idempotencyKey: string }) => {
      keys.push(idempotencyKey);
      await new Promise((r) => setTimeout(r, 20));
      return { data: { id: `pg-msg-${idempotencyKey.slice(-6)}` } };
    };
    // Fresh report so both racers start with no ledger rows.
    const fresh = await prisma.weeklyReport.create({
      data: {
        restaurantId,
        weekStart: new Date("2026-09-07"),
        weekEnd: new Date("2026-09-13"),
        status: "GENERATED",
        metricsJson: JSON.parse(JSON.stringify(BASE_WEEKLY_METRICS)),
        narrativeOwner: "Owner narrative.",
        narrativeChef: "Chef narrative.",
      },
    });
    const [a, b] = await Promise.all([
      deliverReport({ restaurantId, reportId: fresh.id, sender, sleep: async () => {} }),
      deliverReport({ restaurantId, reportId: fresh.id, sender, sleep: async () => {} }),
    ]);
    expect(a.allAccepted).toBe(true);
    expect(b.allAccepted).toBe(true);
    // One ledger row per channel; every send carried the same provider
    // idempotency key, so the provider dedupes any double send.
    expect(await prisma.reportDelivery.count({ where: { weeklyReportId: fresh.id } })).toBe(2);
    expect(new Set(keys).size).toBe(2); // one key per channel, shared by both racers
    await prisma.reportDelivery.deleteMany({ where: { weeklyReportId: fresh.id } });
    await prisma.weeklyReport.delete({ where: { id: fresh.id } });
  });
});
