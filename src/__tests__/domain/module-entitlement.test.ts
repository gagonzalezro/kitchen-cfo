// src/__tests__/domain/module-entitlement.test.ts
// Pure unit tests for module entitlement resolution (no I/O).

import { describe, it, expect } from "vitest";
import {
  canExportInStatus,
  canWriteInStatus,
  graceUntilFromNow,
  resolveEntitlementStatus,
} from "@/domain/modules/entitlement";

describe("resolveEntitlementStatus", () => {
  it("ACTIVE when flag is on, regardless of grace", () => {
    expect(resolveEntitlementStatus({ flagEnabled: true })).toBe("ACTIVE");
    expect(
      resolveEntitlementStatus({ flagEnabled: true, graceUntil: new Date(Date.now() - 1000) })
    ).toBe("ACTIVE");
  });

  it("GRACE when flag off but grace in future", () => {
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
    expect(resolveEntitlementStatus({ flagEnabled: false, graceUntil: future })).toBe("GRACE");
  });

  it("SUSPENDED when flag off and no grace", () => {
    expect(resolveEntitlementStatus({ flagEnabled: false })).toBe("SUSPENDED");
  });

  it("SUSPENDED when grace already expired", () => {
    const past = new Date(Date.now() - 1000);
    expect(resolveEntitlementStatus({ flagEnabled: false, graceUntil: past })).toBe("SUSPENDED");
  });
});

describe("capabilities", () => {
  it("writes allowed in ACTIVE and GRACE only", () => {
    expect(canWriteInStatus("ACTIVE")).toBe(true);
    expect(canWriteInStatus("GRACE")).toBe(true);
    expect(canWriteInStatus("SUSPENDED")).toBe(false);
  });

  it("export blocked while SUSPENDED", () => {
    expect(canExportInStatus("ACTIVE")).toBe(true);
    expect(canExportInStatus("GRACE")).toBe(true);
    expect(canExportInStatus("SUSPENDED")).toBe(false);
  });
});

describe("graceUntilFromNow", () => {
  it("defaults to 10 days", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const out = graceUntilFromNow(now);
    expect(out.toISOString()).toBe("2026-01-11T00:00:00.000Z");
  });
});
