// src/app/api/reports/route.ts
// GET /api/reports — list historical reports (tenant-scoped)

import { Prisma } from "@prisma/client";
import { HISTORY_PAGE_SIZE, parsePage } from "@/lib/server-pagination";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { normalizeWeeklyMetrics } from "@/domain/weekly-metrics";

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const params = request.nextUrl.searchParams;
    const paged = params.has("page");
    const page = parsePage(params.get("page"));
    const rawLimit = params.get("limit");
    const limit = rawLimit && /^\d+$/.test(rawLimit) ? Number(rawLimit) : undefined;
    if ((paged && !page) || (rawLimit !== null && (!limit || limit > 100))) {
      return NextResponse.json({ error: "Invalid pagination" }, { status: 400 });
    }
    const reportSelect = {
      id: true, weekStart: true, weekEnd: true, status: true, narrativeStatus: true,
      dataConfidence: true, savingsEstimated: true, generatedAt: true, metricsJson: true,
    } as const;
    let summary: { total: number; totalSavings: number; counts: Record<string, number>; latestId: string | null } | null = null;
    let orderedIds: string[] | null = null;
    const dashboard = params.get("view") === "dashboard";
    let filteredTotal = 0;
    if (paged && page) {
      const columns: Record<string, string> = {
        week: '"weekStart"', status: '"status"::text',
        dci: `CASE "dataConfidence"::text WHEN 'LOW' THEN 1 WHEN 'MEDIUM' THEN 2 WHEN 'HIGH' THEN 3 ELSE 0 END`,
        savings: '"savingsEstimated"', generated: '"generatedAt"',
      };
      const sort = params.get("sort") ?? "week";
      const direction = params.get("direction") ?? "desc";
      const filter = params.get("status") ?? "all";
      const search = (params.get("search") ?? "").trim().toLowerCase();
      if (!Object.hasOwn(columns, sort) || !["asc", "desc"].includes(direction) ||
          !["all", "GENERATED", "SENT", "FAILED"].includes(filter) || search.length > 200) {
        return NextResponse.json({ error: "Invalid filter or sort" }, { status: 400 });
      }
      const where = Prisma.sql`"restaurantId" = ${restaurantId}
        AND (${filter} = 'all' OR "status"::text = ${filter})
        AND (${search} = '' OR POSITION(${search} IN LOWER(
          to_char("weekStart", 'FMDD/FMMM/YYYY') || ' ' || to_char("weekEnd", 'FMDD/FMMM/YYYY') || ' ' || "status"::text || ' ' || "dataConfidence"::text
        )) > 0)`;
      const [ids, count, totals, counts, latest] = await Promise.all([
        prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`SELECT "id" FROM "WeeklyReport" WHERE ${where}
          ORDER BY ${Prisma.raw(columns[sort])} ${Prisma.raw(direction.toUpperCase())}, "id" DESC
          LIMIT ${HISTORY_PAGE_SIZE} OFFSET ${(page - 1) * HISTORY_PAGE_SIZE}`),
        prisma.$queryRaw<Array<{ count: bigint }>>(Prisma.sql`SELECT COUNT(*) AS count FROM "WeeklyReport" WHERE ${where}`),
        prisma.weeklyReport.aggregate({ where: { restaurantId }, _count: { _all: true }, _sum: { savingsEstimated: true } }),
        prisma.weeklyReport.groupBy({ by: ["status"], where: { restaurantId }, _count: { _all: true } }),
        prisma.weeklyReport.findFirst({ where: { restaurantId }, orderBy: [{ weekStart: "desc" }, { id: "desc" }], select: { id: true } }),
      ]);
      orderedIds = ids.map((item) => item.id);
      filteredTotal = Number(count[0].count);
      summary = { total: totals._count._all, totalSavings: totals._sum.savingsEstimated?.toNumber() ?? 0,
        counts: Object.fromEntries(counts.map((item) => [item.status, item._count._all])), latestId: latest?.id ?? null };
    }
    if (dashboard && !paged) {
      const [latest, metricRows] = await Promise.all([
        prisma.weeklyReport.findFirst({ where: { restaurantId }, orderBy: [{ weekStart: "desc" }, { id: "desc" }], select: { id: true } }),
        prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`SELECT "id" FROM "WeeklyReport"
          WHERE "restaurantId" = ${restaurantId} AND (
            "metricsJson"->>'salesTotal' IS NOT NULL OR "metricsJson"->>'foodCostRealPct' IS NOT NULL OR
            "metricsJson"->>'varianceAud' IS NOT NULL OR "metricsJson"->>'recipeCoveragePct' IS NOT NULL)
          ORDER BY "weekStart" DESC, "id" DESC LIMIT 8`),
      ]);
      orderedIds = [...new Set([...(latest ? [latest.id] : []), ...metricRows.map((row) => row.id)])];
    }
    const fetchIds = orderedIds && summary?.latestId ? [...new Set([...orderedIds, summary.latestId])] : orderedIds;
    const reports = await prisma.weeklyReport.findMany({
      take: paged || dashboard ? undefined : limit,
      where: { restaurantId, ...(fetchIds ? { id: { in: fetchIds } } : {}) },
      select: reportSelect,
      orderBy: [{ weekStart: "desc" }, { id: "desc" }],
    });

    const feedbackStats = reports.length
      ? await prisma.reportFeedback.groupBy({
          by: ["weeklyReportId"],
          where: {
            weeklyReportId: {
              in: reports.map((report) => report.id),
            },
          },
          _count: { _all: true },
          _avg: { accuracyRating: true },
        })
      : [];

    const feedbackStatsByReportId = new Map(
      feedbackStats.map((item) => [item.weeklyReportId, item]),
    );

    const normalized = reports.map((report) => {
        // metricsJson is null for reports that failed before the engine ran
        const metrics = report.metricsJson
          ? (normalizeWeeklyMetrics(report.metricsJson) as WeeklyMetricsJSON)
          : null;
        const feedback = feedbackStatsByReportId.get(report.id);

        return {
          id: report.id,
          weekStart: report.weekStart,
          weekEnd: report.weekEnd,
          status: report.status,
          narrativeStatus: report.narrativeStatus,
          dataConfidence: report.dataConfidence,
          savingsEstimated: report.savingsEstimated,
          generatedAt: report.generatedAt,
          dciScore: metrics?.dciScore ?? null,
          salesTotal: metrics?.salesTotal ?? null,
          salesDaysCount: metrics?.salesDaysCount ?? null,
          foodCostRealPct: metrics?.foodCostRealPct ?? null,
          varianceAud: metrics?.varianceAud ?? null,
          recipeCoveragePct: metrics?.recipeCoveragePct ?? null,
          foodCostTargetPct: metrics?.foodCostTargetPct ?? null,
          feedbackCount: feedback?._count._all ?? 0,
          feedbackAverage: feedback?._avg.accuracyRating ?? null,
        };
      });
    if (orderedIds && summary) {
      const byId = new Map(normalized.map((report) => [report.id, report]));
      return NextResponse.json({ items: orderedIds.map((id) => byId.get(id)).filter(Boolean), totalItems: filteredTotal, summary: { ...summary, latest: summary.latestId ? byId.get(summary.latestId) ?? null : null } });
    }
    return NextResponse.json(normalized);
  } catch (error) {
    return handleTenantError(error);
  }
}
