// src/domain/bookings/reservation-transitions.ts
// Kitchen CFO — Reservation lifecycle (pure, no I/O).
// PENDING → CONFIRMED → COMPLETED | CANCELLED | NO_SHOW. See CONTEXT.md.

export type ReservationStatusValue =
  | "PENDING"
  | "CONFIRMED"
  | "CANCELLED"
  | "NO_SHOW"
  | "COMPLETED";

const ALLOWED: Record<ReservationStatusValue, readonly ReservationStatusValue[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["COMPLETED", "CANCELLED", "NO_SHOW"],
  CANCELLED: [],
  NO_SHOW: [],
  COMPLETED: [],
};

export function canTransition(
  from: ReservationStatusValue,
  to: ReservationStatusValue
): boolean {
  return ALLOWED[from]?.includes(to) ?? false;
}

export function allowedTransitions(from: ReservationStatusValue): ReservationStatusValue[] {
  return [...(ALLOWED[from] ?? [])];
}
