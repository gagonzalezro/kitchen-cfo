import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createRouteLogger } from "@/lib/logger";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { assertAutomationAllowed } from "@/services/modules/module-access-service";
import { answerReportQuestion } from "@/services/llm/report-assistant";
import { isRestaurantFlagEnabled } from "@/services/feature-flags/feature-flag-service";
import { getLocalModelAvailability } from "@/services/llm/local-model";
import { getWeeklyReportContext } from "@/services/reports/report-context";

const AskReportSchema = z.object({
  question: z.string().trim().min(5).max(400),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const log = createRouteLogger("/api/reports/[id]/ask", request);
  log.info("start");

  try {
    const { restaurantId } = await requirePermission("reports:view");
    await assertAutomationAllowed(restaurantId, "INTELLIGENCE");
    const { id } = await params;
    const body = AskReportSchema.safeParse(await request.json());

    if (!body.success) {
      return NextResponse.json(
        { error: "Question is required", details: body.error.flatten() },
        { status: 400 },
      );
    }

    if (!(await isRestaurantFlagEnabled(restaurantId, "ai.reportQa"))) {
      log.warn("feature-disabled", { flagId: "ai.reportQa" });
      return NextResponse.json(
        { error: "Report Q&A is disabled in Settings." },
        { status: 403 },
      );
    }

    const localModel = await getLocalModelAvailability();
    if (!localModel.available) {
      return NextResponse.json(
        {
          error:
            localModel.error ??
            "Local AI is unavailable right now. The report remains valid, but Q&A is temporarily disabled.",
        },
        { status: 503 },
      );
    }

    const reportContext = await getWeeklyReportContext(id, restaurantId);
    if (!reportContext) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    const answer = await answerReportQuestion({
      metrics: reportContext.metrics,
      question: body.data.question,
      priorMetrics: reportContext.priorMetrics,
      priorWeeks: reportContext.priorWeeks,
      insights: reportContext.insights,
    });

    log.done({ reportId: id });
    return NextResponse.json({ answer, provider: "ollama" });
  } catch (error) {
    log.error("failed", error);
    try {
      return handleTenantError(error);
    } catch {
      return NextResponse.json(
        { error: "Failed to answer report question" },
        { status: 500 },
      );
    }
  }
}
