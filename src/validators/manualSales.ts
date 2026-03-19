// src/validators/manualSales.ts
// Kitchen CFO AI-v2 — Manual Daily Sales Entry Validation
// Validates a week of daily revenue totals for restaurants without POS.

import { z } from "zod";

/** A single day's revenue entry. */
const DailyEntrySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD"),
  revenue: z.coerce.number().min(0, "Revenue must be ≥ 0"),
});

/**
 * Manual sales submission: weekStart (must be Monday) + 7 consecutive daily entries.
 * The sentinel PosItem DAILY_TOTAL is created/reused automatically.
 */
export const ManualSalesSchema = z
  .object({
    weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "weekStart must be YYYY-MM-DD"),
    entries: z.array(DailyEntrySchema).length(7, "Must provide exactly 7 daily entries"),
  })
  .refine(
    (data) => {
      const d = new Date(data.weekStart + "T00:00:00Z");
      return !isNaN(d.getTime()) && d.getUTCDay() === 1; // Monday
    },
    { message: "weekStart must be a Monday", path: ["weekStart"] }
  )
  .refine(
    (data) => {
      const start = new Date(data.weekStart + "T00:00:00Z");
      if (isNaN(start.getTime())) return false;
      return data.entries.every((entry, i) => {
        const expected = new Date(start);
        expected.setUTCDate(expected.getUTCDate() + i);
        return entry.date === expected.toISOString().slice(0, 10);
      });
    },
    { message: "Entries must be 7 consecutive days starting from weekStart", path: ["entries"] }
  );

export type ManualSalesInput = z.infer<typeof ManualSalesSchema>;
