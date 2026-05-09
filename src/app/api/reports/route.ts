// src/app/api/reports/route.ts
// GET /api/reports — list historical reports (tenant-scoped)

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { normalizeWeeklyMetrics } from "@/domain/weekly-metrics";

export async function GET() {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const reports = await prisma.weeklyReport.findMany({
      where: { restaurantId },
      select: {
        id: true,
        weekStart: true,
        weekEnd: true,
        status: true,
        narrativeStatus: true,
        dataConfidence: true,
        savingsEstimated: true,
        generatedAt: true,
        metricsJson: true,
      },
      orderBy: { weekStart: "desc" },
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

    return NextResponse.json(
      reports.map((report) => {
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
      }),
    );
  } catch (error) {
    return handleTenantError(error);
  }
}
