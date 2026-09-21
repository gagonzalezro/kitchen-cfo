import { NextRequest, NextResponse } from "next/server";
import { createRouteLogger } from "@/lib/logger";
import { requirePermission } from "@/lib/route-guards";
import { assertAutomationAllowed } from "@/services/modules/module-access-service";
import { handleTenantError } from "@/lib/tenant";
import { SimulateWhatIfSchema } from "@/domain/schemas/what-if";
import {
  buildWhatIfProjection,
  loadWhatIfReportContext,
} from "@/services/what-if/what-if-service";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const log = createRouteLogger("/api/reports/[id]/what-if/simulate", request);
  log.info("start");

  try {
    const { restaurantId, brandId } = await requirePermission("reports:view");
    const { id } = await params;
    await assertAutomationAllowed(restaurantId, "FINANCIAL_CORE");
    const body = SimulateWhatIfSchema.safeParse(await request.json());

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

    log.done({ reportId: id, assumptions: body.data.assumptions.length });
    return NextResponse.json({
      baselineMetrics: context.metrics,
      baselineSource: context.baselineSource,
      projection,
    });
  } catch (error) {
    log.error("failed", error);
    try {
      return handleTenantError(error);
    } catch {
      return NextResponse.json(
        { error: "Failed to simulate What-If scenario" },
        { status: 500 },
      );
    }
  }
}
