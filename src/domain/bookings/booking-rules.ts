// src/domain/bookings/booking-rules.ts
// Kitchen CFO — Published booking rules (pure, no I/O).
// The reservation agent may act autonomously only within these rules. See CONTEXT.md.

export interface BookingRules {
  slotIntervalMin: number;
  slotCapacity: number;
  turnTimeMin: number;
  maxPartySize: number;
  minPartySize: number;
  minAdvanceHours: number;
  maxAdvanceDays: number;
  cancelCutoffHours: number;
  autoConfirmUpTo: number;
}

export const DEFAULT_BOOKING_RULES: BookingRules = {
  slotIntervalMin: 30,
  slotCapacity: 20,
  turnTimeMin: 90,
  maxPartySize: 8,
  minPartySize: 1,
  minAdvanceHours: 2,
  maxAdvanceDays: 30,
  cancelCutoffHours: 4,
  autoConfirmUpTo: 8,
};

/** Auto-CONFIRMED when capacity exists and party is within the autonomous threshold. */
export function shouldAutoConfirm(partySize: number, rules: BookingRules): boolean {
  return partySize >= rules.minPartySize && partySize <= rules.autoConfirmUpTo;
}

/** Party above autoConfirmUpTo needs staff review → PENDING. */
export function needsReview(partySize: number, rules: BookingRules): boolean {
  return partySize > rules.autoConfirmUpTo || partySize < rules.minPartySize;
}

export function isWithinAdvanceWindow(
  scheduledAt: Date,
  now: Date,
  rules: BookingRules
): boolean {
  const diffMs = scheduledAt.getTime() - now.getTime();
  const minMs = rules.minAdvanceHours * 60 * 60 * 1000;
  const maxMs = rules.maxAdvanceDays * 24 * 60 * 60 * 1000;
  return diffMs >= minMs && diffMs <= maxMs;
}

export function canCancelAt(
  scheduledAt: Date,
  now: Date,
  rules: BookingRules
): boolean {
  const diffMs = scheduledAt.getTime() - now.getTime();
  return diffMs >= rules.cancelCutoffHours * 60 * 60 * 1000;
}
