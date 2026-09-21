// src/app/api/cron/weekly-reports/route.ts
// GET /api/cron/weekly-reports — Scheduled weekly report generation
//
// Called by Vercel Cron every Monday at 6am AEST.
// Finds all restaurants with sales data for the prior week,
// then runs them IN PARALLEL via Promise.allSettled — no serial loop.
//
// maxDuration is 300s (Vercel default) to handle concurrent restaurant pipelines.

import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";
import { resolveBrandId } from "@/lib/tenant";
import { validateReportData } from "@/app/api/reports/_queries";
import {
  runReportPipeline,
  ConcurrentRunError,
  ReportAlreadySentError,
  EngineGuardrailError,
} from "@/services/reports/pipeline";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// ── Week date helpers ───────────────────────────────────────────────────────

function getPriorWeekDates(): { weekStart: string; weekEnd: string } {
  const now = new Date();
  const dayOfWeek = now.getDay(); // 0=Sun, 1=Mon, …
  // Go back to the Monday that started the most recently completed week.
  // Sun(0)→6, Mon(1)→7, Tue(2)→8, ..., Sat(6)→12
  const daysBack = dayOfWeek === 0 ? 6 : dayOfWeek + 6;
  const weekStart = new Date(now);
  weekStart.setDate(now.getDate() - daysBack);
  weekStart.setHours(0, 0, 0, 0);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekStart.getDate() + 6);
  return {
    weekStart: weekStart.toISOString().split("T")[0],
    weekEnd: weekEnd.toISOString().split("T")[0],
  };
}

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

  const { weekStart, weekEnd } = getPriorWeekDates();

  try {
    // ── Find eligible restaurants ──
    // Eligible = has sales data for this week AND no report yet (or DRAFT/FAILED)
    const restaurants = await prisma.restaurant.findMany({
      select: { id: true, name: true },
    });

    // Filter in parallel: check sales existence + no already-SENT report
    const eligibility = await Promise.all(
      restaurants.map(async (r) => {
        const validationErrors = await validateReportData(r.id, weekStart, weekEnd);
        if (validationErrors.length > 0) {
          return { restaurant: r, skip: true, reason: "no sales data" };
        }
        const existing = await prisma.weeklyReport.findUnique({
          where: {
            restaurantId_weekStart: { restaurantId: r.id, weekStart: new Date(weekStart) },
          },
          select: { status: true },
        });
        if (existing?.status === "SENT" || existing?.status === "GENERATED") {
          return { restaurant: r, skip: true, reason: `already ${existing.status}` };
        }
        return { restaurant: r, skip: false, reason: null };
      })
    );

    const eligible = eligibility.filter((e) => !e.skip).map((e) => e.restaurant);
    const skipped = eligibility
      .filter((e) => e.skip)
      .map((e) => ({ restaurant: e.restaurant.name, status: "skipped", reason: e.reason }));

    log.info("eligibility checked", {
      total: restaurants.length,
      eligible: eligible.length,
      skipped: skipped.length,
    });

    if (eligible.length === 0) {
      log.done({ weekStart, weekEnd, eligible: 0, skipped: skipped.length });
      return NextResponse.json({ weekStart, weekEnd, results: skipped });
    }

    // ── Run pipeline for all eligible restaurants IN PARALLEL ──
    // No session/module check here: runReportPipeline re-checks
    // FINANCIAL_CORE automation per restaurant (fail fast, no partial writes).
    const pipelineJobs = await Promise.allSettled(
      eligible.map(async (restaurant) => {
        const brandId = await resolveBrandId(restaurant.id);
        const result = await runReportPipeline({
          restaurantId: restaurant.id,
          brandId,
          weekStart,
          weekEnd,
          sendEmail: true,
          triggeredBy: "cron",
          requestId: request.headers.get("x-request-id"),
        });
        return { restaurant: restaurant.name, status: result.status };
      })
    );

    const results = [
      ...skipped,
      ...pipelineJobs.map((job, i) => {
        const name = eligible[i].name;
        if (job.status === "fulfilled") {
          return job.value;
        }
        const err = job.reason as Error;
        if (err instanceof ConcurrentRunError) {
          return { restaurant: name, status: "skipped", reason: "concurrent run in progress" };
        }
        if (err instanceof ReportAlreadySentError) {
          return { restaurant: name, status: "skipped", reason: "already sent" };
        }
        if (err instanceof EngineGuardrailError) {
          return { restaurant: name, status: "error", reason: err.message };
        }
        return { restaurant: name, status: "error", reason: err?.message ?? "unknown error" };
      }),
    ];

    log.done({ weekStart, weekEnd, total: results.length });
    return NextResponse.json({ weekStart, weekEnd, results });
  } catch (error) {
    log.error("cron failed", error);
    return NextResponse.json({ error: "Cron job failed" }, { status: 500 });
  }
}
