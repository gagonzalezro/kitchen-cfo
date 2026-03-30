import type { ActionMemory } from "@prisma/client";
import { prisma } from "@/lib/db";
import { getOptionalPrismaDelegate } from "@/lib/prisma-compat";
import { toActionMemorySnapshot } from "@/services/intelligence/shared";
import type {
  ActionMemorySnapshot,
  SupplierScorecardResult,
  SupplierScorecardRow,
  SupplierTrendPoint,
} from "@/services/intelligence/types";

function toWeekStart(date: Date) {
  const copy = new Date(date);
  const day = copy.getDay();
  const daysBack = day === 0 ? 6 : day - 1;
  copy.setDate(copy.getDate() - daysBack);
  copy.setHours(0, 0, 0, 0);
  return copy.toISOString().slice(0, 10);
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function memoryKeyForSupplier(supplierId: string) {
  return `supplier:${supplierId}`;
}

function resolveRisk(score: number): SupplierScorecardRow["risk"] {
  if (score < 50) return "critical";
  if (score < 75) return "watch";
  return "healthy";
}

function computeHealthScore(params: {
  volatilityPct: number;
  priceIncreaseCount: number;
  spendSharePct: number;
  leadTimeDays: number;
}) {
  const volatilityPenalty = Math.min(35, params.volatilityPct * 1.5);
  const incidentPenalty = Math.min(20, params.priceIncreaseCount * 3);
  const concentrationPenalty = Math.min(15, Math.max(0, params.spendSharePct - 45));
  const leadTimePenalty = Math.min(10, Math.max(0, params.leadTimeDays - 3) * 2);

  return clamp(
    Math.round(100 - volatilityPenalty - incidentPenalty - concentrationPenalty - leadTimePenalty),
    0,
    100,
  );
}

export async function getSupplierScorecards(
  restaurantId: string,
  weeks = 12,
): Promise<SupplierScorecardResult> {
  const since = new Date();
  since.setDate(since.getDate() - weeks * 7);

  const [batches, memories] = await Promise.all([
    prisma.purchaseBatch.findMany({
      where: {
        restaurantId,
        invoiceDate: { gte: since },
      },
      orderBy: { invoiceDate: "asc" },
      select: {
        id: true,
        supplierId: true,
        invoiceDate: true,
        supplier: {
          select: {
            id: true,
            name: true,
            leadTimeDays: true,
          },
        },
        lines: {
          select: {
            ingredientId: true,
            totalCost: true,
            baseUnitCost: true,
            ingredient: {
              select: {
                name: true,
              },
            },
          },
        },
      },
    }),
    (() => {
      const actionMemory = getOptionalPrismaDelegate<{
        findMany: (args: unknown) => Promise<ActionMemory[]>;
      }>("actionMemory", "Supplier scorecards");

      if (!actionMemory?.findMany) {
        return Promise.resolve([]);
      }

      return actionMemory.findMany({
        where: { restaurantId, kind: "SUPPLIER" },
        orderBy: { updatedAt: "desc" },
      });
    })(),
  ]);

  const memoryMap = new Map<string, ActionMemorySnapshot>(
    memories.map((row) => [row.memoryKey, toActionMemorySnapshot(row)]),
  );

  const aggregates = new Map<
    string,
    {
      supplierId: string;
      supplierName: string;
      leadTimeDays: number;
      totalSpendAud: number;
      invoiceCount: number;
      ingredientIds: Set<string>;
      ingredientSpend: Map<string, { name: string; spendAud: number }>;
      priceChangesPct: number[];
      priceIncreaseCount: number;
      lastInvoiceDate: string | null;
      weekSpendMap: Map<string, number>;
      historyByIngredient: Map<string, number>;
      memory: ActionMemorySnapshot | null;
    }
  >();

  let totalSpendAud = 0;
  const weekKeys = new Set<string>();

  for (const batch of batches) {
    const weekStart = toWeekStart(batch.invoiceDate);
    weekKeys.add(weekStart);

    let supplier = aggregates.get(batch.supplierId);
    if (!supplier) {
      supplier = {
        supplierId: batch.supplier.id,
        supplierName: batch.supplier.name,
        leadTimeDays: batch.supplier.leadTimeDays,
        totalSpendAud: 0,
        invoiceCount: 0,
        ingredientIds: new Set<string>(),
        ingredientSpend: new Map<string, { name: string; spendAud: number }>(),
        priceChangesPct: [],
        priceIncreaseCount: 0,
        lastInvoiceDate: null,
        weekSpendMap: new Map<string, number>(),
        historyByIngredient: new Map<string, number>(),
        memory: memoryMap.get(memoryKeyForSupplier(batch.supplierId)) ?? null,
      };
      aggregates.set(batch.supplierId, supplier);
    }

    supplier.invoiceCount += 1;
    supplier.lastInvoiceDate = batch.invoiceDate.toISOString().slice(0, 10);

    let batchSpendAud = 0;

    for (const line of batch.lines) {
      const lineSpendAud = Number(line.totalCost);
      const unitCost = Number(line.baseUnitCost);

      batchSpendAud += lineSpendAud;
      supplier.ingredientIds.add(line.ingredientId);

      const ingredientRow = supplier.ingredientSpend.get(line.ingredientId) ?? {
        name: line.ingredient.name,
        spendAud: 0,
      };
      ingredientRow.spendAud += lineSpendAud;
      supplier.ingredientSpend.set(line.ingredientId, ingredientRow);

      const previousUnitCost = supplier.historyByIngredient.get(line.ingredientId);
      if (previousUnitCost && previousUnitCost > 0 && unitCost > 0) {
        const deltaPct = ((unitCost - previousUnitCost) / previousUnitCost) * 100;
        supplier.priceChangesPct.push(deltaPct);
        if (deltaPct >= 5) {
          supplier.priceIncreaseCount += 1;
        }
      }
      supplier.historyByIngredient.set(line.ingredientId, unitCost);
    }

    totalSpendAud += batchSpendAud;
    supplier.totalSpendAud += batchSpendAud;
    supplier.weekSpendMap.set(
      weekStart,
      (supplier.weekSpendMap.get(weekStart) ?? 0) + batchSpendAud,
    );
  }

  const sortedWeekKeys = Array.from(weekKeys).toSorted((a, b) => a.localeCompare(b));

  const rows = Array.from(aggregates.values())
    .map((supplier) => {
      const spendSharePct =
        totalSpendAud > 0 ? round((supplier.totalSpendAud / totalSpendAud) * 100) : 0;
      const averageAbsPriceChangePct =
        supplier.priceChangesPct.length > 0
          ? round(
              supplier.priceChangesPct.reduce(
                (sum, change) => sum + Math.abs(change),
                0,
              ) / supplier.priceChangesPct.length,
            )
          : 0;

      const healthScore = computeHealthScore({
        volatilityPct: averageAbsPriceChangePct,
        priceIncreaseCount: supplier.priceIncreaseCount,
        spendSharePct,
        leadTimeDays: supplier.leadTimeDays,
      });

      const series: SupplierTrendPoint[] = sortedWeekKeys.map((weekStart) => ({
        weekStart,
        spendAud: round(supplier.weekSpendMap.get(weekStart) ?? 0),
      }));

      return {
        supplierId: supplier.supplierId,
        supplierName: supplier.supplierName,
        leadTimeDays: supplier.leadTimeDays,
        totalSpendAud: round(supplier.totalSpendAud),
        spendSharePct,
        invoiceCount: supplier.invoiceCount,
        ingredientCount: supplier.ingredientIds.size,
        averageAbsPriceChangePct,
        priceIncreaseCount: supplier.priceIncreaseCount,
        healthScore,
        risk: resolveRisk(healthScore),
        lastInvoiceDate: supplier.lastInvoiceDate,
        topIngredients: Array.from(supplier.ingredientSpend.values())
          .toSorted((a, b) => b.spendAud - a.spendAud)
          .slice(0, 3)
          .map((ingredient) => ingredient.name),
        memory: supplier.memory,
        series,
      };
    })
    .toSorted((a, b) => b.totalSpendAud - a.totalSpendAud);

  return {
    generatedAt: new Date().toISOString(),
    weeks,
    summary: {
      trackedSuppliers: rows.length,
      highRiskSuppliers: rows.filter((row) => row.risk !== "healthy").length,
      totalSpendAud: round(totalSpendAud),
      averageHealthScore: rows.length
        ? round(rows.reduce((sum, row) => sum + row.healthScore, 0) / rows.length)
        : 0,
    },
    rows,
  };
}
