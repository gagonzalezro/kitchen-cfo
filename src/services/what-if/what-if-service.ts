import { prisma } from "@/lib/db";
import { fetchReportData } from "@/app/api/reports/_queries";
import { calculateWeeklyMetrics, type EngineInput } from "@/domain/engine/calculateWeeklyMetrics";
import { deriveInsights } from "@/domain/insights/derive";
import { applyWhatIfAssumptions } from "@/domain/what-if/apply-assumptions";
import type {
  WhatIfActionSummary,
  WhatIfAssumption,
  WhatIfMetricDelta,
  WhatIfOption,
  WhatIfProjection,
  WhatIfScenarioRecord,
  WhatIfSupplierOption,
} from "@/domain/what-if/types";
import { buildReportActions } from "@/services/reports/report-artifacts";
import { buildReportHistoryContext } from "@/services/reports/report-history";
import {
  deserializeEngineInputSnapshot,
  getPriceSnapshot,
} from "@/services/reports/report-snapshot";
import { getWeeklyReportContext } from "@/services/reports/report-context";
import type { WeeklyMetricsJSON } from "@/domain/types";

type WhatIfScenarioRow = {
  id: string;
  name: string;
  notes: string | null;
  assumptionsJson: unknown;
  resultJson: unknown;
  createdAt: Date;
  updatedAt: Date;
};

export class WhatIfNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WhatIfNotFoundError";
  }
}

export interface WhatIfReportContext {
  reportId: string;
  metrics: WeeklyMetricsJSON;
  priorMetrics: WeeklyMetricsJSON | null;
  priorWeeks: WeeklyMetricsJSON[];
  engineInput: EngineInput;
  baselineSource: "snapshot" | "live_rebuild";
  ingredientOptions: WhatIfOption[];
  posItemOptions: WhatIfOption[];
  supplierOptions: WhatIfSupplierOption[];
}

function toActionSummary(
  actions: ReturnType<typeof buildReportActions>,
): WhatIfActionSummary[] {
  return actions.slice(0, 3).map((action) => ({
    title: action.title,
    owner: action.owner,
    due: action.due,
    priority:
      action.priority === "critical"
        ? "critical"
        : action.priority === "notable"
          ? "notable"
          : "stable",
    impactAud: action.impactAud,
  }));
}

function buildMetricDelta(
  baseline: WeeklyMetricsJSON,
  projected: WeeklyMetricsJSON,
): WhatIfMetricDelta {
  const baseExcess = baseline.totalPurchaseExcessAud ?? baseline.totalWasteAud ?? null;
  const projExcess = projected.totalPurchaseExcessAud ?? projected.totalWasteAud ?? null;
  return {
    salesTotal: Number((projected.salesTotal - baseline.salesTotal).toFixed(2)),
    foodCostRealAud: Number((projected.foodCostRealAud - baseline.foodCostRealAud).toFixed(2)),
    foodCostRealPct: Number((projected.foodCostRealPct - baseline.foodCostRealPct).toFixed(2)),
    foodCostTheoreticalAud: Number(
      (projected.foodCostTheoreticalAud - baseline.foodCostTheoreticalAud).toFixed(2),
    ),
    foodCostTheoreticalPct: Number(
      (projected.foodCostTheoreticalPct - baseline.foodCostTheoreticalPct).toFixed(2),
    ),
    varianceAud:
      projected.varianceAud != null && baseline.varianceAud != null
        ? Number((projected.varianceAud - baseline.varianceAud).toFixed(2))
        : null,
    variancePct:
      projected.variancePct != null && baseline.variancePct != null
        ? Number((projected.variancePct - baseline.variancePct).toFixed(2))
        : null,
    recoverableMarginAud: Number(
      ((projected.recoverableMarginAud ?? projected.potentialSavingsAud) -
        (baseline.recoverableMarginAud ?? baseline.potentialSavingsAud)).toFixed(2),
    ),
    totalPurchaseExcessAud:
      projExcess != null && baseExcess != null ? Number((projExcess - baseExcess).toFixed(2)) : null,
  };
}

