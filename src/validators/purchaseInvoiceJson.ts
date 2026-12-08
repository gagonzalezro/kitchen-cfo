// src/validators/purchaseInvoiceJson.ts
// Zod schema for MarketMan-style procurement invoice JSON
// Format: { Doc: { VendorName, Number, Date: "DD/MM/YYYY" }, Items: [...] }

import { z } from "zod";

const InvoiceItemSchema = z
  .object({
    Name: z.string(),
    Quantity: z.number().finite().nonnegative(),
    ReceiveQuantity: z.number().finite().nonnegative(),
    Price: z.number().finite().nonnegative(),
    Total: z.number().finite().nonnegative(),
    ItemMeasureTypeName: z.string(), // "Kg", "L", "gr", "ml"
    ConversionRatioByReceiveType: z
      .record(z.string(), z.number().finite().positive())
      .optional()
      .nullable(),
    ReceiveTypeSelectedID: z.number().finite().optional().nullable(),
  })
  .strip();

const InvoiceDocSchema = z
  .object({
    VendorName: z.string(),
    Number: z.string().optional().nullable(),
    Date: z.string(), // "DD/MM/YYYY"
  })
  .strip();

export const PurchaseInvoiceJsonSchema = z
  .object({
    Doc: InvoiceDocSchema,
    Items: z.array(InvoiceItemSchema),
  })
  .strip();

export type PurchaseInvoiceJson = z.infer<typeof PurchaseInvoiceJsonSchema>;
export type InvoiceItem = z.infer<typeof InvoiceItemSchema>;

/** Maps ItemMeasureTypeName to our Unit enum values */
export function mapMeasureUnit(name: string): "KG" | "G" | "L" | "ML" | "EACH" {
  const lower = name.toLowerCase().trim();
  if (lower === "kg" || lower === "kgs" || lower === "kilogram") return "KG";
  if (lower === "l" || lower === "lt" || lower === "ltr" || lower === "litre" || lower === "liter") return "L";
  if (lower === "gr" || lower === "g" || lower === "gram" || lower === "grams") return "G";
  if (lower === "ml" || lower === "millilitre" || lower === "milliliter") return "ML";
  return "EACH";
}

/** Parses "DD/MM/YYYY" → "YYYY-MM-DD" */
export function parseInvoiceDate(dateStr: string): string {
  const parts = dateStr.split("/");
  if (parts.length === 3) {
    const [day, month, year] = parts;
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return dateStr;
}
