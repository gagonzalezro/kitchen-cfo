// src/app/api/reports/route.ts
// GET /api/reports — list historical reports (tenant-scoped)

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import type { WeeklyMetricsJSON } from "@/domain/types";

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
        const metrics = report.metricsJson as unknown as WeeklyMetricsJSON;
        const feedback = feedbackStatsByReportId.get(report.id);

        return {
          id: report.id,
          weekStart: report.weekStart,
          weekEnd: report.weekEnd,
          status: report.status,
          dataConfidence: report.dataConfidence,
          savingsEstimated: report.savingsEstimated,
          generatedAt: report.generatedAt,
          dciScore: metrics.dciScore,
          salesTotal: metrics.salesTotal,
          salesDaysCount: metrics.salesDaysCount,
          foodCostRealPct: metrics.foodCostRealPct,
          varianceAud: metrics.varianceAud,
          recipeCoveragePct: metrics.recipeCoveragePct,
          feedbackCount: feedback?._count._all ?? 0,
          feedbackAverage: feedback?._avg.accuracyRating ?? null,
        };
      }),
    );
  } catch (error) {
    return handleTenantError(error);
  }
}
