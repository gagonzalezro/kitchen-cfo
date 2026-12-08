// src/domain/schemas/recipes.ts
// Kitchen CFO AI-v2 — Recipe Validation

import { z } from "zod";
import { numericInput } from "@/validators/inputPrimitives";

export const RecipeIngredientSchema = z.object({
  ingredientId: z.string().min(1, "ingredientId required"),
  quantityEP: numericInput(z.number().positive("Must be > 0")),
  yieldPctOverride: numericInput(z.number().min(1).max(100))
    .optional()
    .nullable(),
});

export const RecipeSubRecipeSchema = z.object({
  subRecipeId: z.string().min(1, "subRecipeId required"),
  quantity: numericInput(z.number().positive("Must be > 0")),
});

export const RecipePosItemSchema = z.object({
  posItemId: z.string().min(1, "posItemId required"),
  recipeFactor: numericInput(z.number().positive()).default(1),
});

export const CreateRecipeSchema = z.object({
  name: z.string().min(1, "Name required").max(100),
  yieldServings: numericInput(z.number().positive()).default(1),
  isActive: z.boolean().default(true),
  ingredients: z.array(RecipeIngredientSchema).default([]),
  subRecipes: z.array(RecipeSubRecipeSchema).default([]),
  posItems: z.array(RecipePosItemSchema).default([]),
});

export const UpdateRecipeSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  yieldServings: numericInput(z.number().positive()).optional(),
  isActive: z.boolean().optional(),
  ingredients: z.array(RecipeIngredientSchema).optional(),
  subRecipes: z.array(RecipeSubRecipeSchema).optional(),
  posItems: z.array(RecipePosItemSchema).optional(),
});

export type CreateRecipeInput = z.infer<typeof CreateRecipeSchema>;
export type UpdateRecipeInput = z.infer<typeof UpdateRecipeSchema>;
