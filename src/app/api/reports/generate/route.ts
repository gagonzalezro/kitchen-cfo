// src/app/api/reports/generate/route.ts
// POST /api/reports/generate — Manual weekly report trigger
//
// Validates request, resolves tenant, and delegates to the shared
// runReportPipeline service. Response shape is unchanged (backward-compatible).

import { NextRequest, NextResponse } from "next/server";
import { createRouteLogger } from "@/lib/logger";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { GenerateReportSchema } from "@/domain/schemas/reports";
import { validateReportReadiness } from "@/application/usecases/reports/validate-report-readiness";
import {
  runReportPipeline,
  ConcurrentRunError,
  ReportAlreadySentError,
  EngineGuardrailError,
} from "@/services/reports/pipeline";

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/reports/generate", request);
  try {
    log.info("start");

    // ── Auth + tenant ──
    const { restaurantId, brandId } = await requirePermission("reports:generate");

    // ── Validate input ──
    const body = await request.json();
    const parsed = GenerateReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const { weekStart, weekEnd, sendEmail } = parsed.data;

    // ── Ensure sales data exists before entering the pipeline ──
    const readiness = await validateReportReadiness(
      restaurantId,
      brandId,
      weekStart,
      weekEnd,
    );
    if (!readiness.canGenerate) {
      return NextResponse.json(
        {
          error: "Report is not ready for generation",
          errors: readiness.errors,
          warnings: readiness.warnings,
          readiness: {
            salesDaysCount: readiness.salesDaysCount,
            purchaseCoverage: readiness.purchaseCoverage,
            recipeCoveragePct: readiness.recipeCoveragePct,
            dciEstimate: readiness.dciEstimate,
          },
        },
        { status: 400 }
      );
    }

    // ── Delegate to shared pipeline (handles idempotency, ReportRun, snapshot) ──
    const result = await runReportPipeline({
      restaurantId,
      brandId,
      weekStart,
      weekEnd,
      sendEmail,
      triggeredBy: "manual",
      requestId: request.headers.get("x-request-id"),
    });

    log.done({ reportId: result.reportId, status: result.status, dci: result.dci });

    const httpStatus = result.status === "FAILED" ? 207 : 201;
    return NextResponse.json(result, { status: httpStatus });
  } catch (error) {
    if (error instanceof ConcurrentRunError) {
      return NextResponse.json({ error: error.message }, { status: 429 });
    }
    if (error instanceof ReportAlreadySentError) {
      return NextResponse.json(
        { error: "Report already sent for this week", reportId: error.reportId },
        { status: 409 }
      );
    }
    if (error instanceof EngineGuardrailError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 400 });
    }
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
