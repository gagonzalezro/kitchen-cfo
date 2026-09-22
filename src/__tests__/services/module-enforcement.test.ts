import { describe, it, expect, vi, beforeEach } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  moduleEntitlement: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn() },
  restaurantModuleSetting: { findUnique: vi.fn(), upsert: vi.fn() },
  moduleAccessEvent: { create: vi.fn(async () => ({ id: "evt-1" })), findFirst: vi.fn() },
  chefAction: { update: vi.fn(), findMany: vi.fn() },
  $transaction: vi.fn(),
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

import { getModuleAccess } from "@/services/modules/module-access-service";
import {
  grantModuleEntitlement,
  updateModuleSetting,
} from "@/services/modules/module-management-service";
import { decideModuleAccess } from "@/domain/modules/module-access";

describe("module enforcement across entries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFlags.isRestaurantFlagEnabled.mockResolvedValue(true);
    // E01: entitlement writes run inside $transaction; the callback receives
    // a client exposing the same delegates.
    mockPrisma.$transaction.mockImplementation(async (cb: (tx: unknown) => unknown) =>
      cb(mockPrisma),
    );
  });

  it("tenant A cannot use tenant B's grant (decision is per-restaurant)", async () => {
    mockPrisma.moduleEntitlement.findUnique.mockImplementation(({ where }: never) => {
      const { restaurantId } = (where as { restaurantId_moduleId: { restaurantId: string } })
        .restaurantId_moduleId;
      if (restaurantId === "rest-A") return { graceUntil: null, suspendedAt: null, validFrom: null, validUntil: null, trialEndsAt: null, origin: "CONTRACT" };
      return null;
    });
    mockPrisma.restaurantModuleSetting.findUnique.mockResolvedValue(null);

    const a = await getModuleAccess("rest-A", "BOOKINGS");
    const b = await getModuleAccess("rest-B", "BOOKINGS");
    expect(a.canWrite).toBe(true);
    expect(b.canWrite).toBe(false);
  });

  it("a venue settings update never grants a contract", async () => {
    mockPrisma.restaurantModuleSetting.upsert.mockResolvedValue({ id: "s1" });
    await updateModuleSetting({
      restaurantId: "rest-1",
      moduleId: "BOOKINGS",
      enabled: true,
      actor: "owner-1",
    });
    expect(mockPrisma.restaurantModuleSetting.upsert).toHaveBeenCalledOnce();
    expect(mockPrisma.moduleEntitlement.upsert).not.toHaveBeenCalled();
  });

  it("service layer re-checks: no entitlement → write throws even on direct call", async () => {
    mockPrisma.moduleEntitlement.findUnique.mockResolvedValue(null);
    mockPrisma.restaurantModuleSetting.findUnique.mockResolvedValue(null);
    const { requireModuleWrite } = await import(
      "@/services/modules/module-access-service"
    );
    await expect(requireModuleWrite("rest-1", "BOOKINGS")).rejects.toMatchObject({
      name: "TenantError",
    });
  });

  it("paused module blocks jobs (canRunAutomation false, writes for entry stay open)", () => {
    const decision = decideModuleAccess({
      moduleId: "FINANCIAL_CORE",
      entitlement: { flagEnabled: true },
      setting: { enabled: false },
      flagAvailable: true,
    });
    expect(decision.canRunAutomation).toBe(false);
    // Shared imports keep working while paused: entry stays open.
    expect(decision.canWrite).toBe(true);
    expect(decision.canReadHistory).toBe(true);
  });

  it("shared purchase/sales sources are not gated on one module", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const root = path.resolve(process.cwd(), "src/app/api");
    const gated: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === "route.ts") {
          const src = fs.readFileSync(full, "utf8");
          // Admin invoice verification routes correctly require FINANCIAL_CORE write;
          // they are not shared purchase/sales import routes.
          if (
            /purchases|sales/.test(full) &&
            /module-access-service|module-guard/.test(src) &&
            !/purchases\/batches.*\/(verify|revoke)/.test(full)
          ) {
            gated.push(full);
          }
        }
      }
    };
    walk(root);
    expect(gated).toEqual([]);
  });

  it("repeated grants/settings are idempotent (upsert on stable keys)", async () => {    mockPrisma.moduleEntitlement.upsert.mockResolvedValue({ id: "e1" });
    mockPrisma.restaurantModuleSetting.upsert.mockResolvedValue({ id: "s1" });
    const grant = {
      restaurantId: "rest-1",
      moduleId: "BOOKINGS" as const,
      origin: "PILOT" as const,
      actor: "admin-1",
    };
    await grantModuleEntitlement(grant);
    await grantModuleEntitlement(grant);
    expect(mockPrisma.moduleEntitlement.upsert).toHaveBeenCalledTimes(2);
    for (const call of mockPrisma.moduleEntitlement.upsert.mock.calls) {
      expect(call[0].where).toEqual({
        restaurantId_moduleId: { restaurantId: "rest-1", moduleId: "BOOKINGS" },
      });
    }
    await updateModuleSetting({ restaurantId: "rest-1", moduleId: "BOOKINGS", enabled: false, actor: "owner-1" });
    await updateModuleSetting({ restaurantId: "rest-1", moduleId: "BOOKINGS", enabled: false, actor: "owner-1" });
    expect(mockPrisma.restaurantModuleSetting.upsert).toHaveBeenCalledTimes(2);
  });

  it("what-if lab is gated on FINANCIAL_CORE (read / write / automation)", async () => {
    const fs = await import("fs");
    const path = await import("path");
    const read = (rel: string) =>
      fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    // Policy: what-if simulates on Core reports — no separate module.
    const collection = read("src/app/api/reports/[id]/what-if/route.ts");
    expect(collection).toMatch(/requireModuleRead\(restaurantId, "FINANCIAL_CORE"\)/);
    expect(collection).toMatch(/requireModuleWrite\(restaurantId, "FINANCIAL_CORE"\)/);
    expect(read("src/app/api/reports/[id]/what-if/simulate/route.ts")).toMatch(
      /assertAutomationAllowed\(restaurantId, "FINANCIAL_CORE"\)/,
    );
    const scenario = read("src/app/api/reports/[id]/what-if/[scenarioId]/route.ts");
    expect(scenario.match(/requireModuleWrite\(restaurantId, "FINANCIAL_CORE"\)/g)).toHaveLength(2);

    // Paused Core: reads and saves stay open, new simulations do not start.
    const paused = decideModuleAccess({
      moduleId: "FINANCIAL_CORE",
      entitlement: { flagEnabled: true },
      setting: { enabled: false },
      flagAvailable: true,
    });
    expect(paused.canReadHistory).toBe(true);
    expect(paused.canWrite).toBe(true);
    expect(paused.canRunAutomation).toBe(false);
  });

  it("E01: identical grant replay writes nothing new (deduped)", async () => {
    const from = new Date("2026-09-01");
    const until = new Date("2026-12-31");
    mockPrisma.moduleEntitlement.findUnique.mockResolvedValue({
      origin: "PILOT",
      validFrom: from,
      validUntil: until,
      trialEndsAt: null,
      notes: null,
      suspendedAt: null,
    });
    mockPrisma.moduleAccessEvent.findFirst.mockResolvedValue({
      actor: "admin-1",
      reason: "Staging run",
      metadata: { origin: "PILOT" },
    });
    const grant = {
      restaurantId: "rest-1",
      moduleId: "BOOKINGS" as const,
      origin: "PILOT" as const,
      actor: "admin-1",
      reason: "Staging run",
      validFrom: from,
      validUntil: until,
    };
    const result = await grantModuleEntitlement(grant);
    expect(result.deduped).toBe(true);
    expect(mockPrisma.moduleEntitlement.upsert).not.toHaveBeenCalled();
    expect(mockPrisma.moduleAccessEvent.create).not.toHaveBeenCalled();
  });

  it("E01: renewal with new dates writes a new grant and event", async () => {
    mockPrisma.moduleEntitlement.findUnique.mockResolvedValue({
      origin: "PILOT",
      validFrom: new Date("2026-09-01"),
      validUntil: new Date("2026-09-30"),
      trialEndsAt: null,
      notes: null,
      suspendedAt: null,
    });
    mockPrisma.moduleAccessEvent.findFirst.mockResolvedValue({
      actor: "admin-1",
      reason: null,
      metadata: { origin: "PILOT" },
    });
    mockPrisma.moduleEntitlement.upsert.mockResolvedValue({ id: "e2" });
    const result = await grantModuleEntitlement({
      restaurantId: "rest-1",
      moduleId: "BOOKINGS",
      origin: "PILOT",
      actor: "admin-1",
      validUntil: new Date("2026-12-31"),
    });
    expect(result.deduped).toBe(false);
    expect(mockPrisma.moduleEntitlement.upsert).toHaveBeenCalledOnce();
    expect(mockPrisma.moduleAccessEvent.create).toHaveBeenCalledOnce();
  });

  it("E01: audit failure fails the grant instead of persisting silently", async () => {
    mockPrisma.moduleEntitlement.findUnique.mockResolvedValue(null);
    mockPrisma.moduleAccessEvent.findFirst.mockResolvedValue(null);
    mockPrisma.moduleEntitlement.upsert.mockResolvedValue({ id: "e3" });
    mockPrisma.moduleAccessEvent.create.mockRejectedValueOnce(new Error("audit down"));
    await expect(
      grantModuleEntitlement({
        restaurantId: "rest-1",
        moduleId: "BOOKINGS",
        origin: "CONTRACT",
        actor: "admin-1",
      }),
    ).rejects.toThrow("audit down");
  });

  it("E02: paused Bookings denies new reservations at the service guard", async () => {
    const { assertReservationCreateAllowed } = await import(
      "@/services/modules/module-access-service"
    );
    mockPrisma.moduleEntitlement.findUnique.mockResolvedValue({
      graceUntil: null,
      suspendedAt: null,
      validFrom: null,
      validUntil: null,
      trialEndsAt: null,
      origin: "CONTRACT",
    });
    mockPrisma.restaurantModuleSetting.findUnique.mockResolvedValue({ enabled: false });
    await expect(assertReservationCreateAllowed("rest-1", "BOOKINGS")).rejects.toMatchObject({
      name: "TenantError",
    });
    mockPrisma.restaurantModuleSetting.findUnique.mockResolvedValue({ enabled: true });
    const decision = await assertReservationCreateAllowed("rest-1", "BOOKINGS");
    expect(decision.canCreateReservation).toBe(true);
  });
});
