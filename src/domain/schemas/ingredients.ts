// src/domain/schemas/ingredients.ts
// Kitchen CFO AI-v2 — Ingredient Validation

import { z } from "zod";

export const CreateIngredientSchema = z.object({
  name: z.string().min(1, "Name required").max(100),
  baseUnit: z.enum(["KG", "G", "L", "ML", "EACH"] as const),
  defaultYieldPct: z.coerce.number().min(1).max(100).default(100),
  currentPriceAP: z.coerce.number().min(0).default(0),
  conversions: z.record(z.string(), z.number().positive()).optional().nullable(),
  isActive: z.boolean().default(true),
});

export const UpdateIngredientSchema = CreateIngredientSchema.partial();

export type CreateIngredientInput = z.infer<typeof CreateIngredientSchema>;
export type UpdateIngredientInput = z.infer<typeof UpdateIngredientSchema>;
