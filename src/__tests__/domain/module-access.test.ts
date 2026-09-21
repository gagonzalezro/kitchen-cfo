import { describe, it, expect } from "vitest";
import { decideModuleAccess } from "@/domain/modules/module-access";

describe("module access — entitlement vs activation vs flags", () => {
  it("a technical flag never grants a contract", () => {
    const decision = decideModuleAccess({
      moduleId: "BOOKINGS",
      entitlement: null,
      setting: null,
      flagAvailable: true,
    });
    expect(decision.canWrite).toBe(false);
    expect(decision.canRunAutomation).toBe(false);
    expect(decision.reasons.join(" ")).toMatch(/No entitlement/i);
  });

  it("contract and pause are independent: entitled + paused blocks automation only", () => {
    const decision = decideModuleAccess({
      moduleId: "BOOKINGS",
      entitlement: { flagEnabled: true },
      setting: { enabled: false },
      flagAvailable: true,
    });
    expect(decision.canReadHistory).toBe(true);
    expect(decision.canRunAutomation).toBe(false);
    expect(decision.reasons.join(" ")).toMatch(/paused/i);
  });

  it("suspension preserves history while blocking writes, automation and export", () => {
    const decision = decideModuleAccess({
      moduleId: "BOOKINGS",
      entitlement: { flagEnabled: false, suspendedAt: new Date() },
      setting: { enabled: true },
      flagAvailable: true,
    });
    expect(decision).toMatchObject({
      canReadHistory: true,
      canWrite: false,
      canRunAutomation: false,
      canExport: false,
    });
  });

  it("expired entitlement blocks writes but keeps history", () => {
    const decision = decideModuleAccess({
      moduleId: "FINANCIAL_CORE",
      entitlement: { flagEnabled: true, validUntil: new Date("2020-01-01") },
      setting: null,
      flagAvailable: true,
      now: new Date("2026-09-21"),
    });
    expect(decision.canWrite).toBe(false);
    expect(decision.canReadHistory).toBe(true);
    expect(decision.reasons.join(" ")).toMatch(/expired/i);
  });

  it("grace keeps writes with an explicit reason", () => {
    const decision = decideModuleAccess({
      moduleId: "BOOKINGS",
      entitlement: { flagEnabled: false, graceUntil: new Date(Date.now() + 86400000) },
      setting: null,
      flagAvailable: true,
    });
    expect(decision.canWrite).toBe(true);
    expect(decision.reasons.join(" ")).toMatch(/grace/i);
  });

  it("rollout flag off blocks everything except history", () => {
    const decision = decideModuleAccess({
      moduleId: "PREP",
      entitlement: { flagEnabled: true },
      setting: null,
      flagAvailable: false,
    });
    expect(decision).toMatchObject({
      canReadHistory: true,
      canWrite: false,
      canRunAutomation: false,
      canExport: false,
    });
  });

  it("E02: paused denies new reservations while keeping entry writes", () => {
    const paused = decideModuleAccess({
      moduleId: "BOOKINGS",
      entitlement: { flagEnabled: true },
      setting: { enabled: false },
      flagAvailable: true,
    });
    expect(paused.canWrite).toBe(true);
    expect(paused.canCreateReservation).toBe(false);
    const active = decideModuleAccess({
      moduleId: "BOOKINGS",
      entitlement: { flagEnabled: true },
      setting: { enabled: true },
      flagAvailable: true,
    });
    expect(active.canCreateReservation).toBe(true);
  });

  it("E05/D12: validUntil is inclusive through the Sydney calendar day", () => {
    // 2026-09-21 in Sydney is still 2026-09-21 00:00 UTC-adjacent; the whole
    // local day must stay entitled, including late evening Sydney time.
    const entitled = decideModuleAccess({
      moduleId: "FINANCIAL_CORE",
      entitlement: { flagEnabled: true, validUntil: new Date("2026-09-21") },
      setting: null,
      flagAvailable: true,
      now: new Date("2026-09-21T13:00:00Z"), // 23:00 Sydney (AEST)
    });
    expect(entitled.canWrite).toBe(true);
    const expired = decideModuleAccess({
      moduleId: "FINANCIAL_CORE",
      entitlement: { flagEnabled: true, validUntil: new Date("2026-09-21") },
      setting: null,
      flagAvailable: true,
      now: new Date("2026-09-22T01:00:00Z"), // 11:00 Sydney next day
    });
    expect(expired.canWrite).toBe(false);
    expect(expired.reasons.join(" ")).toMatch(/expired/i);
  });
});
