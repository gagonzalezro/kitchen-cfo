import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createRouteLogger } from "@/lib/logger";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { assertAutomationAllowed } from "@/services/modules/module-access-service";
import { isRestaurantFlagEnabled } from "@/services/feature-flags/feature-flag-service";
import { generateHqSummary } from "@/services/llm/intelligence-summary";
import { getLocalModelAvailability } from "@/services/llm/local-model";
import { getHqOverview } from "@/services/intelligence/hq-overview";

const HqSummaryQuerySchema = z.object({
  weeks: z.coerce.number().int().positive().max(52).default(8),
});

export async function GET(request: NextRequest) {
  const log = createRouteLogger("/api/admin/hq/summary", request);
  log.info("start");

  try {
    const { brandId, restaurantId, userId } = await requirePermission("reports:view");
    await assertAutomationAllowed(restaurantId, "INTELLIGENCE");
    const parsed = HqSummaryQuerySchema.safeParse({
      weeks: request.nextUrl.searchParams.get("weeks") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid HQ summary params", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    if (!(await isRestaurantFlagEnabled(restaurantId, "ai.intelligenceSummary"))) {
      log.warn("feature-disabled", { flagId: "ai.intelligenceSummary" });
      return NextResponse.json(
        { error: "HQ AI summaries are disabled in Settings." },
        { status: 403 },
      );
    }

    const localModel = await getLocalModelAvailability();
    if (!localModel.available) {
      return NextResponse.json(
        {
          error:
            localModel.error ??
            "Local AI is unavailable right now. Deterministic HQ data remains available.",
        },
        { status: 503 },
      );
    }

    const overview = await getHqOverview(userId, brandId, parsed.data.weeks);
    const summary = await generateHqSummary(overview);

    log.done({ weeks: parsed.data.weeks });
    return NextResponse.json({ summary, provider: "ollama" });
  } catch (error) {
    log.error("failed", error);
    try {
      return handleTenantError(error);
    } catch {
      return NextResponse.json(
        { error: "Failed to generate HQ summary" },
        { status: 500 },
      );
    }
  }
}
