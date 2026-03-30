// src/app/api/admin/export/route.ts
// GET /api/admin/export?type=... — tenant-scoped CSV exports for support workflows.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";
import { createCsvResponse } from "@/lib/csv";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { getCalibrationHistory } from "@/domain/config/calibration-service";
import { weeklyReportRepository } from "@/infrastructure/repositories/weekly-report-repository";
import { getDataHealth } from "@/services/admin/data-health";
import { getEngineHealth } from "@/services/admin/engine-health";
import { listActionMemories } from "@/services/intelligence/action-memory";
import { getHqOverview } from "@/services/intelligence/hq-overview";
import { getIngredientIntelligence } from "@/services/intelligence/ingredient-intelligence";
import { getInsightRuleEvaluations } from "@/services/intelligence/insight-rules";
import { getSupplierScorecards } from "@/services/intelligence/supplier-scorecards";

function buildDataHealthRows(data: Awaited<ReturnType<typeof getDataHealth>>) {
  const rows: Array<Record<string, string | number>> = [
    {
      section: "summary",
      metric: "overall_score",
      value: data.overallScore,
      detail: "Operational data quality score",
    },
    {
      section: "summary",
      metric: "recipe_coverage_pct",
      value: data.recipeCoverage.pct,
      detail: `${data.recipeCoverage.mappedCount}/${data.recipeCoverage.totalActive} active POS items mapped`,
    },
  ];

  rows.push(
    ...data.unmappedPosItems.items.map((item) => ({
      section: "unmapped_pos_items",
      metric: item.name,
      value: item.posCode,
      detail: item.id,
    })),
    ...data.stalePriceIngredients.items.map((item) => ({
      section: "stale_ingredients",
      metric: item.name,
      value: item.priceUpdatedAt,
      detail: item.id,
    })),
    ...data.ingredientsWithoutPacks.items.map((item) => ({
      section: "ingredients_without_packs",
      metric: item.name,
      value: item.id,
      detail: "Missing IngredientPack rows",
    })),
    ...data.suppliersWithoutPacks.items.map((item) => ({
      section: "suppliers_without_packs",
      metric: item.name,
      value: item.id,
      detail: "No linked ingredient packs",
    })),
    ...data.incompleteWeeks.weeks.map((week) => ({
      section: "incomplete_weeks",
      metric: week.weekStart,
      value: week.hasSales ? "sales_without_purchases" : "ok",
      detail: `sales=${week.hasSales} purchases=${week.hasPurchases}`,
    })),
  );

  return rows;
}

function buildEngineRunRows(data: Awaited<ReturnType<typeof getEngineHealth>>) {
  return data.recentRuns.map((run) => ({
    id: run.id,
    weekStart: run.weekStart,
    status: run.status,
    step: run.step ?? "",
    triggeredBy: run.triggeredBy,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt ?? "",
    durationMs: run.durationMs ?? "",
    reportId: run.reportId ?? "",
    error: run.error ?? "",
  }));
}

async function buildReportRows(restaurantId: string) {
  const reports = await prisma.weeklyReport.findMany({
    where: { restaurantId },
    orderBy: { weekStart: "desc" },
    select: {
      id: true,
      weekStart: true,
      weekEnd: true,
      status: true,
      dataConfidence: true,
      savingsEstimated: true,
      generatedAt: true,
      metricsJson: true,
    },
  });

  return reports.map((report) => {
    const metrics = (report.metricsJson ?? {}) as Record<string, unknown>;
    return {
      id: report.id,
      weekStart: report.weekStart.toISOString().slice(0, 10),
      weekEnd: report.weekEnd.toISOString().slice(0, 10),
      status: report.status,
      dataConfidence: report.dataConfidence,
      generatedAt: report.generatedAt.toISOString(),
      savingsEstimated: Number(report.savingsEstimated),
      salesTotal: Number(metrics.salesTotal ?? 0),
      foodCostRealPct: Number(metrics.foodCostRealPct ?? 0),
      varianceAud: Number(metrics.varianceAud ?? 0),
      recipeCoveragePct: Number(metrics.recipeCoveragePct ?? 0),
      dciScore: Number(metrics.dciScore ?? 0),
    };
  });
}

