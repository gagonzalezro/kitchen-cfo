import type { EngineInput } from "@/domain/engine/calculateWeeklyMetrics";
import type { WhatIfAssumption } from "@/domain/what-if/types";

function cloneEngineInput(engineInput: EngineInput): EngineInput {
  return {
    restaurant: { ...engineInput.restaurant },
    weekStart: engineInput.weekStart,
    weekEnd: engineInput.weekEnd,
    salesLines: engineInput.salesLines.map((line) => ({
      ...line,
      recipeIngredients: line.recipeIngredients.map((ingredient) => ({ ...ingredient })),
    })),
    salesDaysCount: engineInput.salesDaysCount,
    purchaseLines: engineInput.purchaseLines.map((line) => ({ ...line })),
    ingredients: engineInput.ingredients.map((ingredient) => ({ ...ingredient })),
    previousReport: engineInput.previousReport ? { ...engineInput.previousReport } : undefined,
    previousPurchaseLines: engineInput.previousPurchaseLines?.map((line) => ({ ...line })),
    priorWeeksPurchaseLines: engineInput.priorWeeksPurchaseLines?.map((week) =>
      week.map((line) => ({ ...line })),
    ),
    priorWeeksIngredientUsage: engineInput.priorWeeksIngredientUsage?.map((week) =>
      new Map(
        Array.from(week.entries()).map(([ingredientId, usage]) => [
          ingredientId,
          { ...usage },
        ]),
      ),
    ),
    disabledDetectors: engineInput.disabledDetectors
      ? new Set(engineInput.disabledDetectors)
      : undefined,
  };
}

function applyIngredientPrice(
  engineInput: EngineInput,
  ingredientId: string,
  nextUnitCost: number,
) {
  for (const ingredient of engineInput.ingredients) {
    if (ingredient.id === ingredientId) {
      ingredient.currentPriceAP = nextUnitCost;
    }
  }

  for (const purchaseLine of engineInput.purchaseLines) {
    if (purchaseLine.ingredientId === ingredientId) {
      purchaseLine.baseUnitCost = nextUnitCost;
      purchaseLine.totalCost = Number((purchaseLine.baseQuantity * nextUnitCost).toFixed(6));
    }
  }
}

function applyIngredientYield(
  engineInput: EngineInput,
  ingredientId: string,
  nextYieldPct: number,
) {
  for (const ingredient of engineInput.ingredients) {
    if (ingredient.id === ingredientId) {
      ingredient.defaultYieldPct = nextYieldPct;
    }
  }

  for (const salesLine of engineInput.salesLines) {
    for (const recipeIngredient of salesLine.recipeIngredients) {
      if (recipeIngredient.ingredientId === ingredientId) {
        recipeIngredient.yieldPct = nextYieldPct;
      }
    }
  }
}

function applyPortionChange(
  engineInput: EngineInput,
  ingredientId: string,
  deltaPct: number,
) {
  const multiplier = 1 + deltaPct / 100;

  for (const salesLine of engineInput.salesLines) {
    for (const recipeIngredient of salesLine.recipeIngredients) {
      if (recipeIngredient.ingredientId === ingredientId) {
        recipeIngredient.quantityEP = Number(
          (recipeIngredient.quantityEP * multiplier).toFixed(6),
        );
      }
    }
  }
}

function applyMenuPrice(
  engineInput: EngineInput,
  posItemId: string,
  deltaPct: number,
) {
  const multiplier = 1 + deltaPct / 100;

  for (const salesLine of engineInput.salesLines) {
    if (salesLine.posItemId === posItemId) {
      salesLine.revenue = Number((salesLine.revenue * multiplier).toFixed(6));
    }
  }
}

function applySalesVolume(
  engineInput: EngineInput,
  posItemId: string,
  deltaPct: number,
) {
  const multiplier = 1 + deltaPct / 100;

  for (const salesLine of engineInput.salesLines) {
    if (salesLine.posItemId === posItemId) {
      salesLine.quantity = Number((salesLine.quantity * multiplier).toFixed(6));
      salesLine.revenue = Number((salesLine.revenue * multiplier).toFixed(6));
    }
  }
}

export function applyWhatIfAssumptions(
  engineInput: EngineInput,
  assumptions: WhatIfAssumption[],
): EngineInput {
  const adjusted = cloneEngineInput(engineInput);

  for (const assumption of assumptions) {
    switch (assumption.type) {
      case "ingredient_price":
        applyIngredientPrice(adjusted, assumption.ingredientId, assumption.nextUnitCost);
        break;
      case "ingredient_yield":
        applyIngredientYield(adjusted, assumption.ingredientId, assumption.nextYieldPct);
        break;
      case "portion_change":
        applyPortionChange(adjusted, assumption.ingredientId, assumption.deltaPct);
        break;
      case "menu_price":
        applyMenuPrice(adjusted, assumption.posItemId, assumption.deltaPct);
        break;
      case "supplier_change":
        applyIngredientPrice(adjusted, assumption.ingredientId, assumption.nextUnitCost);
        break;
      case "sales_volume":
        applySalesVolume(adjusted, assumption.posItemId, assumption.deltaPct);
        break;
      case "food_cost_target":
        adjusted.restaurant.foodCostTargetPct = assumption.nextTargetPct;
        break;
    }
  }

  return adjusted;
}
