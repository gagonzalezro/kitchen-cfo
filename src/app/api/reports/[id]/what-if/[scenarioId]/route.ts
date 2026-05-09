import { NextRequest, NextResponse } from "next/server";
import { createRouteLogger } from "@/lib/logger";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { SaveWhatIfScenarioSchema } from "@/domain/schemas/what-if";
import {
  WhatIfNotFoundError,
  buildWhatIfProjection,
  deleteWhatIfScenario,
  loadWhatIfReportContext,
  updateWhatIfScenario,
} from "@/services/what-if/what-if-service";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; scenarioId: string }> },
) {
  const log = createRouteLogger("/api/reports/[id]/what-if/[scenarioId]", request);
  log.info("start");

  try {
    const { restaurantId, brandId } = await requirePermission("reports:view");
    const { id, scenarioId } = await params;
    const body = SaveWhatIfScenarioSchema.safeParse(await request.json());

    if (!body.success) {
      return NextResponse.json(
        { error: "Validation failed", details: body.error.flatten() },
        { status: 400 },
      );
    }

    const context = await loadWhatIfReportContext({
      reportId: id,
      restaurantId,
      brandId,
    });

    if (!context) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    const projection = buildWhatIfProjection({
      assumptions: body.data.assumptions,
      metrics: context.metrics,
      priorMetrics: context.priorMetrics,
      priorWeeks: context.priorWeeks,
      engineInput: context.engineInput,
    });

    const scenario = await updateWhatIfScenario({
      reportId: id,
      scenarioId,
      restaurantId,
      name: body.data.name,
      notes: body.data.notes ?? null,
      assumptions: body.data.assumptions,
      projection,
    });

    log.done({ reportId: id, scenarioId });
    return NextResponse.json({
      baselineMetrics: context.metrics,
      baselineSource: context.baselineSource,
      scenario,
    });
  } catch (error) {
    log.error("failed", error);
    if (error instanceof WhatIfNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    try {
      return handleTenantError(error);
    } catch {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Failed to update What-If scenario" },
        { status: 500 },
      );
    }
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; scenarioId: string }> },
) {
  const log = createRouteLogger("/api/reports/[id]/what-if/[scenarioId]", request);
  log.info("start");

  try {
    const { restaurantId } = await requirePermission("reports:view");
    const { id, scenarioId } = await params;

    await deleteWhatIfScenario({
      reportId: id,
      scenarioId,
      restaurantId,
    });

    log.done({ reportId: id, scenarioId });
    return NextResponse.json({ ok: true });
  } catch (error) {
    log.error("failed", error);
    if (error instanceof WhatIfNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    try {
      return handleTenantError(error);
    } catch {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Failed to delete What-If scenario" },
        { status: 500 },
      );
    }
  }
}
