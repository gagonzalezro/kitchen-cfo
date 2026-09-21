// src/domain/modules/module-access.ts
// Kitchen CFO — Module access decision (pure, no I/O).
// Three independent inputs, never conflated:
//   entitlement — commercial right (ModuleEntitlement row or equivalent)
//   setting     — operational preference (RestaurantModuleSetting row)
//   flagAvailable — technical availability / rollout (FeatureFlag)
// A technical flag NEVER grants a contract.

import type { ModuleId } from "@/domain/modules/module-catalog";
import { resolveEntitlementStatus } from "@/domain/modules/entitlement";
import { dayInTimeZone } from "@/domain/time/restaurant-week";

export interface AccessEntitlementView {
  flagEnabled: boolean;
  graceUntil?: Date | null;
  suspendedAt?: Date | null;
  validFrom?: Date | null;
  validUntil?: Date | null;
  trialEndsAt?: Date | null;
  origin?: string | null;
}

export interface AccessSettingView {
  /** Operational preference. Absent = active (default). */
  enabled?: boolean | null;
}

export interface ModuleAccessInput {
  moduleId: ModuleId;
  entitlement: AccessEntitlementView | null;
  setting: AccessSettingView | null;
  /** Technical availability (rollout / kill-switch). */
  flagAvailable: boolean;
  now?: Date;
  /**
   * Calendar used for the inclusive validUntil day (D12).
   * Defaults to Australia/Sydney (business day); callers with a
   * restaurant timezone may pass it explicitly.
   */
  timeZone?: string;
}

export interface ModuleAccessDecision {
  moduleId: ModuleId;
  canReadHistory: boolean;
  canWrite: boolean;
  canRunAutomation: boolean;
  canExport: boolean;
  /**
   * Operation-level right to START new restricted operations
   * (e.g. new reservations). Requires a vigente commercial right AND an
   * operationally active module. False while paused even though canWrite
   * stays true for shared entry (E02).
   */
  canCreateReservation: boolean;
  reasons: string[];
}

/**
 * validUntil is an inclusive calendar day (D12): expiry happens when the
 * venue-local day AFTER validUntil starts, not at 00:00 UTC of the date.
 */
export function isPastValidUntil(validUntil: Date, now: Date, timeZone: string): boolean {
  return dayInTimeZone(now, timeZone) > dayInTimeZone(validUntil, timeZone);
}

/**
 * Central decision. Contract (entitlement) and pause (setting) are
 * independent and auditable; reasons explain every denial.
 */
export function decideModuleAccess(input: ModuleAccessInput): ModuleAccessDecision {
  const now = input.now ?? new Date();
  const timeZone = input.timeZone ?? "Australia/Sydney";
  const reasons: string[] = [];

  // 1. Technical availability gates everything except history reads.
  if (!input.flagAvailable) {
    reasons.push("Module not technically available (rollout flag off).");
    return {
      moduleId: input.moduleId,
      canReadHistory: true,
      canWrite: false,
      canRunAutomation: false,
      canExport: false,
      canCreateReservation: false,
      reasons,
    };
  }

  // 2. Commercial right.
  if (!input.entitlement) {
    reasons.push("No entitlement granted for this module.");
    return {
      moduleId: input.moduleId,
      canReadHistory: true,
      canWrite: false,
      canRunAutomation: false,
      canExport: false,
      canCreateReservation: false,
      reasons,
    };
  }

  const e = input.entitlement;
  if (e.validFrom && now < e.validFrom) {
    reasons.push("Entitlement not yet in force.");
    return {
      moduleId: input.moduleId,
      canReadHistory: true,
      canWrite: false,
      canRunAutomation: false,
      canExport: false,
      canCreateReservation: false,
      reasons,
    };
  }
  // D12: validUntil is an inclusive venue-local day, not 00:00 UTC.
  if (e.validUntil && isPastValidUntil(e.validUntil, now, timeZone)) {
    reasons.push("Entitlement expired.");
    return {
      moduleId: input.moduleId,
      canReadHistory: true,
      canWrite: false,
      canRunAutomation: false,
      canExport: false,
      canCreateReservation: false,
      reasons,
    };
  }
  if (e.suspendedAt) {
    reasons.push("Entitlement suspended — data preserved, writes blocked.");
    return {
      moduleId: input.moduleId,
      canReadHistory: true,
      canWrite: false,
      canRunAutomation: false,
      canExport: false,
      canCreateReservation: false,
      reasons,
    };
  }

  const status = resolveEntitlementStatus({ flagEnabled: e.flagEnabled, graceUntil: e.graceUntil, now });
  if (status === "SUSPENDED") {
    reasons.push("No active contract (grace expired) — renew to restore writes and export.");
    return {
      moduleId: input.moduleId,
      canReadHistory: true,
      canWrite: false,
      canRunAutomation: false,
      canExport: false,
      canCreateReservation: false,
      reasons,
    };
  }
  if (status === "GRACE") {
    reasons.push("In grace period — writes allowed, renew soon.");
  }

  // 3. Operational preference (pause). Independent of the contract.
  const paused = input.setting?.enabled === false;
  if (paused) {
    reasons.push("Module paused by the venue — new automations blocked by policy.");
    return {
      moduleId: input.moduleId,
      canReadHistory: true,
      // Paused: reads + import/entry stay open; new automation and policy-defined
      // writes are blocked. canWrite stays true for data entry; automation false.
      // E02: starting NEW restricted operations (reservations) is denied here.
      canWrite: true,
      canRunAutomation: false,
      canExport: true,
      canCreateReservation: false,
      reasons,
    };
  }

  return {
    moduleId: input.moduleId,
    canReadHistory: true,
    canWrite: true,
    canRunAutomation: true,
    canExport: true,
    canCreateReservation: true,
    reasons,
  };
}
