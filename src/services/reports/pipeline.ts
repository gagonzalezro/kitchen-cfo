// src/services/reports/pipeline.ts
// Kitchen CFO AI-v2 — Shared Report Generation Pipeline
//
// Single source of truth for the 5-step report pipeline.
// Used by both manual trigger (/api/reports/generate)
// and the weekly cron (/api/cron/weekly-reports).
//
// Responsibilities:
//   1. Guard against concurrent runs for the same restaurant+week
//   2. Create + update ReportRun for step-level observability
//   3. Fetch data (uses price snapshot on re-generation to prevent drift)
//   4. Run the deterministic domain engine
//   5. Persist WeeklyReport as DRAFT with immutable metricsJson + snapshotJson
//   6. Generate narratives via Claude API (non-fatal)
//   7. Send emails if requested (non-fatal)

import { prisma } from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";
import { getOptionalPrismaDelegate } from "@/lib/prisma-compat";
import { Prisma } from "@prisma/client";
import {
  calculateWeeklyMetrics,
  EngineGuardrailError,
} from "@/domain/engine/calculateWeeklyMetrics";
import { deriveInsights } from "@/domain/insights/derive";
import { fetchReportData } from "@/app/api/reports/_queries";
import {
  generateNarrative,
  getDefaultNarrativeMode,
  parseNarrativeMode,
  type NarrativeMode,
} from "@/services/llm/generateNarrative";
import { deliverReport } from "@/services/email/delivery-service";
import { resolveFlags } from "@/services/feature-flags/feature-flag-service";
import { buildReportActions } from "@/services/reports/report-artifacts";
import { buildReportHistoryContext } from "@/services/reports/report-history";
import {
  buildReportSnapshot,
  getPriceSnapshot,
  type PriceSnapshot,
} from "@/services/reports/report-snapshot";
import {
  buildFirstInsightFromMetrics,
  type FirstInsight,
} from "@/services/reports/report-first-insight";
import { resolveFoodCostBenchmark } from "@/domain/config/industryBenchmarks";
import {
  ensureChefActionsForReport,
  listChefActionsForReport,
  verifyPriorChefActions,
} from "@/services/chef-actions/chef-action-service";
import { pushChefBriefing } from "@/services/notifications/whatsapp";
import { assertAutomationAllowed } from "@/services/modules/module-access-service";

// Re-export so callers can catch it without importing from engine
export { EngineGuardrailError };

// ── Types ──────────────────────────────────────────────────────────────────

export interface PipelineInput {
  restaurantId: string;
  brandId: string;
  weekStart: string;  // YYYY-MM-DD
  weekEnd: string;    // YYYY-MM-DD
  sendEmail?: boolean;
  triggeredBy?: "manual" | "cron";
  requestId?: string | null;
}

export interface PipelineResult {
  reportId: string;
  status: string;
  narrativeStatus: string;
  narrativeError: string | null;
  dci: string;
  salesTotal: number;
  foodCostRealPct: number;
  varianceAud: number | null;
  recoverableMarginAud: number;
  potentialSavingsAud: number;
  firstInsight: FirstInsight | null;
}

/** Thrown when another run is already in progress for the same week. */
export class ConcurrentRunError extends Error {
  constructor() {
    super("Report generation already in progress. Please wait.");
    this.name = "ConcurrentRunError";
  }
}

