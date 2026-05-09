import { z } from "zod";

const AssumptionIdSchema = z.string().trim().min(1).max(64);
const IngredientIdSchema = z.string().trim().min(1).max(64);
const PosItemIdSchema = z.string().trim().min(1).max(64);

export const WhatIfAssumptionSchema = z.discriminatedUnion("type", [
  z.object({
    id: AssumptionIdSchema,
    type: z.literal("ingredient_price"),
    ingredientId: IngredientIdSchema,
    nextUnitCost: z.number().positive().max(100000),
  }),
  z.object({
    id: AssumptionIdSchema,
    type: z.literal("portion_change"),
    ingredientId: IngredientIdSchema,
    deltaPct: z.number().min(-90).max(500),
  }),
  z.object({
    id: AssumptionIdSchema,
    type: z.literal("ingredient_yield"),
    ingredientId: IngredientIdSchema,
    nextYieldPct: z.number().min(1).max(100),
  }),
  z.object({
    id: AssumptionIdSchema,
    type: z.literal("menu_price"),
    posItemId: PosItemIdSchema,
    deltaPct: z.number().min(-90).max(500),
  }),
  z.object({
    id: AssumptionIdSchema,
    type: z.literal("supplier_change"),
    ingredientId: IngredientIdSchema,
    supplierId: z.string().trim().min(1).max(64).optional(),
    nextUnitCost: z.number().positive().max(100000),
    supplierLabel: z.string().trim().max(120).optional(),
    supplierSource: z.enum(["purchase_history", "pack_price"]).optional(),
  }),
  z.object({
    id: AssumptionIdSchema,
    type: z.literal("sales_volume"),
    posItemId: PosItemIdSchema,
    deltaPct: z.number().min(-90).max(500),
  }),
  z.object({
    id: AssumptionIdSchema,
    type: z.literal("food_cost_target"),
    nextTargetPct: z.number().min(1).max(99),
  }),
]);

export const WhatIfAssumptionsSchema = z.array(WhatIfAssumptionSchema).min(1).max(12);

export const SimulateWhatIfSchema = z.object({
  assumptions: WhatIfAssumptionsSchema,
});

export const SaveWhatIfScenarioSchema = z.object({
  name: z.string().trim().min(1).max(120),
  notes: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
  assumptions: WhatIfAssumptionsSchema,
});

export type SaveWhatIfScenarioInput = z.infer<typeof SaveWhatIfScenarioSchema>;
export type SimulateWhatIfInput = z.infer<typeof SimulateWhatIfSchema>;
