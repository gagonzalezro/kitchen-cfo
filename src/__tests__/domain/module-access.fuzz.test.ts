import { describe, expect, it } from "vitest";
import { decideModuleAccess } from "@/domain/modules/module-access";

describe("module access combinations", () => {
  it("never grants restricted access when the technical flag is off or entitlement is absent/suspended", () => {
    const now = new Date("2026-09-16T12:00:00Z");
    const entitlements = [null, { flagEnabled: false }, { flagEnabled: true, suspendedAt: now }, { flagEnabled: true }];
    for (const entitlement of entitlements) for (const flagAvailable of [false, true]) for (const enabled of [true, false]) {
      const access = decideModuleAccess({ moduleId: "BOOKINGS", entitlement, flagAvailable, setting: { enabled }, now });
      if (!flagAvailable || !entitlement || !entitlement.flagEnabled || entitlement.suspendedAt) {
        expect(access.canWrite).toBe(false);
        expect(access.canRunAutomation).toBe(false);
        expect(access.canCreateReservation).toBe(false);
        expect(access.canExport).toBe(false);
      }
      if (!enabled) expect(access.canCreateReservation).toBe(false);
      expect(access.canReadHistory).toBe(true);
    }
  });
});