/** Thrown when the report was already sent and cannot be regenerated. */
export class ReportAlreadySentError extends Error {
  public readonly reportId: string;
  constructor(reportId: string) {
    super("Report already sent for this week");
    this.name = "ReportAlreadySentError";
    this.reportId = reportId;
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────

function selectNarrativeMode(flags: Record<string, boolean>): NarrativeMode {
  const envMode = parseNarrativeMode(process.env.NARRATIVE_MODE);
  if (envMode) return envMode;
  if (flags["narrative.ollama"] === true) return "ollama";
  if (flags["narrative.claude"] === true) return "claude";
  return getDefaultNarrativeMode();
}

// ── Main Pipeline ──────────────────────────────────────────────────────────

export async function runReportPipeline(input: PipelineInput): Promise<PipelineResult> {
  const {
    restaurantId,
    brandId,
    weekStart,
    weekEnd,
    sendEmail = false,
    triggeredBy = "manual",
    requestId = null,
  } = input;

  const log = createRouteLogger(`pipeline/${restaurantId}/${weekStart}`, requestId);
  log.info("start", { triggeredBy });

  // Fail fast: no partial writes when automations are blocked for this restaurant.
  await assertAutomationAllowed(restaurantId, "FINANCIAL_CORE");

  const reportRun = getOptionalPrismaDelegate<{
    findFirst: (args: unknown) => Promise<{ id: string } | null>;
    create: (args: unknown) => Promise<{ id: string }>;
    update: (args: unknown) => Promise<unknown>;
  }>("reportRun", "Report run tracking");

  // ── Guard: block concurrent runs (same restaurant + week, RUNNING < 2 min) ──
  const activeRun = reportRun?.findFirst
    ? await reportRun.findFirst({
        where: {
          restaurantId,
          weekStart: new Date(weekStart),
          status: "RUNNING",
          startedAt: { gte: new Date(Date.now() - 2 * 60 * 1000) },
        },
        select: { id: true },
      })
    : null;
  if (activeRun) throw new ConcurrentRunError();

  // ── Create ReportRun for observability ──
  const run = reportRun?.create
    ? await reportRun.create({
        data: {
          restaurantId,
          weekStart: new Date(weekStart),
          triggeredBy,
          status: "RUNNING",
          step: "init",
        },
      })
    : null;

  async function step(name: string) {
    if (!run || !reportRun?.update) return;
    await reportRun.update({ where: { id: run.id }, data: { step: name } });
  }

  async function updateRun(data: Record<string, unknown>) {
    if (!run || !reportRun?.update) return;
    await reportRun.update({ where: { id: run.id }, data });
  }

  async function failRun(error: unknown, status: "FAILED_RETRYABLE" | "FAILED_FINAL") {
    if (!run || !reportRun?.update) return;
    // Only update if still RUNNING / METRICS_DONE (not already handled)
    await reportRun
      .update({
        where: {
          id: run.id,
          status: { in: ["RUNNING", "METRICS_DONE"] },
        },
        data: {
          status,
          error: error instanceof Error ? error.message : String(error),
          finishedAt: new Date(),
        },
      })
      .catch(() => undefined); // ignore if already updated
  }

  try {
    // ── Load existing report (for SENT guard + snapshot) ──
    const existing = await prisma.weeklyReport.findUnique({
      where: { restaurantId_weekStart: { restaurantId, weekStart: new Date(weekStart) } },
      select: { id: true, status: true, snapshotJson: true },
    });

    if (existing?.status === "SENT") {
      await updateRun({
        status: "FAILED_FINAL",
        error: "Report already sent",
        finishedAt: new Date(),
      });
      throw new ReportAlreadySentError(existing.id);
    }

    const { flags, disabledDetectors } = await resolveFlags(restaurantId);
    const shouldUseSnapshotPrices = flags["engine.snapshotPrices"] !== false;
    const narrativeMode = selectNarrativeMode(flags);
    const shouldIncludeChefFocus = flags["narrative.chefFocus"] !== false;

    // Use stored snapshot prices on re-generation only when the feature is enabled.
    const priceSnapshot: PriceSnapshot | undefined =
      shouldUseSnapshotPrices && existing?.snapshotJson
        ? getPriceSnapshot(existing.snapshotJson)
        : undefined;

    // ── Step 1: Fetch data ──
    await step("fetch_data");
    log.info("fetching data");

    const [engineInput, priorReports] = await Promise.all([
      fetchReportData(restaurantId, brandId, weekStart, weekEnd, priceSnapshot),
      prisma.weeklyReport.findMany({
        where: {
          restaurantId,
          weekStart: { lt: new Date(weekStart) },
          status: { in: ["GENERATED", "SENT"] },
        },
        orderBy: { weekStart: "desc" },
        take: 4,
        select: { id: true, metricsJson: true },
      }),
    ]);

    const { priorMetrics, priorWeeks, priorWeeksIngredientUsage } =
      buildReportHistoryContext(priorReports);

    if (priorWeeksIngredientUsage.length > 0) {
      engineInput.priorWeeksIngredientUsage = priorWeeksIngredientUsage;
    }

    if (disabledDetectors.size > 0) {
      engineInput.disabledDetectors = disabledDetectors;
    }

    // ── Step 2: Run domain engine (deterministic, zero I/O) ──
    await step("calculate_metrics");
    log.info("running engine");

    const metricsJson = calculateWeeklyMetrics(engineInput);
    const actionsJson = buildReportActions(
      metricsJson,
      deriveInsights(metricsJson, priorMetrics, priorWeeks),
    );

    // First Insight Engine — pure, non-fatal.
    // Bootstrap: first report ever → compare against the industry starting
    // reference so day-1 venues get INGREDIENT_INTELLIGENCE signal at LOW DCI
    // instead of waiting 2-4 weeks for anomaly/drift baselines.
    let firstInsight: FirstInsight | null = null;
    try {
      const isBootstrap = priorReports.length === 0;
      const benchmark = isBootstrap
        ? resolveFoodCostBenchmark(engineInput.restaurant.concept)
        : null;
      firstInsight = buildFirstInsightFromMetrics(metricsJson, priorMetrics, {
        isBootstrap,
        foodCostBenchmarkPct: benchmark?.benchmarkPct ?? null,
        foodCostBenchmarkLabel: benchmark?.label ?? null,
      });
    } catch (insightError) {
      log.error("firstInsightEngine failed (non-fatal)", insightError);
    }

    // Build snapshot only on first generation; preserve original on re-gen.
    const reportSnapshot = buildReportSnapshot(engineInput);
    const snapshotToStore: Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput =
      shouldUseSnapshotPrices
      ? priceSnapshot
        ? (existing!.snapshotJson as Prisma.InputJsonValue)
        : (reportSnapshot as unknown as Prisma.InputJsonValue)
      : Prisma.DbNull;

    await updateRun({ status: "METRICS_DONE", step: "persist_draft" });

    // ── Step 3: Persist DRAFT (atomic: check SENT again before writing) ──
    const upsertResult = await prisma.$transaction(async (tx) => {
      const current = await tx.weeklyReport.findUnique({
        where: { restaurantId_weekStart: { restaurantId, weekStart: new Date(weekStart) } },
        select: { id: true, status: true },
      });
      if (current?.status === "SENT") return { sentId: current.id };

      return {
        report: await tx.weeklyReport.upsert({
          where: { restaurantId_weekStart: { restaurantId, weekStart: new Date(weekStart) } },
          update: {
            metricsJson: metricsJson as object,
            actionsJson: actionsJson as object,
            snapshotJson: snapshotToStore,
            dataConfidence: metricsJson.dci,
            savingsEstimated: metricsJson.recoverableMarginAud ?? metricsJson.potentialSavingsAud,
            status: "DRAFT",
            narrativeStatus: "PENDING",
            narrativeError: null,
            narrativeOwner: null,
            narrativeChef: null,
            generatedAt: new Date(),
          },
          create: {
            restaurantId,
            weekStart: new Date(weekStart),
            weekEnd: new Date(weekEnd),
            metricsJson: metricsJson as object,
            actionsJson: actionsJson as object,
            snapshotJson: snapshotToStore,
            dataConfidence: metricsJson.dci,
            savingsEstimated: metricsJson.recoverableMarginAud ?? metricsJson.potentialSavingsAud,
            status: "DRAFT",
            narrativeStatus: "PENDING",
          },
        }),
      };
    });

    if ("sentId" in upsertResult) {
      await updateRun({
        status: "FAILED_FINAL",
        error: "Report already sent (race)",
        finishedAt: new Date(),
      });
      throw new ReportAlreadySentError(upsertResult.sentId!);
    }

    const report = upsertResult.report;

    // Link ReportRun → WeeklyReport
    await updateRun({ reportId: report.id, step: "generate_narratives" });

    // ── Chef Control Loop (non-fatal): materialize this week's checklist and
    // auto-verify last week's actions against the fresh ingredient spend. ──
    let priorReportIdForPush: string | null = null;
    try {
      await ensureChefActionsForReport({
        restaurantId,
        reportId: report.id,
        metrics: metricsJson,
      });
      const priorReport = priorMetrics ? priorReports[0] : null;
      if (priorReport && priorMetrics) {
        priorReportIdForPush = priorReport.id;
        const verification = await verifyPriorChefActions({
          restaurantId,
          priorReportId: priorReport.id,
          evaluatedReportId: report.id,
          priorMetrics,
          currentMetrics: metricsJson,
        });
        log.info("chef-actions-verified", { ...verification });
      }
    } catch (chefLoopError) {
      log.error("chef control loop failed (non-fatal)", chefLoopError);
    }

    // ── Step 4: Generate narratives (non-fatal) ──
    log.info("generating narratives");
    const narrativeCtx = { priorMetrics, priorWeeks };

    let narrativeOwner: string | null = null;
    let narrativeChef: string | null = null;

    try {
      narrativeOwner = await generateNarrative(metricsJson, "owner", narrativeCtx, {
        mode: narrativeMode,
      });

      narrativeChef = shouldIncludeChefFocus
        ? await generateNarrative(metricsJson, "chef", narrativeCtx, {
            mode: narrativeMode,
          })
        : narrativeOwner;

      await prisma.weeklyReport.update({
        where: { id: report.id },
        data: {
          narrativeOwner,
          narrativeChef,
          narrativeStatus: "GENERATED",
          narrativeError: null,
          status: "GENERATED",
        },
      });

      await updateRun({
        status: "NARRATIVE_DONE",
        step: sendEmail ? "send_email" : "done",
      });
    } catch (llmError) {
      log.error("narrative failed", llmError);

      await prisma.weeklyReport.update({
        where: { id: report.id },
        data: {
          status: "GENERATED",
          narrativeStatus: "FAILED",
          narrativeError:
            llmError instanceof Error
              ? llmError.message
              : "Narrative generation failed",
          narrativeOwner: null,
          narrativeChef: null,
        },
      });

      await updateRun({
          status: "FAILED_RETRYABLE",
          error: "Narrative generation failed",
          step: "narrative_failed",
          finishedAt: new Date(),
      });

      return {
        reportId: report.id,
        status: "GENERATED",
        narrativeStatus: "FAILED",
        narrativeError:
          llmError instanceof Error
            ? llmError.message
            : "Narrative generation failed",
        dci: metricsJson.dci,
        salesTotal: metricsJson.salesTotal,
        foodCostRealPct: metricsJson.foodCostRealPct,
        varianceAud: metricsJson.varianceAud,
        recoverableMarginAud: metricsJson.recoverableMarginAud ?? metricsJson.potentialSavingsAud,
        potentialSavingsAud: metricsJson.potentialSavingsAud,
        firstInsight,
      };
    }

    // ── Step 5: Deliver emails (durable per-recipient ledger, E04/P01) ──
    // deliverReport persists ACCEPTED/FAILED per recipient, skips recipients
    // already ACCEPTED, and marks SENT only when every intended recipient is
    // accepted. Partial failure keeps GENERATED for the delivery retry path
    // (retryPendingReportDeliveries) — never regenerates, never resends owner
    // when only the chef failed.
    if (sendEmail) {
      log.info("delivering emails");
      const delivery = await deliverReport({
        restaurantId,
        reportId: report.id,
        triggeredBy: `pipeline:${triggeredBy}`,
        includeChefFocus: shouldIncludeChefFocus,
      });
      if (!delivery.allAccepted) {
        const failures = delivery.results
          .filter((r) => r.status !== "ACCEPTED" && r.status !== "SKIPPED_ACCEPTED")
          .map((r) => `${r.channel}:${r.status}:${r.error ?? "unknown"}`)
          .join("; ");
        log.error("email delivery incomplete — report stays GENERATED", { failures });
        await updateRun({
          status: "FAILED_RETRYABLE",
          error: failures || "No recipients configured — report stays GENERATED",
          step: "send_email_failed",
        });
      } else {
        await updateRun({ step: "send_email" });
      }

      // ── Chef WhatsApp push (non-fatal, with the weekly send) ──
      try {
        const chefPhone = engineInput.restaurant.chefPhone ?? null;
        if (chefPhone) {
          const checklist = await listChefActionsForReport(report.id, restaurantId);
          const openActions = checklist
            .filter((a) => a.status === "PENDING" || a.status === "DONE")
            .map((a) => ({ title: a.title, owner: a.owner, dueDate: a.dueDate }));
const verifications = priorReportIdForPush
            ? (
                await prisma.chefAction.findMany({
                  where: {
                    weeklyReportId: priorReportIdForPush,
                    restaurantId,
                    verificationNote: { not: null },
                  },
                  select: { verificationNote: true, verifiedOutcome: true },
                  orderBy: { updatedAt: "desc" },
                  take: 3,
                })
              )
              .map((row) => ({
                note: row.verificationNote!,
                outcome: row.verifiedOutcome,
              }))
              .filter((v): v is { note: string; outcome: string } => Boolean(v.note))
              .map((v) => ({ note: v.note }))
            : [];
          if (openActions.length > 0 || verifications.length > 0) {
            const push = await pushChefBriefing({
              toPhone: chefPhone,
              restaurantName: engineInput.restaurant.name,
              weekLabel: `${weekStart}–${weekEnd}`,
              openActions,
              verifications,
            });
            log.info("chef-whatsapp-push", { sent: push.sent, reason: push.reason ?? null });
          }
        }
      } catch (pushError) {
        log.error("chef whatsapp push failed (non-fatal)", pushError);
      }
    }

    // ── Finalize ──
    const finalReport = await prisma.weeklyReport.findUniqueOrThrow({
      where: { id: report.id },
      select: { status: true },
    });

    await updateRun({ status: "DONE", step: "done", finishedAt: new Date() });

    log.done({ reportId: report.id, status: finalReport.status, dci: metricsJson.dci });

    return {
      reportId: report.id,
      status: finalReport.status,
      narrativeStatus: "GENERATED",
      narrativeError: null,
      dci: metricsJson.dci,
      salesTotal: metricsJson.salesTotal,
      foodCostRealPct: metricsJson.foodCostRealPct,
      varianceAud: metricsJson.varianceAud,
      recoverableMarginAud: metricsJson.recoverableMarginAud ?? metricsJson.potentialSavingsAud,
      potentialSavingsAud: metricsJson.potentialSavingsAud,
      firstInsight,
    };
  } catch (error) {
    if (error instanceof ConcurrentRunError || error instanceof ReportAlreadySentError) {
      throw error;
    }
    await failRun(error, "FAILED_FINAL");
    throw error;
  }
}
