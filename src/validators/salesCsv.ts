// src/validators/salesCsv.ts
// Kitchen CFO AI-v2 — Sales CSV Validation (Zod)
// Contract: date, pos_item_code, item_name, quantity, revenue

import { z } from "zod";

export const SalesLineSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD")
    .refine((d) => !isNaN(Date.parse(d)), "Invalid date"),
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
  revenue: z.coerce.number().nonnegative("Must be >= 0"),
});

export const SalesCsvSchema = z
  .array(SalesLineSchema)
  .min(1, "CSV must have at least 1 row");

export type SalesLineInput = z.infer<typeof SalesLineSchema>;
