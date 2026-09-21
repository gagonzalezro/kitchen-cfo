// src/__tests__/domain/booking-rules.test.ts
// Pure unit tests for booking rules + reservation lifecycle (no I/O).

import { describe, it, expect } from "vitest";
import {
  DEFAULT_BOOKING_RULES,
  canCancelAt,
  isWithinAdvanceWindow,
  needsReview,
  shouldAutoConfirm,
} from "@/domain/bookings/booking-rules";
import { allowedTransitions, canTransition } from "@/domain/bookings/reservation-transitions";

describe("DEFAULT_BOOKING_RULES", () => {
  it("matches the signed defaults", () => {
    expect(DEFAULT_BOOKING_RULES).toMatchObject({
      slotIntervalMin: 30,
      slotCapacity: 20,
      turnTimeMin: 90,
      maxPartySize: 8,
      minPartySize: 1,
      minAdvanceHours: 2,
      maxAdvanceDays: 30,
      cancelCutoffHours: 4,
      autoConfirmUpTo: 8,
    });
  });
});

describe("shouldAutoConfirm / needsReview", () => {
  it("auto-confirms within threshold", () => {
    expect(shouldAutoConfirm(2, DEFAULT_BOOKING_RULES)).toBe(true);
    expect(shouldAutoConfirm(8, DEFAULT_BOOKING_RULES)).toBe(true);
  });

  it("sends large parties to review", () => {
    expect(needsReview(9, DEFAULT_BOOKING_RULES)).toBe(true);
    expect(shouldAutoConfirm(9, DEFAULT_BOOKING_RULES)).toBe(false);
  });
});

describe("advance window + cancel cutoff", () => {
  it("rejects too-soon bookings", () => {
    const now = new Date("2026-01-01T10:00:00.000Z");
    const soon = new Date("2026-01-01T11:00:00.000Z"); // +1h < 2h min
    expect(isWithinAdvanceWindow(soon, now, DEFAULT_BOOKING_RULES)).toBe(false);
  });

  it("accepts bookings inside the window", () => {
    const now = new Date("2026-01-01T10:00:00.000Z");
    const ok = new Date("2026-01-01T15:00:00.000Z"); // +5h
    expect(isWithinAdvanceWindow(ok, now, DEFAULT_BOOKING_RULES)).toBe(true);
  });

  it("blocks cancel inside cutoff", () => {
    const now = new Date("2026-01-01T10:00:00.000Z");
    const close = new Date("2026-01-01T12:00:00.000Z"); // +2h < 4h cutoff
    expect(canCancelAt(close, now, DEFAULT_BOOKING_RULES)).toBe(false);
  });
});

describe("reservation transitions", () => {
  it("allows PENDING → CONFIRMED → COMPLETED", () => {
    expect(canTransition("PENDING", "CONFIRMED")).toBe(true);
    expect(canTransition("CONFIRMED", "COMPLETED")).toBe(true);
  });

  it("allows CONFIRMED → CANCELLED / NO_SHOW", () => {
    expect(canTransition("CONFIRMED", "CANCELLED")).toBe(true);
    expect(canTransition("CONFIRMED", "NO_SHOW")).toBe(true);
  });

  it("blocks terminal states from moving", () => {
    expect(canTransition("CANCELLED", "CONFIRMED")).toBe(false);
    expect(canTransition("COMPLETED", "CANCELLED")).toBe(false);
    expect(canTransition("NO_SHOW", "COMPLETED")).toBe(false);
  });

  it("blocks skipping PENDING → COMPLETED", () => {
    expect(canTransition("PENDING", "COMPLETED")).toBe(false);
  });

  it("exposes allowed transitions", () => {
    expect(allowedTransitions("PENDING")).toEqual(["CONFIRMED", "CANCELLED"]);
  });
});
