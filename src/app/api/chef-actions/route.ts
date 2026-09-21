// src/app/api/chef-actions/route.ts
// Chef Control Loop checklist API.
// GET  /api/chef-actions?reportId=… → checklist for a report (tenant-scoped)
// POST /api/chef-actions { reportId } → idempotent backfill from metricsJson

import { NextRequest, NextResponse } from "next/server";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { createRouteLogger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import {
  ensureChefActionsForReport,
  listChefActionsForReport,
} from "@/services/chef-actions/chef-action-service";
import type { WeeklyMetricsJSON } from "@/domain/types";

export async function GET(request: NextRequest) {
  const log = createRouteLogger("/api/chef-actions", request);
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const reportId = request.nextUrl.searchParams.get("reportId");
    if (!reportId) {
      return NextResponse.json({ error: "Missing reportId" }, { status: 400 });
    }
    const actions = await listChefActionsForReport(reportId, restaurantId);
    return NextResponse.json({ actions });
  } catch (error) {
    log.error("failed", error);
    if (error instanceof Error && error.name === "ChefActionNotFoundError") {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }
    if (error instanceof Error && error.name !== "TenantError") {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/chef-actions", request);
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const body = (await request.json().catch(() => ({}))) as { reportId?: string };
    if (!body.reportId) {
      return NextResponse.json({ error: "Missing reportId" }, { status: 400 });
    }

    const report = await prisma.weeklyReport.findFirst({
      where: { id: body.reportId, restaurantId },
      select: { id: true, metricsJson: true },
    });
    if (!report) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    const metrics = report.metricsJson as unknown as WeeklyMetricsJSON;
    if (!Array.isArray(metrics?.suggestedChefActions)) {
      return NextResponse.json(
        { error: "Report has no chef actions to materialize" },
        { status: 422 },
      );
    }

    const result = await ensureChefActionsForReport({
      restaurantId,
      reportId: report.id,
      metrics,
    });
    log.done({ reportId: report.id, ...result });
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    log.error("failed", error);
    if (error instanceof Error && error.name !== "TenantError") {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return handleTenantError(error);
  }
}
