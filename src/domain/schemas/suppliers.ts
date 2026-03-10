// src/domain/schemas/suppliers.ts
// Kitchen CFO AI-v2 — Supplier Validation

import { z } from "zod";

export const CreateSupplierSchema = z.object({
  name: z.string().min(1, "Name required").max(100),
  email: z.string().email("Invalid email").max(200).optional().nullable(),
  leadTimeDays: z.coerce.number().int().min(0).max(90).default(2),
});

export const UpdateSupplierSchema = CreateSupplierSchema.partial();

export type CreateSupplierInput = z.infer<typeof CreateSupplierSchema>;
export type UpdateSupplierInput = z.infer<typeof UpdateSupplierSchema>;
