// src/domain/schemas/purchases.ts
// Kitchen CFO AI-v2 — Purchase Batch Validation

import { z } from "zod";
import { isCalendarDate, numericInput } from "@/validators/inputPrimitives";

export const PurchaseLineSchema = z.object({
  ingredientId: z.string().min(1, "ingredientId required"),
  quantityAP: numericInput(z.number().positive()),
  unit: z.enum(["KG", "G", "L", "ML", "EACH"] as const),
  totalCost: numericInput(z.number().min(0)),
  invoiceUnit: z.string().optional(),
  invoiceUnitCost: numericInput(z.number().min(0)).optional(),
});

export const CreatePurchaseBatchSchema = z.object({
  supplierId: z.string().min(1, "supplierId required"),
  invoiceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Format must be YYYY-MM-DD")
    .refine(isCalendarDate, "Invalid date"),
  invoiceRef: z.string().optional(),
  lines: z.array(PurchaseLineSchema).min(1, "At least 1 purchase line required"),
});

export type CreatePurchaseBatchInput = z.infer<typeof CreatePurchaseBatchSchema>;
export type PurchaseLineInput = z.infer<typeof PurchaseLineSchema>;
