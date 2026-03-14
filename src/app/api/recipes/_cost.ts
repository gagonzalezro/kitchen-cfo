// src/app/api/recipes/_cost.ts
// Server-side helpers for recipe cost computation and cycle detection.
// Used by both /api/recipes and /api/recipes/[id].

import { Decimal } from "decimal.js";

export interface RecipeForCost {
  id: string;
  yieldServings: string | number;
  ingredients: Array<{
    quantityEP: string | number;
    yieldPctOverride: string | number | null;
    ingredient: { defaultYieldPct: string | number; currentPriceAP: string | number };
  }>;
  subRecipes: Array<{ subRecipeId: string; quantity: string | number }>;
}

/**
 * Recursively compute total batch cost for a recipe using Decimal math.
 * Sub-recipe contribution = (batchCost(sub) / sub.yieldServings) * quantity.
 * visited guards against cycles that might exist in the DB.
 */
export function computeRecipeBatchCost(
  recipeId: string,
  recipeMap: Map<string, RecipeForCost>,
  visited = new Set<string>(),
): Decimal {
  if (visited.has(recipeId)) return new Decimal(0);
  const recipe = recipeMap.get(recipeId);
  if (!recipe) return new Decimal(0);

  const next = new Set(visited);
  next.add(recipeId);

  const ingCost = recipe.ingredients.reduce((sum, ri) => {
    const yieldPct = ri.yieldPctOverride ?? ri.ingredient.defaultYieldPct;
    return sum.plus(
      new Decimal(ri.quantityEP.toString())
        .div(new Decimal(yieldPct.toString()).div(100))
        .mul(ri.ingredient.currentPriceAP.toString()),
    );
  }, new Decimal(0));

  const subCost = recipe.subRecipes.reduce((sum, sr) => {
    const subBatch = computeRecipeBatchCost(sr.subRecipeId, recipeMap, next);
    const subYield = new Decimal(
      (recipeMap.get(sr.subRecipeId)?.yieldServings ?? 1).toString(),
    );
    return sum.plus(subBatch.div(subYield).mul(sr.quantity.toString()));
  }, new Decimal(0));

  return ingCost.plus(subCost);
}

/**
 * Returns true if adding newSubRecipeIds to parentId would create a cycle.
 * existingRelations: all current RecipeSubRecipe rows for this restaurant.
 */
export function wouldCreateCycle(
  parentId: string,
  newSubRecipeIds: string[],
  existingRelations: Array<{ recipeId: string; subRecipeId: string }>,
): boolean {
  // Build graph (skip parentId's current edges — they're being replaced)
  const graph = new Map<string, string[]>();
  for (const rel of existingRelations) {
    if (rel.recipeId === parentId) continue;
    const children = graph.get(rel.recipeId) ?? [];
    children.push(rel.subRecipeId);
    graph.set(rel.recipeId, children);
  }
  graph.set(parentId, newSubRecipeIds);

  // DFS: if we can reach parentId starting from newSubRecipeIds → cycle
  const visited = new Set<string>();
  const stack = [...newSubRecipeIds];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node === parentId) return true;
    if (visited.has(node)) continue;
    visited.add(node);
    stack.push(...(graph.get(node) ?? []));
  }
  return false;
}