function csvFileName(suffix: string) {
  return `profitlens-${suffix}-${new Date().toISOString().slice(0, 10)}.csv`;
}

export async function GET(request: NextRequest) {
  const log = createRouteLogger("/api/admin/export", request);
  log.info("start");

  try {
    const type = request.nextUrl.searchParams.get("type");

    switch (type) {
      case "data-health": {
        const { restaurantId, brandId } = await requirePermission("reports:view");
        const rows = buildDataHealthRows(await getDataHealth(restaurantId, brandId));
        log.done({ type, rows: rows.length });
        return createCsvResponse(csvFileName("data-health"), rows);
      }

      case "engine-runs": {
        const { restaurantId } = await requirePermission("reports:view");
        const rows = buildEngineRunRows(await getEngineHealth(restaurantId, 100));
        log.done({ type, rows: rows.length });
        return createCsvResponse(csvFileName("engine-runs"), rows);
      }

      case "calibrations": {
        const { restaurantId } = await requirePermission("settings:write");
        const rows = (await getCalibrationHistory(restaurantId, 200)).map((item) => ({
          id: item.id,
          field: item.field,
          oldValue: item.oldValue,
          newValue: item.newValue,
          reason: item.reason,
          changedAt: item.changedAt.toISOString(),
        }));
        log.done({ type, rows: rows.length });
        return createCsvResponse(csvFileName("calibrations"), rows);
      }

      case "reports": {
        const { restaurantId } = await requirePermission("reports:view");
        const rows = await buildReportRows(restaurantId);
        log.done({ type, rows: rows.length });
        return createCsvResponse(csvFileName("reports"), rows);
      }

      case "report-runs": {
        const { restaurantId } = await requirePermission("reports:view");
        const runs = await weeklyReportRepository.listRunHistory(restaurantId, 100);
        const rows = runs.map((run) => ({
          id: run.id,
          weekStart: run.weekStart.toISOString().slice(0, 10),
          status: run.status,
          step: run.step ?? "",
          startedAt: run.startedAt.toISOString(),
          finishedAt: run.finishedAt?.toISOString() ?? "",
          triggeredBy: run.triggeredBy,
          reportId: run.reportId ?? "",
          error: run.error ?? "",
        }));
        log.done({ type, rows: rows.length });
        return createCsvResponse(csvFileName("report-runs"), rows);
      }

      case "ingredient-intelligence": {
        const { restaurantId } = await requirePermission("reports:view");
        const data = await getIngredientIntelligence(restaurantId);
        const rows = data.rows.map((row) => ({
          ingredientId: row.ingredientId,
          ingredientName: row.ingredientName,
          weeksFlagged: row.weeksFlagged,
          totalLeakageAud: row.totalLeakageAud,
          totalPriceAud: row.totalPriceAud,
          totalPurchaseAud: row.totalPurchaseAud,
          totalUsageAud: row.totalUsageAud,
          totalWasteAud: row.totalWasteAud,
          totalPrepLossAud: row.totalPrepLossAud,
          dominantSignal: row.dominantSignal ?? "",
          trend: row.trend,
          lastSeenWeek: row.lastSeenWeek ?? "",
          actionMemoryStatus: row.memory?.status ?? "",
        }));
        log.done({ type, rows: rows.length });
        return createCsvResponse(csvFileName("ingredient-intelligence"), rows);
      }

      case "supplier-scorecards": {
        const { restaurantId } = await requirePermission("reports:view");
        const data = await getSupplierScorecards(restaurantId);
        const rows = data.rows.map((row) => ({
          supplierId: row.supplierId,
          supplierName: row.supplierName,
          totalSpendAud: row.totalSpendAud,
          spendSharePct: row.spendSharePct,
          invoiceCount: row.invoiceCount,
          ingredientCount: row.ingredientCount,
          averageAbsPriceChangePct: row.averageAbsPriceChangePct,
          priceIncreaseCount: row.priceIncreaseCount,
          healthScore: row.healthScore,
          risk: row.risk,
          lastInvoiceDate: row.lastInvoiceDate ?? "",
          topIngredients: row.topIngredients.join(" | "),
          actionMemoryStatus: row.memory?.status ?? "",
        }));
        log.done({ type, rows: rows.length });
        return createCsvResponse(csvFileName("supplier-scorecards"), rows);
      }

      case "action-memory": {
        const { restaurantId } = await requirePermission("reports:view");
        const rows = (await listActionMemories(restaurantId)).map((row) => ({
          id: row.id,
          kind: row.kind,
          memoryKey: row.memoryKey,
          title: row.title,
          entityId: row.entityId ?? "",
          entityName: row.entityName,
          status: row.status,
          impactAud: row.impactAud,
          occurrences: row.occurrences,
          firstSeenWeek: row.firstSeenWeek ?? "",
          lastSeenWeek: row.lastSeenWeek ?? "",
          note: row.note ?? "",
          updatedAt: row.updatedAt,
        }));
        log.done({ type, rows: rows.length });
        return createCsvResponse(csvFileName("action-memory"), rows);
      }

      case "hq-locations": {
        const { brandId, userId } = await requirePermission("reports:view");
        const data = await getHqOverview(userId, brandId);
        const rows = data.locations.map((row) => ({
          restaurantId: row.restaurantId,
          name: row.name,
          latestWeekStart: row.latestWeekStart ?? "",
          latestWeekEnd: row.latestWeekEnd ?? "",
          status: row.status,
          dataConfidence: row.dataConfidence ?? "",
          salesTotal: row.salesTotal,
          foodCostRealPct: row.foodCostRealPct ?? "",
          varianceAud: row.varianceAud,
          potentialSavingsAud: row.potentialSavingsAud,
          dciScore: row.dciScore ?? "",
        }));
        log.done({ type, rows: rows.length });
        return createCsvResponse(csvFileName("hq-locations"), rows);
      }

      case "hq-ingredients": {
        const { brandId, userId } = await requirePermission("reports:view");
        const data = await getHqOverview(userId, brandId);
        const rows = data.recurringIngredients.map((row) => ({
          ingredientId: row.ingredientId,
          ingredientName: row.ingredientName,
          branchCount: row.branchCount,
          totalLeakageAud: row.totalLeakageAud,
          dominantSignal: row.dominantSignal ?? "",
          lastSeenWeek: row.lastSeenWeek ?? "",
        }));
        log.done({ type, rows: rows.length });
        return createCsvResponse(csvFileName("hq-ingredients"), rows);
      }

      case "insight-rules": {
        const { restaurantId, brandId, userId } = await requirePermission("settings:write");
        const rows = (await getInsightRuleEvaluations({ restaurantId, brandId, userId })).map(
          (row) => ({
            id: row.id,
            name: row.name,
            metric: row.metric,
            scope: row.scope,
            severity: row.severity,
            threshold: row.threshold,
            minOccurrences: row.minOccurrences,
            isActive: row.isActive,
            matchCount: row.matchCount,
            topMatches: row.topMatches.map((match) => `${match.label}:${match.value}`).join(" | "),
            note: row.note ?? "",
            updatedAt: row.updatedAt,
          }),
        );
        log.done({ type, rows: rows.length });
        return createCsvResponse(csvFileName("insight-rules"), rows);
      }

      default:
        return NextResponse.json(
          {
            error:
              "Invalid export type. Use: data-health, engine-runs, report-runs, calibrations, reports, ingredient-intelligence, supplier-scorecards, action-memory, hq-locations, hq-ingredients, or insight-rules",
          },
          { status: 400 },
        );
    }
  } catch (error) {
    log.error("failed", error);
    return handleTenantError(error);
  }
}
