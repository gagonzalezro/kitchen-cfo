// src/validators/salesCsv.ts
// Kitchen CFO AI-v2 — Sales CSV Validation (Zod)
// Contract: date, pos_item_code, item_name, quantity, revenue

import { z } from "zod";
import { isCalendarDate, salesAmount } from "./inputPrimitives";

export const SalesLineSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD")
    .refine(isCalendarDate, "Invalid date"),
  pos_item_code: z
    .string()
    .min(1, "Required")
    .refine((v) => !/^[=+\-@]/.test(v), "CSV injection detected"),
  item_name: z
    .string()
    .optional()
    .default("")
    .refine((v) => !/^[=+\-@]/.test(v), "CSV injection detected"),
  quantity: z.coerce.number().int("Must be integer").positive("Must be > 0"),
  revenue: salesAmount,
});

export const SalesCsvSchema = z
  .array(SalesLineSchema)
  .min(1, "CSV must have at least 1 row");

export type SalesLineInput = z.infer<typeof SalesLineSchema>;
