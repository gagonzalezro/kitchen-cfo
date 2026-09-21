import { describe, it, expect, vi, beforeEach } from "vitest";

const mockPrisma = vi.hoisted(() => ({
  moduleEntitlement: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn() },
  restaurantModuleSetting: { findUnique: vi.fn(), upsert: vi.fn() },
  moduleAccessEvent: { create: vi.fn(async () => ({ id: "evt-1" })) },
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
          if (/purchases|sales/.test(full) && /module-access-service|module-guard/.test(src)) {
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
});
