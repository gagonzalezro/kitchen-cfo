// src/domain/schemas/recipes.ts
// Kitchen CFO AI-v2 — Recipe Validation

import { z } from "zod";

export const RecipeIngredientSchema = z.object({
  ingredientId: z.string().min(1, "ingredientId required"),
  quantityEP: z.coerce.number().positive("Must be > 0"),
  yieldPctOverride: z.coerce
    .number()
    .min(1)
    .max(100)
    .optional()
    .nullable(),
});

export const CreateRecipeSchema = z.object({
  name: z.string().min(1, "Name required").max(100),
  yieldServings: z.coerce.number().int().positive().default(1),
  isActive: z.boolean().default(true),
  ingredients: z
    .array(RecipeIngredientSchema)
    .min(1, "At least 1 ingredient required"),
});

export const UpdateRecipeSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  yieldServings: z.coerce.number().int().positive().optional(),
  isActive: z.boolean().optional(),
  ingredients: z.array(RecipeIngredientSchema).min(1).optional(),
});

export type CreateRecipeInput = z.infer<typeof CreateRecipeSchema>;
export type UpdateRecipeInput = z.infer<typeof UpdateRecipeSchema>;
