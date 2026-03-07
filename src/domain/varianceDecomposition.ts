// src/domain/varianceDecomposition.ts
// Kitchen CFO AI-v2 — Variance Decomposition (Price / Usage)
// Pure deterministic. No I/O. No LLM.
//
// Formulas:
//   Price Variance = (Actual Unit Price − Expected Unit Price) × Actual Quantity
//   Usage Variance = (Actual Quantity − Expected Quantity) × Expected Unit Price
//   Total Variance = Price Variance + Usage Variance

import { Decimal } from "decimal.js";

export interface IngredientVarianceInput {
  ingredientId: string;
  ingredientName: string;
  baseUnit: string; // KG | L | EACH

  // Expected (from recipes × sales)
  expectedQuantity: number;   // base unit, theoretical AP consumption
  expectedUnitPrice: number;  // AUD per base unit (from Ingredient.currentPriceAP)

  // Actual (from purchases)
  actualQuantity: number;     // base unit, total purchased AP
  actualUnitPrice: number;    // AUD per base unit (weighted avg from PurchaseLines)
  actualTotalCost: number;    // AUD, sum of PurchaseLine.totalCost
}

export interface IngredientVarianceResult {
  ingredientId: string;
  ingredientName: string;
  baseUnit: string;

  expectedQuantity: number;
  expectedUnitPrice: number;
  actualQuantity: number;
  actualUnitPrice: number;

  // Decomposition (AUD)
  priceVarianceAud: number;  // positive = supplier cost increase (bad)
  usageVarianceAud: number;  // positive = overconsumption (bad)
  totalVarianceAud: number;
  unexplainedAud: number;

  // Percentages
  priceChangePct: number;
  usageChangePct: number;
}

export interface VarianceDecompositionSummary {
  totalPriceVarianceAud: number;
  totalUsageVarianceAud: number;
  totalUnexplainedAud: number;
  details: IngredientVarianceResult[];
}

export function computeIngredientVarianceDecomposition(
  input: IngredientVarianceInput
): IngredientVarianceResult {
  const eQty  = new Decimal(input.expectedQuantity);
  const ePrice = new Decimal(input.expectedUnitPrice);
  const aQty  = new Decimal(input.actualQuantity);
  const aPrice = new Decimal(input.actualUnitPrice);
  const aCost  = new Decimal(input.actualTotalCost);

  const theoreticalCost = eQty.mul(ePrice);

  let priceVar: Decimal;
  let usageVar: Decimal;

  if (aQty.isZero()) {
    priceVar = new Decimal(0);
    usageVar = new Decimal(0);
  } else if (eQty.isZero()) {
    // No expected consumption — attribute to price variance
    priceVar = aCost;
    usageVar = new Decimal(0);
  } else if (ePrice.isZero()) {
    priceVar = new Decimal(0);
    usageVar = aCost;
  } else {
    // Standard: PV = (aPrice - ePrice) × aQty; UV = (aQty - eQty) × ePrice
    priceVar = aPrice.minus(ePrice).mul(aQty);
    usageVar = aQty.minus(eQty).mul(ePrice);
  }

  const totalVar = priceVar.plus(usageVar);
  const unexplained = aCost.minus(theoreticalCost).minus(totalVar);

  const priceChangePct = ePrice.isZero()
    ? 0
    : aPrice.minus(ePrice).div(ePrice).mul(100).toDecimalPlaces(2).toNumber();

  const usageChangePct = eQty.isZero()
    ? 0
    : aQty.minus(eQty).div(eQty).mul(100).toDecimalPlaces(2).toNumber();

  return {
    ingredientId: input.ingredientId,
    ingredientName: input.ingredientName,
    baseUnit: input.baseUnit,
    expectedQuantity: input.expectedQuantity,
    expectedUnitPrice: input.expectedUnitPrice,
    actualQuantity: input.actualQuantity,
    actualUnitPrice: input.actualUnitPrice,
    priceVarianceAud: priceVar.toDecimalPlaces(2).toNumber(),
    usageVarianceAud: usageVar.toDecimalPlaces(2).toNumber(),
    totalVarianceAud: totalVar.toDecimalPlaces(2).toNumber(),
    unexplainedAud: unexplained.toDecimalPlaces(2).toNumber(),
    priceChangePct,
    usageChangePct,
  };
}

export function computeVarianceDecomposition(
  ingredients: IngredientVarianceInput[]
): VarianceDecompositionSummary {
  const details = ingredients.map(computeIngredientVarianceDecomposition);

  const totalPV = details.reduce(
    (sum, d) => sum.plus(d.priceVarianceAud),
    new Decimal(0)
  );
  const totalUV = details.reduce(
    (sum, d) => sum.plus(d.usageVarianceAud),
    new Decimal(0)
  );
  const totalUnexplained = details.reduce(
    (sum, d) => sum.plus(d.unexplainedAud),
    new Decimal(0)
  );

  return {
    totalPriceVarianceAud: totalPV.toDecimalPlaces(2).toNumber(),
    totalUsageVarianceAud: totalUV.toDecimalPlaces(2).toNumber(),
    totalUnexplainedAud: totalUnexplained.toDecimalPlaces(2).toNumber(),
    details: details.sort(
      (a, b) => Math.abs(b.totalVarianceAud) - Math.abs(a.totalVarianceAud)
    ),
  };
}
