// src/lib/recipe-cost.ts
// Shared helpers for recipe ingredient cost calculations.
// Used by both the recipe list page and the recipe detail page.

import { Decimal } from "decimal.js";

/** Compute AP cost for a single recipe ingredient line.
 *  Formula mirrors GET /api/recipes: costAP = (quantityEP / (yieldPct/100)) * currentPriceAP
 */
export function computeLineCost(
  quantityEP: number,
  yieldPct: number,
  priceAP: number,
): number {
  if (quantityEP <= 0 || yieldPct <= 0 || priceAP <= 0) return 0;
  return new Decimal(quantityEP).div(new Decimal(yieldPct).div(100)).mul(priceAP).toNumber();
}

/** Cost of a sub-recipe line: costPerServing (theoreticalCostAud) × quantity (servings used) */
export function computeSubRecipeLineCost(costPerServing: number, quantity: number): number {
  if (costPerServing <= 0 || quantity <= 0) return 0;
  return new Decimal(costPerServing).mul(quantity).toNumber();
}

export const UNIT_DISPLAY: Record<string, string> = {
  KG: "Kg",
  G: "g",
  L: "L",
  ML: "ml",
  EACH: "ea",
};

/** Format quantity with human-readable sub-units.
 *  0.005 KG → "5 g", 0.06 L → "60 ml", else "{value} {unit}"
 */
export function formatQty(value: number, baseUnit: string): string {
  if (value === 0) return "—";
  if (baseUnit === "KG" && Math.abs(value) < 1) {
    return `${+(value * 1000).toFixed(2)} g`;
  }
  if (baseUnit === "L" && Math.abs(value) < 1) {
    return `${+(value * 1000).toFixed(2)} ml`;
  }
  return `${+value.toFixed(3)} ${UNIT_DISPLAY[baseUnit] ?? baseUnit}`;
}
