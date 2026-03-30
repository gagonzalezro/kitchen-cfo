// src/services/admin/engine-health.ts
// Shared report engine health service for dashboard and CSV export.

import { weeklyReportRepository } from "@/infrastructure/repositories/weekly-report-repository";

export interface RunSummary {
  id: string;
  weekStart: string;
  triggeredBy: string;
  status: string;
  step: string | null;
  error: string | null;
  startedAt: string;
  finishedAt: string | null;
  reportId: string | null;
  durationMs: number | null;
}

export interface EngineHealthResult {
  successRate7d: number;
  totalRuns: number;
  failedRuns: number;
  lastRunAt: string | null;
  lastRunStatus: string | null;
  recentRuns: RunSummary[];
}

export async function getEngineHealth(
  restaurantId: string,
  take = 20,
): Promise<EngineHealthResult> {
  const runs = await weeklyReportRepository.listRunHistory(restaurantId, take);
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const runs7d = runs.filter((run) => new Date(run.startedAt).getTime() >= cutoff);
  const done7d = runs7d.filter((run) => run.status === "DONE").length;

  const recentRuns: RunSummary[] = runs.map((run) => ({
    id: run.id,
    weekStart: run.weekStart.toISOString().slice(0, 10),
    triggeredBy: run.triggeredBy,
    status: run.status,
    step: run.step,
    error: run.error ?? null,
    startedAt: run.startedAt.toISOString(),
    finishedAt: run.finishedAt?.toISOString() ?? null,
    reportId: run.reportId ?? null,
    durationMs: run.finishedAt
      ? new Date(run.finishedAt).getTime() - new Date(run.startedAt).getTime()
      : null,
  }));

  return {
    successRate7d:
      runs7d.length > 0 ? Math.round((done7d / runs7d.length) * 100) : 100,
    totalRuns: runs.length,
    failedRuns: runs.filter((run) =>
      run.status === "FAILED_FINAL" || run.status === "FAILED_RETRYABLE",
    ).length,
    lastRunAt: recentRuns[0]?.startedAt ?? null,
    lastRunStatus: recentRuns[0]?.status ?? null,
    recentRuns,
  };
}
