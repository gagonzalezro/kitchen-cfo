/// <reference types="vitest/globals" />

import { Decimal } from "decimal.js";
import type { PrepHistoryEntry } from "@/domain/prep/suggestPrepQuantity";
import { suggestPrepQuantity } from "@/domain/prep/suggestPrepQuantity";

const MONDAY = 1;
const TUESDAY = 2;

function utcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

function mondaysBack(weeksAgo: number): Date {
  const d = utcDate(2026, 6, 8);
  d.setUTCDate(d.getUTCDate() - weeksAgo * 7);
  return d;
}

function entry(
  date: Date,
  preparedQty: number,
  feedback: PrepHistoryEntry["feedback"],
  feedbackQty?: number
): PrepHistoryEntry {
  return { date, preparedQty, feedback, feedbackQty: feedbackQty ?? null };
}

function suggest(history: PrepHistoryEntry[], baseQty = 5, targetDayOfWeek = MONDAY): Decimal {
  return suggestPrepQuantity({ baseQty, targetDayOfWeek, history });
}

describe("suggestPrepQuantity", () => {
  it("returns baseQty when there is no history", () => {
    expect(suggest([], 4).toNumber()).toBe(4);
  });

  it("returns the prepared quantity for JUST_RIGHT feedback", () => {
    const result = suggest([
      entry(mondaysBack(1), 6, "JUST_RIGHT"),
      entry(mondaysBack(2), 6, "JUST_RIGHT"),
    ]);

    expect(result.toNumber()).toBe(6);
  });

  it("reduces prepared quantity for LEFTOVER feedback with quantity", () => {
    const result = suggest([
      entry(mondaysBack(1), 10, "LEFTOVER", 2),
      entry(mondaysBack(2), 10, "LEFTOVER", 2),
    ]);

    expect(result.toNumber()).toBe(8);
  });

  it("applies 0.9 for LEFTOVER feedback without quantity", () => {
    const result = suggest([
      entry(mondaysBack(1), 10, "LEFTOVER"),
      entry(mondaysBack(2), 10, "LEFTOVER"),
    ]);

    expect(result.toNumber()).toBe(9);
  });

  it("increases prepared quantity for RAN_OUT feedback with quantity", () => {
    const result = suggest([
      entry(mondaysBack(1), 8, "RAN_OUT", 2),
      entry(mondaysBack(2), 8, "RAN_OUT", 2),
    ]);

    expect(result.toNumber()).toBe(10);
  });

  it("applies 1.1 for RAN_OUT feedback without quantity", () => {
    const result = suggest([
      entry(mondaysBack(1), 10, "RAN_OUT"),
      entry(mondaysBack(2), 10, "RAN_OUT"),
    ]);

    expect(result.toNumber()).toBe(11);
  });

  it("weights newer feedback more strongly than older feedback", () => {
    const result = suggest([
      entry(mondaysBack(1), 12, "JUST_RIGHT"),
      entry(mondaysBack(2), 6, "JUST_RIGHT"),
    ]);

    expect(result.toNumber()).toBe(10);
  });

  it("prefers same weekday history when at least 2 entries exist", () => {
    const result = suggest([
      entry(mondaysBack(1), 10, "JUST_RIGHT"),
      entry(mondaysBack(2), 10, "JUST_RIGHT"),
      entry(utcDate(2026, 6, 2), 100, "JUST_RIGHT"),
      entry(utcDate(2026, 5, 26), 100, "JUST_RIGHT"),
    ]);

    expect(result.toNumber()).toBe(10);
  });

  it("falls back to all days when fewer than 2 same-weekday entries exist", () => {
    const result = suggest([
      entry(mondaysBack(1), 20, "JUST_RIGHT"),
      entry(utcDate(2026, 6, 2), 8, "JUST_RIGHT"),
      entry(utcDate(2026, 5, 26), 8, "JUST_RIGHT"),
    ]);

    expect(result.toNumber()).toBeCloseTo(11.429, 3);
  });

  it("clamps negative ideal quantity to zero", () => {
    const result = suggest([
      entry(mondaysBack(1), 2, "LEFTOVER", 5),
      entry(mondaysBack(2), 2, "LEFTOVER", 5),
    ]);

    expect(result.toNumber()).toBe(0);
  });

  it("rounds to max 3 decimals", () => {
    const result = suggest([
      entry(mondaysBack(1), 10, "JUST_RIGHT"),
      entry(mondaysBack(2), 9, "JUST_RIGHT"),
      entry(mondaysBack(3), 9, "JUST_RIGHT"),
    ]);

    expect(result.toDecimalPlaces(3).equals(result)).toBe(true);
    expect(result.toNumber()).toBe(9.571);
  });

  it("uses the requested target weekday when evaluating same-day history", () => {
    const result = suggest(
      [
        entry(utcDate(2026, 6, 9), 7, "JUST_RIGHT"),
        entry(utcDate(2026, 6, 2), 7, "JUST_RIGHT"),
        entry(mondaysBack(1), 30, "JUST_RIGHT"),
      ],
      5,
      TUESDAY
    );

    expect(result.toNumber()).toBe(7);
  });
});
