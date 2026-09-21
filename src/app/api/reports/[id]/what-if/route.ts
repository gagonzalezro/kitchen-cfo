import { NextRequest, NextResponse } from "next/server";
import { createRouteLogger } from "@/lib/logger";
import { requirePermission } from "@/lib/route-guards";
import { requireModuleRead, requireModuleWrite } from "@/services/modules/module-access-service";
import { handleTenantError } from "@/lib/tenant";
import { SaveWhatIfScenarioSchema } from "@/domain/schemas/what-if";
import {
  WhatIfNotFoundError,
  buildWhatIfProjection,
  createWhatIfScenario,
  listWhatIfScenarios,
  loadWhatIfReportContext,
} from "@/services/what-if/what-if-service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const log = createRouteLogger("/api/reports/[id]/what-if", request);
  log.info("start");

  try {
    const { restaurantId, brandId } = await requirePermission("reports:view");
    const { id } = await params;
    await requireModuleRead(restaurantId, "FINANCIAL_CORE");
    const context = await loadWhatIfReportContext({
      reportId: id,
      restaurantId,
      brandId,
    });

    if (!context) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    const scenarios = await listWhatIfScenarios(id, restaurantId);

    log.done({ reportId: id, scenarios: scenarios.length });
    return NextResponse.json({
      baselineMetrics: context.metrics,
      baselineSource: context.baselineSource,
      ingredientOptions: context.ingredientOptions,
      posItemOptions: context.posItemOptions,
      supplierOptions: context.supplierOptions,
      scenarios,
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
        { error: "Failed to load What-If scenarios" },
        { status: 500 },
      );
    }
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const log = createRouteLogger("/api/reports/[id]/what-if", request);
  log.info("start");

  try {
    const { restaurantId, brandId } = await requirePermission("reports:view");
    const { id } = await params;
    await requireModuleWrite(restaurantId, "FINANCIAL_CORE");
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

    const scenario = await createWhatIfScenario({
      reportId: id,
      restaurantId,
      name: body.data.name,
      notes: body.data.notes ?? null,
      assumptions: body.data.assumptions,
      projection,
    });

    log.done({ reportId: id, scenarioId: scenario.id });
    return NextResponse.json(
      {
        baselineMetrics: context.metrics,
        baselineSource: context.baselineSource,
        scenario,
      },
      { status: 201 },
    );
  } catch (error) {
    log.error("failed", error);
    if (error instanceof WhatIfNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    try {
      return handleTenantError(error);
    } catch {
      return NextResponse.json(
        { error: "Failed to create What-If scenario" },
        { status: 500 },
      );
    }
  }
}
