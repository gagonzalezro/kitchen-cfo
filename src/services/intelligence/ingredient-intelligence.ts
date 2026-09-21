import type { ActionMemory } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getOptionalPrismaDelegate } from "@/lib/prisma-compat";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { normalizeWeeklyMetrics } from "@/domain/weekly-metrics";
import {
  buildTrendDirection,
  extractIngredientEvents,
  getPositiveImpact,
  sortWeekKeys,
  toActionMemorySnapshot,
} from "@/services/intelligence/shared";
import type {
  ActionMemorySnapshot,
  IngredientIntelligenceResult,
  IngredientIntelligenceRow,
  IngredientSignalKind,
  IngredientTrendPoint,
} from "@/services/intelligence/types";

function defaultTrendPoint(weekStart: string): IngredientTrendPoint {
  return {
    weekStart,
    totalLeakageAud: 0,
    priceAud: 0,
    purchaseAud: 0,
    usageAud: 0,
    wasteAud: 0,
    prepLossAud: 0,
  };
}

function memoryKeyForIngredient(ingredientId: string) {
  return `ingredient:${ingredientId}`;
}

function dominantSignal(row: {
  totalPriceAud: number;
  totalPurchaseAud: number;
  totalUsageAud: number;
  totalWasteAud: number;
  totalPrepLossAud: number;
}): IngredientSignalKind | null {
  const candidates: Array<{ kind: IngredientSignalKind; value: number }> = [
    { kind: "price_variance", value: row.totalPriceAud },
    { kind: "purchase_anomaly", value: row.totalPurchaseAud },
    { kind: "usage_drift", value: row.totalUsageAud },
    { kind: "purchase_excess", value: row.totalWasteAud },
    { kind: "prep_loss", value: row.totalPrepLossAud },
  ];

  const top = candidates.toSorted((a, b) => b.value - a.value)[0];
  return top && top.value > 0 ? top.kind : null;
}

