// src/app/api/cron/weekly-reports/route.ts
// GET /api/cron/weekly-reports — Scheduled weekly report generation
//
// Called by Vercel Cron every Monday at 6am AEST.
// Finds all restaurants with sales data for the prior week,
// then processes restaurants with bounded concurrency.
//
// maxDuration is 300s (Vercel default) to handle concurrent restaurant pipelines.

import { timingSafeEqual } from "crypto";
import { mapConcurrent, mapConcurrentSettled } from "@/lib/map-concurrent";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";
import { resolveBrandId } from "@/lib/tenant";
import { getPriorWeekDates } from "@/domain/time/restaurant-week";
import { retryPendingReportDeliveries } from "@/services/email/delivery-service";
import { validateReportData } from "@/app/api/reports/_queries";
import {
  runReportPipeline,
  ConcurrentRunError,
  ReportAlreadySentError,
  EngineGuardrailError,
} from "@/services/reports/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const ELIGIBILITY_CONCURRENCY = 5;
const PIPELINE_CONCURRENCY = 3;

// E05: the completed week is computed PER RESTAURANT in its own timezone
// (Restaurant.timezone, Australia/Sydney default). The old global helper
// used the runtime's Date (UTC on Vercel) and could select the wrong week
// around midnight and across DST. The top-level response echoes the
// Sydney week; each result carries the week actually applied to it.

// ── Handler ─────────────────────────────────────────────────────────────────

export async function GET(request: NextRequest) {
  const log = createRouteLogger("/api/cron/weekly-reports", request);
  log.info("start");

  // ── Verify cron secret ──
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    log.error("CRON_SECRET not configured");
    return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
  }
  const authHeader = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${cronSecret}`);
  const actual = Buffer.from(authHeader);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date();
  const defaultWeek = getPriorWeekDates("Australia/Sydney", now);
  const { weekStart, weekEnd } = defaultWeek;

  try {
    // ── Find eligible restaurants ──
    // Eligible = has sales data for its own prior week AND no report yet (or DRAFT/FAILED)
    const restaurants = await prisma.restaurant.findMany({
      select: { id: true, name: true, timezone: true },
    });

    // Filter in parallel: check sales existence + no already-SENT report
    const eligibility = await mapConcurrent(
      restaurants, ELIGIBILITY_CONCURRENCY, async (r) => {
        const week = getPriorWeekDates(r.timezone ?? "Australia/Sydney", now);
        const validationErrors = await validateReportData(r.id, week.weekStart, week.weekEnd);
        if (validationErrors.length > 0) {
          return { restaurant: r, week, skip: true, reason: "no sales data" };
        }
        const existing = await prisma.weeklyReport.findUnique({
          where: {
            restaurantId_weekStart: { restaurantId: r.id, weekStart: new Date(week.weekStart) },
          },
          select: { status: true },
        });
        if (existing?.status === "SENT") {
          return { restaurant: r, week, skip: true, reason: "already SENT", retryDelivery: false };
        }
        if (existing?.status === "GENERATED") {
          // JOB-03: a failed delivery leaves GENERATED. Resume delivery only —
          // never regenerate the report and never resend accepted recipients.
          return { restaurant: r, week, skip: true, reason: "already GENERATED — delivery retry only", retryDelivery: true };
        }
        return { restaurant: r, week, skip: false, reason: null, retryDelivery: false };
      }
    );

    const eligible = eligibility.filter((e) => !e.skip);
    const skipped = eligibility
      .filter((e) => e.skip)
      .map((e) => ({ restaurant: e.restaurant.name, status: "skipped", reason: e.reason, weekStart: e.week.weekStart, weekEnd: e.week.weekEnd }));

    log.info("eligibility checked", {
      total: restaurants.length,
      eligible: eligible.length,
      skipped: skipped.length,
    });

    // ── Resume delivery for GENERATED reports FIRST (no regeneration, E04/JOB-03) ──
    // deliverReport revalidates FINANCIAL_CORE write access per report before
    // any send; accepted recipients are skipped, failed ones retried. Runs
    // even when no restaurant is eligible for fresh generation.
    const retryCandidates = eligibility.filter((e) => e.retryDelivery);
    const retryJobs = await mapConcurrentSettled(
      retryCandidates, PIPELINE_CONCURRENCY, async ({ restaurant }) => {
        const outcomes = await retryPendingReportDeliveries({ restaurantId: restaurant.id });
        return { restaurant: restaurant.name, outcomes };
      },
    );
    type RetryResultRow = {
      restaurant: string;
      status: string;
      reportId?: string;
      reason?: string;
      reports?: number;
      recipients?: string[];
    };
    const retryResults: RetryResultRow[] = retryJobs.flatMap((job, i): RetryResultRow[] => {
      const name = retryCandidates[i].restaurant.name;
      if (job.status === "fulfilled") {
        if (job.value.outcomes.length === 0) {
          return [{ restaurant: name, status: "delivery_retry", reason: "nothing pending", reports: 0 }];
        }
        return job.value.outcomes.map((o) => ({
          restaurant: name,
          reportId: o.reportId,
          status: o.allAccepted ? "delivered" : "delivery_pending",
          recipients: o.results.map((r) => `${r.channel}:${r.status}`),
        }));
      }
      const err = job.reason as Error;
      return [{ restaurant: name, status: "error", reason: `delivery retry failed: ${err?.message ?? "unknown"}` }];
    });

    if (eligible.length === 0) {
      log.done({ weekStart, weekEnd, eligible: 0, skipped: skipped.length });
      return NextResponse.json({ weekStart, weekEnd, results: [...skipped, ...retryResults] });
    }

    // ── Run pipelines with bounded concurrency ──
    // No session/module check here: runReportPipeline re-checks
    // FINANCIAL_CORE automation per restaurant (fail fast, no partial writes).
    const pipelineJobs = await mapConcurrentSettled(
      eligible, PIPELINE_CONCURRENCY, async ({ restaurant, week }) => {
        const brandId = await resolveBrandId(restaurant.id);
        const result = await runReportPipeline({
          restaurantId: restaurant.id,
          brandId,
          weekStart: week.weekStart,
          weekEnd: week.weekEnd,
          sendEmail: true,
          triggeredBy: "cron",
          requestId: request.headers.get("x-request-id"),
        });
        return { restaurant: restaurant.name, status: result.status, weekStart: week.weekStart, weekEnd: week.weekEnd };
      }
    );


    const results = [
      ...skipped,
      ...retryResults,
      ...pipelineJobs.map((job, i) => {
        const entry = eligible[i];
        const name = entry.restaurant.name;
        if (job.status === "fulfilled") {
          return job.value;
        }
        const err = job.reason as Error;
        const week = { weekStart: entry.week.weekStart, weekEnd: entry.week.weekEnd };
        if (err instanceof ConcurrentRunError) {
          return { restaurant: name, status: "skipped", reason: "concurrent run in progress", ...week };
        }
        if (err instanceof ReportAlreadySentError) {
          return { restaurant: name, status: "skipped", reason: "already sent", ...week };
        }
        if (err instanceof EngineGuardrailError) {
          return { restaurant: name, status: "error", reason: err.message, ...week };
        }
        return { restaurant: name, status: "error", reason: err?.message ?? "unknown error", ...week };
      }),
    ];

    log.done({ weekStart, weekEnd, total: results.length });
    return NextResponse.json({ weekStart, weekEnd, results });
  } catch (error) {
    log.error("cron failed", error);
    return NextResponse.json({ error: "Cron job failed" }, { status: 500 });
  }
}