function hydrateScenario(row: WhatIfScenarioRow): WhatIfScenarioRecord {
  return {
    id: row.id,
    name: row.name,
    notes: row.notes,
    assumptions: row.assumptionsJson as WhatIfAssumption[],
    projection: row.resultJson as WhatIfProjection,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function roundUnitCost(value: number) {
  return Number(value.toFixed(4));
}

async function buildSupplierOptions(params: {
  restaurantId: string;
  ingredientIds: string[];
  weekEnd: string;
}): Promise<WhatIfSupplierOption[]> {
  if (params.ingredientIds.length === 0) {
    return [];
  }

  const weekEnd = new Date(`${params.weekEnd}T23:59:59.999Z`);
  const optionMap = new Map<string, WhatIfSupplierOption>();

  const [purchaseBatches, ingredientPacks] = await Promise.all([
    prisma.purchaseBatch.findMany({
      where: {
        restaurantId: params.restaurantId,
        invoiceDate: { lte: weekEnd },
        lines: {
          some: {
            ingredientId: { in: params.ingredientIds },
          },
        },
      },
      orderBy: [{ invoiceDate: "desc" }],
      select: {
        supplierId: true,
        invoiceDate: true,
        supplier: { select: { id: true, name: true } },
        lines: {
          where: { ingredientId: { in: params.ingredientIds } },
          select: {
            ingredientId: true,
            baseUnitCost: true,
          },
        },
      },
    }),
    prisma.ingredientPack.findMany({
      where: {
        ingredientId: { in: params.ingredientIds },
        supplierId: { not: null },
        price: { not: null },
      },
      orderBy: [{ updatedAt: "desc" }],
      select: {
        ingredientId: true,
        supplierId: true,
        packName: true,
        factor: true,
        price: true,
        supplier: { select: { id: true, name: true } },
      },
    }),
  ]);

  for (const batch of purchaseBatches) {
    for (const line of batch.lines) {
      const unitCost = Number(line.baseUnitCost);
      if (!(unitCost > 0)) {
        continue;
      }

      const key = `${line.ingredientId}:${batch.supplierId}`;
      if (optionMap.has(key)) {
        continue;
      }

      optionMap.set(key, {
        id: key,
        ingredientId: line.ingredientId,
        supplierId: batch.supplier.id,
        supplierName: batch.supplier.name,
        nextUnitCost: roundUnitCost(unitCost),
        source: "purchase_history",
        detail: `Last purchase ${batch.invoiceDate.toISOString().slice(0, 10)}`,
      });
    }
  }

  for (const pack of ingredientPacks) {
    const supplierId = pack.supplierId ?? pack.supplier?.id;
    const price = pack.price != null ? Number(pack.price) : 0;
    const factor = Number(pack.factor);
    if (!supplierId || !(price > 0) || !(factor > 0)) {
      continue;
    }

    const key = `${pack.ingredientId}:${supplierId}`;
    if (optionMap.has(key)) {
      continue;
    }

    optionMap.set(key, {
      id: key,
      ingredientId: pack.ingredientId,
      supplierId,
      supplierName: pack.supplier?.name ?? "Supplier",
      nextUnitCost: roundUnitCost(price / factor),
      source: "pack_price",
      detail: `Pack price from ${pack.packName}`,
    });
  }

  return Array.from(optionMap.values()).toSorted((left, right) => {
    const ingredientCompare = left.ingredientId.localeCompare(right.ingredientId);
    if (ingredientCompare !== 0) {
      return ingredientCompare;
    }

    if (left.nextUnitCost !== right.nextUnitCost) {
      return left.nextUnitCost - right.nextUnitCost;
    }

    return left.supplierName.localeCompare(right.supplierName);
  });
}

async function buildPosItemOptions(
  restaurantId: string,
  engineInput: EngineInput,
): Promise<WhatIfOption[]> {
  const posItemIds = Array.from(new Set(engineInput.salesLines.map((line) => line.posItemId)));
  if (posItemIds.length === 0) {
    return [];
  }

  const posItems = await prisma.posItem.findMany({
    where: {
      restaurantId,
      id: { in: posItemIds },
    },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  const fallbackNames = new Map(posItemIds.map((posItemId) => [posItemId, posItemId]));
  return posItemIds
    .map((posItemId) => {
      const posItem = posItems.find((item) => item.id === posItemId);
      return {
        id: posItemId,
        name: posItem?.name ?? fallbackNames.get(posItemId) ?? posItemId,
      };
    })
    .sort((left, right) => left.name.localeCompare(right.name));
}

export async function loadWhatIfReportContext(params: {
  reportId: string;
  restaurantId: string;
  brandId: string;
}): Promise<WhatIfReportContext | null> {
  const reportContext = await getWeeklyReportContext(params.reportId, params.restaurantId);
  if (!reportContext) {
    return null;
  }

  const snapshotInput = deserializeEngineInputSnapshot(reportContext.report.snapshotJson);
  let engineInput = snapshotInput;
  let baselineSource: "snapshot" | "live_rebuild" = "snapshot";

  if (!engineInput) {
    baselineSource = "live_rebuild";
    engineInput = await fetchReportData(
      params.restaurantId,
      params.brandId,
      reportContext.metrics.weekStart,
      reportContext.metrics.weekEnd,
      getPriceSnapshot(reportContext.report.snapshotJson),
    );

    const history = buildReportHistoryContext(
      [reportContext.priorMetrics, ...reportContext.priorWeeks]
        .filter((metrics): metrics is WeeklyMetricsJSON => Boolean(metrics))
        .map((metrics) => ({ metricsJson: metrics })),
    );

    if (history.priorWeeksIngredientUsage.length > 0) {
      engineInput.priorWeeksIngredientUsage = history.priorWeeksIngredientUsage;
    }
  }

  const ingredientOptions = engineInput.ingredients
    .map((ingredient) => ({ id: ingredient.id, name: ingredient.name }))
    .sort((left, right) => left.name.localeCompare(right.name));

  return {
    reportId: reportContext.report.id,
    metrics: reportContext.metrics,
    priorMetrics: reportContext.priorMetrics,
    priorWeeks: reportContext.priorWeeks,
    engineInput,
    baselineSource,
    ingredientOptions,
    posItemOptions: await buildPosItemOptions(params.restaurantId, engineInput),
    supplierOptions: await buildSupplierOptions({
      restaurantId: params.restaurantId,
      ingredientIds: ingredientOptions.map((ingredient) => ingredient.id),
      weekEnd: reportContext.metrics.weekEnd,
    }),
  };
}

export function buildWhatIfProjection(params: {
  assumptions: WhatIfAssumption[];
  metrics: WeeklyMetricsJSON;
  priorMetrics: WeeklyMetricsJSON | null;
  priorWeeks: WeeklyMetricsJSON[];
  engineInput: EngineInput;
}): WhatIfProjection {
  const adjustedInput = applyWhatIfAssumptions(params.engineInput, params.assumptions);
  const projectedMetrics = calculateWeeklyMetrics(adjustedInput);
  const projectedInsights = deriveInsights(
    projectedMetrics,
    params.priorMetrics,
    params.priorWeeks,
  );
  const projectedActions = buildReportActions(projectedMetrics, projectedInsights);

  return {
    projectedMetrics,
    delta: buildMetricDelta(params.metrics, projectedMetrics),
    projectedActions: toActionSummary(projectedActions),
    simulatedAt: new Date().toISOString(),
  };
}

export async function listWhatIfScenarios(
  reportId: string,
  restaurantId: string,
): Promise<WhatIfScenarioRecord[]> {
  const scenarios = await prisma.whatIfScenario.findMany({
    where: {
      weeklyReportId: reportId,
      weeklyReport: { restaurantId },
    },
    orderBy: [{ updatedAt: "desc" }],
  });

  return scenarios.map(hydrateScenario);
}

export async function createWhatIfScenario(params: {
  reportId: string;
  restaurantId: string;
  name: string;
  notes?: string | null;
  assumptions: WhatIfAssumption[];
  projection: WhatIfProjection;
}): Promise<WhatIfScenarioRecord> {
  const report = await prisma.weeklyReport.findFirst({
    where: { id: params.reportId, restaurantId: params.restaurantId },
    select: { id: true },
  });

  if (!report) {
    throw new WhatIfNotFoundError("Report not found");
  }

  const scenario = await prisma.whatIfScenario.create({
    data: {
      weeklyReportId: params.reportId,
      name: params.name,
      notes: params.notes ?? null,
      assumptionsJson: params.assumptions as object,
      resultJson: params.projection as object,
    },
  });

  return hydrateScenario(scenario);
}

export async function updateWhatIfScenario(params: {
  reportId: string;
  scenarioId: string;
  restaurantId: string;
  name: string;
  notes?: string | null;
  assumptions: WhatIfAssumption[];
  projection: WhatIfProjection;
}): Promise<WhatIfScenarioRecord> {
  const existing = await prisma.whatIfScenario.findFirst({
    where: {
      id: params.scenarioId,
      weeklyReportId: params.reportId,
      weeklyReport: { restaurantId: params.restaurantId },
    },
    select: { id: true },
  });

  if (!existing) {
    throw new WhatIfNotFoundError("Scenario not found");
  }

  const scenario = await prisma.whatIfScenario.update({
    where: { id: params.scenarioId },
    data: {
      name: params.name,
      notes: params.notes ?? null,
      assumptionsJson: params.assumptions as object,
      resultJson: params.projection as object,
    },
  });

  return hydrateScenario(scenario);
}

export async function deleteWhatIfScenario(params: {
  reportId: string;
  scenarioId: string;
  restaurantId: string;
}) {
  const existing = await prisma.whatIfScenario.findFirst({
    where: {
      id: params.scenarioId,
      weeklyReportId: params.reportId,
      weeklyReport: { restaurantId: params.restaurantId },
    },
    select: { id: true },
  });

  if (!existing) {
    throw new WhatIfNotFoundError("Scenario not found");
  }

  await prisma.whatIfScenario.delete({ where: { id: params.scenarioId } });
}