export async function getIngredientIntelligence(
  restaurantId: string,
  weeks = 12,
): Promise<IngredientIntelligenceResult> {
  const since = new Date();
  since.setDate(since.getDate() - weeks * 7);

  const [reports, memories] = await Promise.all([
    prisma.weeklyReport.findMany({
      where: {
        restaurantId,
        status: { in: ["GENERATED", "SENT"] },
        weekStart: { gte: since },
      },
      select: { metricsJson: true },
      orderBy: { weekStart: "asc" },
    }),
    (() => {
      const actionMemory = getOptionalPrismaDelegate<{
        findMany: (args: unknown) => Promise<ActionMemory[]>;
      }>("actionMemory", "Ingredient intelligence");

      if (!actionMemory?.findMany) {
        return Promise.resolve([]);
      }

      return actionMemory.findMany({
        where: { restaurantId, kind: "INGREDIENT" },
        orderBy: { updatedAt: "desc" },
      });
    })(),
  ]);

  const memoryMap = new Map<string, ActionMemorySnapshot>(
    memories.map((row) => [row.memoryKey, toActionMemorySnapshot(row)]),
  );

  const parsedReports = reports
    .map((report) => normalizeWeeklyMetrics(report.metricsJson) as WeeklyMetricsJSON)
    .filter(Boolean);

  const weekKeys = sortWeekKeys(parsedReports.map((report) => report.weekStart));
  const aggregates = new Map<
    string,
    IngredientIntelligenceRow & {
      weekSet: Set<string>;
      priceWeekSet: Set<string>;
      purchaseWeekSet: Set<string>;
      usageWeekSet: Set<string>;
      wasteWeekSet: Set<string>;
      prepLossWeekSet: Set<string>;
      pointMap: Map<string, IngredientTrendPoint>;
    }
  >();

  for (const report of parsedReports) {
    for (const event of extractIngredientEvents(report)) {
      const leakageAud = getPositiveImpact(event.impactAud);
      if (leakageAud <= 0) continue;

      let row = aggregates.get(event.ingredientId);
      if (!row) {
        row = {
          ingredientId: event.ingredientId,
          ingredientName: event.ingredientName,
          weeksFlagged: 0,
          priceWeeks: 0,
          purchaseWeeks: 0,
          usageWeeks: 0,
          wasteWeeks: 0,
          prepLossWeeks: 0,
          occurrences: 0,
          totalLeakageAud: 0,
          totalPriceAud: 0,
          totalPurchaseAud: 0,
          totalUsageAud: 0,
          totalWasteAud: 0,
          totalPrepLossAud: 0,
          dominantSignal: null,
          trend: "stable",
          lastSeenWeek: null,
          memory: memoryMap.get(memoryKeyForIngredient(event.ingredientId)) ?? null,
          series: [],
          weekSet: new Set<string>(),
          priceWeekSet: new Set<string>(),
          purchaseWeekSet: new Set<string>(),
          usageWeekSet: new Set<string>(),
          wasteWeekSet: new Set<string>(),
          prepLossWeekSet: new Set<string>(),
          pointMap: new Map<string, IngredientTrendPoint>(),
        };
        aggregates.set(event.ingredientId, row);
      }

      row.occurrences += 1;
      row.totalLeakageAud += leakageAud;
      row.weekSet.add(event.weekStart);
      row.lastSeenWeek =
        !row.lastSeenWeek || event.weekStart > row.lastSeenWeek
          ? event.weekStart
          : row.lastSeenWeek;

      let point = row.pointMap.get(event.weekStart);
      if (!point) {
        point = defaultTrendPoint(event.weekStart);
        row.pointMap.set(event.weekStart, point);
      }

      point.totalLeakageAud += leakageAud;

      switch (event.kind) {
        case "price_variance":
          row.totalPriceAud += leakageAud;
          row.priceWeekSet.add(event.weekStart);
          point.priceAud += leakageAud;
          break;
        case "purchase_anomaly":
          row.totalPurchaseAud += leakageAud;
          row.purchaseWeekSet.add(event.weekStart);
          point.purchaseAud += leakageAud;
          break;
        case "usage_drift":
          row.totalUsageAud += leakageAud;
          row.usageWeekSet.add(event.weekStart);
          point.usageAud += leakageAud;
          break;
        case "purchase_excess":
        case "waste":
          row.totalWasteAud += leakageAud;
          row.wasteWeekSet.add(event.weekStart);
          point.wasteAud += leakageAud;
          break;
        case "prep_loss":
          row.totalPrepLossAud += leakageAud;
          row.prepLossWeekSet.add(event.weekStart);
          point.prepLossAud += leakageAud;
          break;
      }
    }
  }

  const rows = Array.from(aggregates.values())
    .map((row) => {
      const series = weekKeys.map((weekStart) => {
        const point = row.pointMap.get(weekStart) ?? defaultTrendPoint(weekStart);
        return {
          ...point,
          totalLeakageAud: Number(point.totalLeakageAud.toFixed(2)),
          priceAud: Number(point.priceAud.toFixed(2)),
          purchaseAud: Number(point.purchaseAud.toFixed(2)),
          usageAud: Number(point.usageAud.toFixed(2)),
          wasteAud: Number(point.wasteAud.toFixed(2)),
          prepLossAud: Number(point.prepLossAud.toFixed(2)),
        };
      });

      const totalLeakageAud = Number(row.totalLeakageAud.toFixed(2));
      const totalPriceAud = Number(row.totalPriceAud.toFixed(2));
      const totalPurchaseAud = Number(row.totalPurchaseAud.toFixed(2));
      const totalUsageAud = Number(row.totalUsageAud.toFixed(2));
      const totalWasteAud = Number(row.totalWasteAud.toFixed(2));
      const totalPrepLossAud = Number(row.totalPrepLossAud.toFixed(2));

      return {
        ingredientId: row.ingredientId,
        ingredientName: row.ingredientName,
        weeksFlagged: row.weekSet.size,
        priceWeeks: row.priceWeekSet.size,
        purchaseWeeks: row.purchaseWeekSet.size,
        usageWeeks: row.usageWeekSet.size,
        wasteWeeks: row.wasteWeekSet.size,
        prepLossWeeks: row.prepLossWeekSet.size,
        occurrences: row.occurrences,
        totalLeakageAud,
        totalPriceAud,
        totalPurchaseAud,
        totalUsageAud,
        totalWasteAud,
        totalPrepLossAud,
        dominantSignal: dominantSignal({
          totalPriceAud,
          totalPurchaseAud,
          totalUsageAud,
          totalWasteAud,
          totalPrepLossAud,
        }),
        trend: buildTrendDirection(series.map((point) => point.totalLeakageAud)),
        lastSeenWeek: row.lastSeenWeek,
        memory: row.memory,
        series,
      };
    })
    .toSorted((a, b) => b.totalLeakageAud - a.totalLeakageAud);

  const summary = {
    trackedIngredients: rows.length,
    recurringIngredients: rows.filter((row) => row.weeksFlagged >= 2).length,
    memoryTracked: rows.filter((row) => row.memory).length,
    totalLeakageAud: Number(rows.reduce((sum, row) => sum + row.totalLeakageAud, 0).toFixed(2)),
    wasteLeakageAud: Number(rows.reduce((sum, row) => sum + row.totalWasteAud + row.totalPrepLossAud, 0).toFixed(2)),
    purchaseLeakageAud: Number(rows.reduce((sum, row) => sum + row.totalPurchaseAud, 0).toFixed(2)),
  };

  return {
    generatedAt: new Date().toISOString(),
    weeks,
    summary,
    rows,
  };
}
