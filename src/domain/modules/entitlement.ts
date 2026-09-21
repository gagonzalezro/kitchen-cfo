// src/domain/modules/entitlement.ts
// Kitchen CFO — Entitlement resolution (pure, no I/O).
// ACTIVE → GRACE (10d writes + banner) → SUSPENDED (read-only + paywall, no export).
// Ledger data is never deleted. See ADR-0003.

export type EntitlementStatus = "ACTIVE" | "GRACE" | "SUSPENDED";

export interface EntitlementInput {
  /** Resolved module flag (from resolveFlags / isFlagEnabled). */
  flagEnabled: boolean;
  /** ModuleEntitlement.graceUntil from DB, if any. */
  graceUntil?: Date | null;
  now?: Date;
}

export function resolveEntitlementStatus(input: EntitlementInput): EntitlementStatus {
  const now = input.now ?? new Date();
  if (input.flagEnabled) return "ACTIVE";
  if (input.graceUntil && input.graceUntil.getTime() > now.getTime()) return "GRACE";
  return "SUSPENDED";
}

export function canWriteInStatus(status: EntitlementStatus): boolean {
  return status === "ACTIVE" || status === "GRACE";
}

/** Reads (ledger history, guests, slots) are always allowed, even when suspended. */
export function canReadInStatus(): boolean {
  return true;
}

/** Export is blocked while suspended; allowed in ACTIVE and GRACE. */
export function canExportInStatus(status: EntitlementStatus): boolean {
  return status === "ACTIVE" || status === "GRACE";
}

export const GRACE_PERIOD_DAYS = 10;

export function graceUntilFromNow(now: Date = new Date()): Date {
  const out = new Date(now);
  out.setUTCDate(out.getUTCDate() + GRACE_PERIOD_DAYS);
  return out;
}
