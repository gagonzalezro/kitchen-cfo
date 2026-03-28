// src/app/api/reports/generate/route.ts
// POST /api/reports/generate — Full weekly report pipeline
// Manual trigger only (no cron in V1 — frozen decision D9).

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { GenerateReportSchema } from "@/domain/schemas/reports";
import {
  calculateWeeklyMetrics,
  EngineGuardrailError,
} from "@/domain/engine/calculateWeeklyMetrics";
import { fetchReportData, validateReportData } from "@/app/api/reports/_queries";
import { generateNarrative } from "@/services/llm/generateNarrative";
import { sendOwnerReport, sendChefReport } from "@/services/email/sendReport";
import type { WeeklyMetricsJSON } from "@/domain/types";

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/reports/generate", request);
  try {
    log.info("start");
    // ── Step 1: Auth ──
    const { restaurantId } = await requireTenantRestaurantId();

    const body = await request.json();
    const parsed = GenerateReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { weekStart, weekEnd, sendEmail } = parsed.data;

    // ── Step 1b: Cooldown — prevent rapid-fire LLM calls ──
    const recentReport = await prisma.weeklyReport.findFirst({
      where: {
        restaurantId,
        generatedAt: { gte: new Date(Date.now() - 60_000) },
      },
      select: { id: true },
    });
    if (recentReport) {
      return NextResponse.json(
        { error: "A report was generated recently. Please wait before generating another." },
        { status: 429 }
      );
    }

    // ── Step 2: Check for existing SENT report ──
    const existing = await prisma.weeklyReport.findUnique({
      where: {
        restaurantId_weekStart: {
          restaurantId,
          weekStart: new Date(weekStart),
        },
      },
    });

    if (existing?.status === "SENT") {
      return NextResponse.json(
        { error: "Report already sent for this week", reportId: existing.id },
        { status: 409 }
      );
    }

    // Guard: if a DRAFT/GENERATED/FAILED report was just created by a concurrent
    // request (race from double-click), reuse it instead of hitting a unique constraint.
    // The upsert in Step 6 handles the actual write safely.

    // ── Step 3: Validate data exists ──
    const validationErrors = await validateReportData(
      restaurantId,
      weekStart,
      weekEnd
    );
    if (validationErrors.length > 0) {
      return NextResponse.json(
        {
          error: "Missing data for report generation",
          errors: validationErrors,
        },
        { status: 400 }
      );
    }

    // ── Step 4: Fetch all data + prior reports for trend context ──
    const [engineInput, priorReports] = await Promise.all([
      fetchReportData(restaurantId, weekStart, weekEnd),
      prisma.weeklyReport.findMany({
        where: {
          restaurantId,
          weekStart: { lt: new Date(weekStart) },
          status: { in: ["GENERATED", "SENT"] },
        },
        orderBy: { weekStart: "desc" },
        take: 4,
        select: { metricsJson: true },
      }),
    ]);

    const priorMetrics = priorReports[0]?.metricsJson
      ? (priorReports[0].metricsJson as unknown as WeeklyMetricsJSON)
      : null;

    // Build priorWeeksIngredientUsage from prior reports' ingredientBreakdown
    // for recipe drift detection (needs 3+ weeks of per-ingredient expected vs actual)
    const priorWeeksIngredientUsage: Map<string, { expectedQty: number; actualQty: number }>[] = [];
    for (const pr of priorReports) {
      const m = pr.metricsJson as unknown as WeeklyMetricsJSON;
      if (m?.ingredientBreakdown) {
        const weekMap = new Map<string, { expectedQty: number; actualQty: number }>();
        for (const ib of m.ingredientBreakdown) {
          weekMap.set(ib.ingredientId, {
            expectedQty: ib.theoreticalConsumptionAP,
            actualQty: ib.actualPurchasedAP,
          });
        }
        priorWeeksIngredientUsage.push(weekMap);
      }
    }
    if (priorWeeksIngredientUsage.length > 0) {
      engineInput.priorWeeksIngredientUsage = priorWeeksIngredientUsage;
    }

    // ── Step 5: Run Domain Engine (DETERMINISTIC, ZERO LLM) ──
    let metricsJson: WeeklyMetricsJSON;
    try {
      metricsJson = calculateWeeklyMetrics(engineInput);
    } catch (err) {
      if (err instanceof EngineGuardrailError) {
        return NextResponse.json(
          { error: err.message, code: err.code },
          { status: 400 }
        );
      }
      throw err;
    }

    // ── Step 6: Persist as DRAFT (metrics are immutable from here) ──
    // Wrap in transaction: re-check SENT status atomically before writing to prevent
    // a concurrent request from overwriting a SENT report's immutable metricsJson.
    const upsertResult = await prisma.$transaction(async (tx) => {
      const current = await tx.weeklyReport.findUnique({
        where: {
          restaurantId_weekStart: { restaurantId, weekStart: new Date(weekStart) },
        },
        select: { id: true, status: true },
      });
      if (current?.status === "SENT") return { sentId: current.id };

      return {
        report: await tx.weeklyReport.upsert({
          where: {
            restaurantId_weekStart: {
              restaurantId,
              weekStart: new Date(weekStart),
            },
          },
          update: {
            metricsJson: metricsJson as object,
            dataConfidence: metricsJson.dci,
            savingsEstimated: metricsJson.potentialSavingsAud,
            status: "DRAFT",
            generatedAt: new Date(),
          },
          create: {
            restaurantId,
            weekStart: new Date(weekStart),
            weekEnd: new Date(weekEnd),
            metricsJson: metricsJson as object,
            dataConfidence: metricsJson.dci,
            savingsEstimated: metricsJson.potentialSavingsAud,
            status: "DRAFT",
          },
        }),
      };
    });

    if ("sentId" in upsertResult) {
      return NextResponse.json(
        { error: "Report already sent for this week", reportId: upsertResult.sentId },
        { status: 409 }
      );
    }

    const report = upsertResult.report;

    // ── Step 7: Generate narratives (Claude API — non-fatal) ──
    const priorWeeks = priorReports.slice(1).map(
      (r) => r.metricsJson as unknown as WeeklyMetricsJSON,
    );
    const narrativeCtx = { priorMetrics, priorWeeks };

    let narrativeOwner: string | null = null;
    let narrativeChef: string | null = null;

    try {
      [narrativeOwner, narrativeChef] = await Promise.all([
        generateNarrative(metricsJson, "owner", narrativeCtx),
        generateNarrative(metricsJson, "chef", narrativeCtx),
      ]);

      await prisma.weeklyReport.update({
        where: { id: report.id },
        data: { narrativeOwner, narrativeChef, status: "GENERATED" },
      });
    } catch (llmError) {
      console.error("Claude API narrative generation failed:", llmError);

      await prisma.weeklyReport.update({
        where: { id: report.id },
        data: {
          status: "FAILED",
          narrativeOwner: "[Narrative generation failed. Metrics are still valid.]",
          narrativeChef: "[Narrative generation failed. Metrics are still valid.]",
        },
      });

      return NextResponse.json(
        {
          reportId: report.id,
          status: "FAILED",
          dci: metricsJson.dci,
          error: "Narrative generation failed. Report saved with metrics only.",
        },
        { status: 207 }
      );
    }

    // ── Step 8: Send emails (optional) ──
    if (sendEmail) {
      try {
        const { restaurant } = engineInput;
        const ownerNarrative = narrativeOwner ?? "";
        const chefNarrative = narrativeChef ?? "";

        await Promise.all([
          restaurant.ownerEmail
            ? sendOwnerReport(metricsJson, ownerNarrative, restaurant.ownerEmail, report.id)
            : Promise.resolve(),
          restaurant.chefEmail
            ? sendChefReport(metricsJson, chefNarrative, restaurant.chefEmail, report.id)
            : Promise.resolve(),
        ]);

        await prisma.weeklyReport.update({
          where: { id: report.id },
          data: { status: "SENT" },
        });
      } catch (emailError) {
        console.error("Email delivery failed:", emailError);
        // Report stays GENERATED — don't lose narratives on email failure
      }
    }

    const finalReport = await prisma.weeklyReport.findUniqueOrThrow({
      where: { id: report.id },
    });

    log.done({ reportId: finalReport.id, status: finalReport.status, dci: metricsJson.dci, engineMode: metricsJson.engineMode });

    return NextResponse.json(
      {
        reportId: finalReport.id,
        status: finalReport.status,
        dci: metricsJson.dci,
        weekStart,
        weekEnd,
        salesTotal: metricsJson.salesTotal,
        foodCostRealPct: metricsJson.foodCostRealPct,
        varianceAud: metricsJson.varianceAud,
        potentialSavingsAud: metricsJson.potentialSavingsAud,
      },
      { status: 201 }
    );
  } catch (error) {
    log.error("failed", error);
    try {
      return handleTenantError(error);
    } catch {
      return NextResponse.json(
        { error: "Internal server error during report generation" },
        { status: 500 }
      );
    }
  }
}
