// src/domain/schemas/ingredients.ts
// Kitchen CFO AI-v2 — Ingredient Validation

import { z } from "zod";
import { numericInput } from "@/validators/inputPrimitives";

export const PackInputSchema = z.object({
  packName: z.string().min(1, "Pack name required").max(200),
  factor: numericInput(z.number().positive("Factor must be positive")),
  supplierId: z.string().optional().nullable(),
  price: numericInput(z.number().min(0)).optional().nullable(),
  yieldPct: numericInput(z.number().min(1).max(100)).optional().nullable(),
});

export const ConversionInputSchema = z.object({
  label: z.string().min(1, "Conversion label required").max(100),
  factor: numericInput(z.number().positive("Conversion factor must be positive")),
});

export const CreateIngredientSchema = z.object({
  name: z.string().min(1, "Name required").max(100),
  baseUnit: z.enum(["KG", "G", "L", "ML", "EACH"] as const),
  defaultYieldPct: numericInput(z.number().min(1).max(100)).default(100),
  currentPriceAP: numericInput(z.number().min(0)).default(0),
  packs: z.array(PackInputSchema).optional(),
  conversions: z.array(ConversionInputSchema).optional(),
  isActive: z.boolean().default(true),
});

export const UpdateIngredientSchema = CreateIngredientSchema.partial();

export type CreateIngredientInput = z.infer<typeof CreateIngredientSchema>;
export type UpdateIngredientInput = z.infer<typeof UpdateIngredientSchema>;
export type PackInput = z.infer<typeof PackInputSchema>;
export type ConversionInput = z.infer<typeof ConversionInputSchema>;
