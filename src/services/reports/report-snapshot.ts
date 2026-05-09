import type { EngineInput } from "@/domain/engine/calculateWeeklyMetrics";

export type PriceSnapshot = Record<string, { name: string; priceAP: number }>;

type SerializedPriorWeekUsage = Array<{
  ingredientId: string;
  expectedQty: number;
  actualQty: number;
}>;

export interface SerializedEngineInputSnapshot {
  restaurant: EngineInput["restaurant"];
  weekStart: string;
  weekEnd: string;
  salesLines: EngineInput["salesLines"];
  salesDaysCount: number;
  purchaseLines: EngineInput["purchaseLines"];
  ingredients: EngineInput["ingredients"];
  previousReport?: EngineInput["previousReport"];
  previousPurchaseLines?: EngineInput["previousPurchaseLines"];
  priorWeeksPurchaseLines?: EngineInput["priorWeeksPurchaseLines"];
  priorWeeksIngredientUsage?: SerializedPriorWeekUsage[];
  disabledDetectors?: string[];
}

export interface ReportSnapshotJson {
  version: 2;
  contractVersion: "2.0";
  capturedAt: string;
  ingredientPrices: PriceSnapshot;
  engineInput: SerializedEngineInputSnapshot;
}

function buildPriceSnapshot(ingredients: EngineInput["ingredients"]): PriceSnapshot {
  return Object.fromEntries(
    ingredients.map((ingredient) => [
      ingredient.id,
      { name: ingredient.name, priceAP: ingredient.currentPriceAP },
    ]),
  );
}

export function buildReportSnapshot(engineInput: EngineInput): ReportSnapshotJson {
  return {
    version: 2,
    contractVersion: "2.0",
    capturedAt: new Date().toISOString(),
    ingredientPrices: buildPriceSnapshot(engineInput.ingredients),
    engineInput: serializeEngineInputSnapshot(engineInput),
  };
}

export function serializeEngineInputSnapshot(
  engineInput: EngineInput,
): SerializedEngineInputSnapshot {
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
      Array.from(week.entries()).map(([ingredientId, usage]) => ({
        ingredientId,
        expectedQty: usage.expectedQty,
        actualQty: usage.actualQty,
      })),
    ),
    disabledDetectors: engineInput.disabledDetectors
      ? Array.from(engineInput.disabledDetectors)
      : undefined,
  };
}

export function deserializeEngineInputSnapshot(snapshotJson: unknown): EngineInput | null {
  if (!snapshotJson || typeof snapshotJson !== "object") {
    return null;
  }

  const snapshot = snapshotJson as Partial<ReportSnapshotJson>;
  if (!snapshot.engineInput) {
    return null;
  }

  return {
    restaurant: { ...snapshot.engineInput.restaurant },
    weekStart: snapshot.engineInput.weekStart,
    weekEnd: snapshot.engineInput.weekEnd,
    salesLines: snapshot.engineInput.salesLines.map((line) => ({
      ...line,
      recipeIngredients: line.recipeIngredients.map((ingredient) => ({ ...ingredient })),
    })),
    salesDaysCount: snapshot.engineInput.salesDaysCount,
    purchaseLines: snapshot.engineInput.purchaseLines.map((line) => ({ ...line })),
    ingredients: snapshot.engineInput.ingredients.map((ingredient) => ({ ...ingredient })),
    previousReport: snapshot.engineInput.previousReport
      ? { ...snapshot.engineInput.previousReport }
      : undefined,
    previousPurchaseLines: snapshot.engineInput.previousPurchaseLines?.map((line) => ({
      ...line,
    })),
    priorWeeksPurchaseLines: snapshot.engineInput.priorWeeksPurchaseLines?.map((week) =>
      week.map((line) => ({ ...line })),
    ),
    priorWeeksIngredientUsage: snapshot.engineInput.priorWeeksIngredientUsage?.map((week) =>
      new Map(
        week.map((usage) => [
          usage.ingredientId,
          {
            expectedQty: usage.expectedQty,
            actualQty: usage.actualQty,
          },
        ]),
      ),
    ),
    disabledDetectors: snapshot.engineInput.disabledDetectors?.length
      ? new Set(snapshot.engineInput.disabledDetectors)
      : undefined,
  };
}

export function getPriceSnapshot(snapshotJson: unknown): PriceSnapshot | undefined {
  if (!snapshotJson || typeof snapshotJson !== "object") {
    return undefined;
  }

  const ingredientPrices = (snapshotJson as { ingredientPrices?: PriceSnapshot }).ingredientPrices;
  return ingredientPrices && typeof ingredientPrices === "object"
    ? ingredientPrices
    : undefined;
}
