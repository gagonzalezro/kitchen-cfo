// src/domain/engine/buildDecomposition.ts
// Kitchen CFO AI-v2 — Build Decomposition (Glue Layer)
// Pure function. No I/O.

import { Decimal } from "decimal.js";
import type { IngredientVarianceInput } from "@/domain/varianceDecomposition";

export interface ExpectedIngredient {
  ingredientId: string;
  ingredientName: string;
  baseUnit: string;              // KG | L | EACH
  expectedQuantityAP: number;   // theoretical AP from recipes × sales
  expectedUnitPrice: number;    // Ingredient.currentPriceAP
  defaultYieldPct: number;      // 1-100
}

export interface ActualPurchase {
  ingredientId: string;
  totalQuantityBaseUnit: number; // sum of PurchaseLine.baseQuantity
  totalCost: number;             // sum of PurchaseLine.totalCost
}

/**
 * Merges expected consumption with actual purchases for variance decomposition.
 * Ingredients with no purchases → actualQuantity = 0 (win).
 * Purchases not in expected list → expectedQuantity = 0 (orphan cost).
 */
export function buildDecomposition(
  expectedIngredients: ExpectedIngredient[],
  actualPurchases: ActualPurchase[]
): IngredientVarianceInput[] {
  const purchaseMap = new Map<string, ActualPurchase>();
  for (const p of actualPurchases) {
    purchaseMap.set(p.ingredientId, p);
  }

  const accountedIngredientIds = new Set<string>();
  const results: IngredientVarianceInput[] = [];

  for (const exp of expectedIngredients) {
    accountedIngredientIds.add(exp.ingredientId);

    const purchase = purchaseMap.get(exp.ingredientId);
    const actualQty = purchase?.totalQuantityBaseUnit ?? 0;
    const actualCost = purchase?.totalCost ?? 0;

    const actualUnitPrice =
      actualQty > 0
        ? new Decimal(actualCost).div(actualQty).toDecimalPlaces(4).toNumber()
        : 0;

    results.push({
      ingredientId: exp.ingredientId,
      ingredientName: exp.ingredientName,
      baseUnit: exp.baseUnit,
      expectedQuantity: exp.expectedQuantityAP,
      expectedUnitPrice: exp.expectedUnitPrice,
      actualQuantity: actualQty,
      actualUnitPrice,
      actualTotalCost: actualCost,
    });
  }

  // Orphan purchases (not in expected list)
  for (const purchase of actualPurchases) {
    if (!accountedIngredientIds.has(purchase.ingredientId)) {
      const actualUnitPrice =
        purchase.totalQuantityBaseUnit > 0
          ? new Decimal(purchase.totalCost)
              .div(purchase.totalQuantityBaseUnit)
              .toDecimalPlaces(4)
              .toNumber()
          : 0;

      results.push({
        ingredientId: purchase.ingredientId,
        ingredientName: `[Unknown Ingredient ${purchase.ingredientId}]`,
        baseUnit: "KG",
        expectedQuantity: 0,
        expectedUnitPrice: 0,
        actualQuantity: purchase.totalQuantityBaseUnit,
        actualUnitPrice,
        actualTotalCost: purchase.totalCost,
      });
    }
  }

  return results;
}
