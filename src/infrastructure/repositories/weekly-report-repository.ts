// src/infrastructure/repositories/weekly-report-repository.ts
// Thin Prisma wrappers for WeeklyReport — consolidates repeated query patterns.
// Does NOT duplicate fetchReportData in _queries.ts (pipeline data stays there).

import { prisma } from "@/lib/db";
import type { ReportStatus } from "@prisma/client";
import { getOptionalPrismaDelegate } from "@/lib/prisma-compat";

type RunHistoryRow = {
  id: string;
  weekStart: Date;
  triggeredBy: string;
  status: string;
  step: string | null;
  error: string | null;
  startedAt: Date;
  finishedAt: Date | null;
  reportId: string | null;
};

export const weeklyReportRepository = {
  /** Latest generated or sent report for a restaurant. */
  findLatest(restaurantId: string) {
    return prisma.weeklyReport.findFirst({
      where: {
        restaurantId,
        status: { in: ["GENERATED", "SENT"] },
      },
      orderBy: { weekStart: "desc" },
      select: {
        id: true,
        weekStart: true,
        weekEnd: true,
        status: true,
        narrativeStatus: true,
        dataConfidence: true,
        metricsJson: true,
        generatedAt: true,
      },
    });
  },

  /** List reports for a restaurant, newest first. */
  listByRestaurant(
    restaurantId: string,
    opts: { take?: number; status?: ReportStatus[] } = {}
  ) {
    return prisma.weeklyReport.findMany({
      where: {
        restaurantId,
        ...(opts.status ? { status: { in: opts.status } } : {}),
      },
      orderBy: { weekStart: "desc" },
      ...(opts.take ? { take: opts.take } : {}),
    });
  },

  /** Find by exact week start — used for idempotency checks. */
  findByWeek(restaurantId: string, weekStart: Date) {
    return prisma.weeklyReport.findUnique({
      where: { restaurantId_weekStart: { restaurantId, weekStart } },
      select: { id: true, status: true, snapshotJson: true },
    });
  },

  /** Recent runs for a restaurant (for engine health panel). */
  listRunHistory(restaurantId: string, take = 20) {
    const reportRun = getOptionalPrismaDelegate<{
      findMany: (args: unknown) => Promise<RunHistoryRow[]>;
    }>("reportRun", "Engine health");

    if (!reportRun?.findMany) {
      return Promise.resolve([]);
    }

    return reportRun.findMany({
      where: { restaurantId },
      orderBy: { startedAt: "desc" },
      take,
      select: {
        id: true,
        weekStart: true,
        triggeredBy: true,
        status: true,
        step: true,
        error: true,
        startedAt: true,
        finishedAt: true,
        reportId: true,
      },
    });
  },
};
