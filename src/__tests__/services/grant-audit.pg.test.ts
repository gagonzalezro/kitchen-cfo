/**
 * E01 proof against independent PostgreSQL — NOT part of the mocked suite.
 * Runs only when VALIDATION_PG_RUN=1 (see scripts/validation/grant-audit-pg.sh),
 * which provisions a disposable cluster and points DATABASE_URL at it.
 * Plain `npm test` skips this file.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const enabled = process.env.VALIDATION_PG_RUN === "1";

describe.skipIf(!enabled)("E01 grant audit + concurrency on real PostgreSQL", () => {
  let prisma: typeof import("@/lib/db").prisma;
  let grantModuleEntitlement: typeof import("@/services/modules/module-management-service").grantModuleEntitlement;
  let restaurantId: string;

  beforeAll(async () => {
    ({ prisma } = await import("@/lib/db"));
    ({ grantModuleEntitlement } = await import("@/services/modules/module-management-service"));
    const restaurant = await prisma.restaurant.create({ data: { name: "Grant PG Test Venue" } });
    restaurantId = restaurant.id;
  });

  afterAll(async () => {
    await prisma.moduleAccessEvent.deleteMany({ where: { restaurantId } });
    await prisma.moduleEntitlement.deleteMany({ where: { restaurantId } });
    await prisma.restaurant.deleteMany({ where: { id: restaurantId } });
    await prisma.$disconnect();
  });

  it("audit failure rolls back the grant — no orphan entitlement", async () => {
    // Failure injection without touching migrations: hide the audit table so
    // the event INSERT fails while the entitlement UPSERT would succeed.
    // Both run in one transaction, so the grant must roll back entirely.
    await prisma.$executeRawUnsafe(`ALTER TABLE "ModuleAccessEvent" RENAME TO "ModuleAccessEvent_hidden"`);
    try {
      await expect(
        grantModuleEntitlement({
          restaurantId,
          moduleId: "BOOKINGS",
          origin: "PILOT",
          actor: "admin-pg",
          reason: "audit sink unavailable",
        }),
      ).rejects.toThrow();
      // The upsert ran first inside the same transaction: rollback must have
      // removed it. A best-effort audit would have left this row behind.
      const leftover = await prisma.moduleEntitlement.count({ where: { restaurantId } });
      expect(leftover).toBe(0);
    } finally {
      await prisma.$executeRawUnsafe(`ALTER TABLE "ModuleAccessEvent_hidden" RENAME TO "ModuleAccessEvent"`);
    }
  });

  it("two concurrent identical grants yield one entitlement and one event", async () => {
    const payload = {
      restaurantId,
      moduleId: "PREP" as const,
      origin: "PILOT" as const,
      actor: "admin-pg",
      reason: "concurrent replay",
    };
    const [first, second] = await Promise.all([
      grantModuleEntitlement(payload),
      grantModuleEntitlement(payload),
    ]);
    // Exactly one writer; the loser dedupes (order is nondeterministic).
    expect([first.deduped, second.deduped].sort()).toEqual([false, true]);
    expect(await prisma.moduleEntitlement.count({ where: { restaurantId, moduleId: "PREP" } })).toBe(1);
    expect(
      await prisma.moduleAccessEvent.count({
        where: { restaurantId, moduleId: "PREP", kind: "ENTITLEMENT_GRANTED" },
      }),
    ).toBe(1);
  });

  it("sequential replay after concurrency stays deduped", async () => {
    const again = await grantModuleEntitlement({
      restaurantId,
      moduleId: "PREP",
      origin: "PILOT",
      actor: "admin-pg",
      reason: "concurrent replay",
    });
    expect(again.deduped).toBe(true);
    expect(
      await prisma.moduleAccessEvent.count({
        where: { restaurantId, moduleId: "PREP", kind: "ENTITLEMENT_GRANTED" },
      }),
    ).toBe(1);
  });

  it("locks are per-key: different modules proceed independently", async () => {
    const [a, b] = await Promise.all([
      grantModuleEntitlement({
        restaurantId,
        moduleId: "FINANCIAL_CORE",
        origin: "CONTRACT",
        actor: "admin-pg",
      }),
      grantModuleEntitlement({
        restaurantId,
        moduleId: "INTELLIGENCE",
        origin: "CONTRACT",
        actor: "admin-pg",
      }),
    ]);
    expect(a.deduped).toBe(false);
    expect(b.deduped).toBe(false);
    expect(
      await prisma.moduleEntitlement.count({
        where: { restaurantId, moduleId: { in: ["FINANCIAL_CORE", "INTELLIGENCE"] } },
      }),
    ).toBe(2);
  });
});
