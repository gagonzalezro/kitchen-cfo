import { describe, it, expect } from "vitest";
import { ManualSalesSchema } from "@/validators/manualSales";

/** Helper: build a valid 7-entry array from a Monday date string. */
function validEntries(weekStart: string, revenues: number[] = []) {
  const start = new Date(weekStart + "T00:00:00Z");
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + i);
    return { date: d.toISOString().slice(0, 10), revenue: revenues[i] ?? 0 };
  });
}

describe("ManualSalesSchema", () => {
  const MONDAY = "2026-03-16"; // a Monday

  it("accepts valid 7-day entry with all zeros", () => {
    const result = ManualSalesSchema.safeParse({
      weekStart: MONDAY,
      entries: validEntries(MONDAY),
    });
    expect(result.success).toBe(true);
  });

  it("accepts valid 7-day entry with mixed revenues", () => {
    const result = ManualSalesSchema.safeParse({
      weekStart: MONDAY,
      entries: validEntries(MONDAY, [3200, 2800, 3100, 3400, 4500, 5200, 4000]),
    });
    expect(result.success).toBe(true);
  });

  it("rejects weekStart that is not a Monday", () => {
    const tuesday = "2026-03-17";
    const result = ManualSalesSchema.safeParse({
      weekStart: tuesday,
      entries: validEntries(tuesday),
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toContain("Monday");
    }
  });

  it("rejects negative revenue", () => {
    const entries = validEntries(MONDAY, [100, -50, 0, 0, 0, 0, 0]);
    const result = ManualSalesSchema.safeParse({
      weekStart: MONDAY,
      entries,
    });
    expect(result.success).toBe(false);
  });

  it("rejects fewer than 7 entries", () => {
    const result = ManualSalesSchema.safeParse({
      weekStart: MONDAY,
      entries: validEntries(MONDAY).slice(0, 5),
    });
    expect(result.success).toBe(false);
  });

  it("rejects more than 7 entries", () => {
    const entries = [...validEntries(MONDAY), { date: "2026-03-23", revenue: 0 }];
    const result = ManualSalesSchema.safeParse({
      weekStart: MONDAY,
      entries,
    });
    expect(result.success).toBe(false);
  });

  it("rejects non-consecutive dates", () => {
    const entries = validEntries(MONDAY);
    entries[3].date = "2026-03-25"; // skip a day
    const result = ManualSalesSchema.safeParse({
      weekStart: MONDAY,
      entries,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toContain("consecutive");
    }
  });

  it("rejects invalid date format", () => {
    const result = ManualSalesSchema.safeParse({
      weekStart: "16/03/2026",
      entries: validEntries(MONDAY),
    });
    expect(result.success).toBe(false);
  });

  it("coerces string revenue to number", () => {
    const entries = validEntries(MONDAY);
    (entries[0] as unknown as { revenue: string }).revenue = "1500.50";
    const result = ManualSalesSchema.safeParse({
      weekStart: MONDAY,
      entries,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.entries[0].revenue).toBe(1500.5);
    }
  });
});
