// src/validators/salesJson.ts
// Kitchen CFO AI-v2 — POS JSON Sales Validator (Zod)
// Validates the real POS JSON format from sales-detail-day.json
//
// Real POS format confirmed:
//   Wrapper: { Transactions: [...] }
//   Price field: TotalPriceWithVAT (VAT-inclusive)
//   RecordDate: ISO datetime "2026-03-05T10:36:29"
//   Status: "" for valid, non-empty for voided (filter out)

import { z } from "zod";

export const PosTransactionSchema = z
  .object({
    ID: z.number(),
    RecordDate: z
      .string()
      .refine(
        (d) => !isNaN(Date.parse(d)),
        "RecordDate must be a valid datetime string"
      ),
    DishNameString: z
      .string()
      .refine(
        (v) => !/^[=+\-@]/.test(v),
        "Injection detected in DishNameString"
      ),
    DishPOSCode: z.string().min(1, "DishPOSCode required"),
    Quantity: z.number(), // negatives (returns/voids) and 0-qty (comps) filtered downstream by revenue > 0
    TotalPriceWithVAT: z.number(), // negatives allowed (discounts/promos filtered in route)
    Status: z.string().default(""),
  })
  .strip();

export const PosJsonSchema = z
  .object({
    Transactions: z
      .array(PosTransactionSchema)
      .min(1, "Transactions array must have at least 1 item"),
  })
  .strip();

export type PosTransaction = z.infer<typeof PosTransactionSchema>;
export type PosJsonInput = z.infer<typeof PosJsonSchema>;

/**
 * Filters voided/cancelled transactions.
 * Valid = Status is empty string "".
 * Voided = Status is non-empty (e.g. "Voided", "Cancelled").
 */
export function filterValidTransactions(
  transactions: PosTransaction[]
): PosTransaction[] {
  return transactions.filter((t) => t.Status === "");
}

/**
 * Converts a RecordDate ISO datetime to YYYY-MM-DD.
 * Input: "2026-03-05T10:36:29" → Output: "2026-03-05"
 */
export function parseRecordDate(recordDate: string): string {
  return recordDate.split("T")[0];
}
