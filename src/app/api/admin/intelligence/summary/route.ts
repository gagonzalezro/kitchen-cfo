import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createRouteLogger } from "@/lib/logger";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { assertAutomationAllowed } from "@/services/modules/module-access-service";
import { isRestaurantFlagEnabled } from "@/services/feature-flags/feature-flag-service";
import { generateIntelligenceSummary } from "@/services/llm/intelligence-summary";
import { getLocalModelAvailability } from "@/services/llm/local-model";
import { listActionMemories } from "@/services/intelligence/action-memory";
import { getIngredientIntelligence } from "@/services/intelligence/ingredient-intelligence";
import { getSupplierScorecards } from "@/services/intelligence/supplier-scorecards";

const IntelligenceSummaryQuerySchema = z.object({
  view: z.enum(["ingredients", "suppliers", "memory"]).default("ingredients"),
  weeks: z.coerce.number().int().positive().max(52).default(12),
});

export async function GET(request: NextRequest) {
  const log = createRouteLogger("/api/admin/intelligence/summary", request);
  log.info("start");

  try {
    const { restaurantId } = await requirePermission("reports:view");
    await assertAutomationAllowed(restaurantId, "INTELLIGENCE");
    const parsed = IntelligenceSummaryQuerySchema.safeParse({
      view: request.nextUrl.searchParams.get("view") ?? undefined,
      weeks: request.nextUrl.searchParams.get("weeks") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid intelligence summary params", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    if (!(await isRestaurantFlagEnabled(restaurantId, "ai.intelligenceSummary"))) {
      log.warn("feature-disabled", { flagId: "ai.intelligenceSummary" });
      return NextResponse.json(
        { error: "Intelligence AI summaries are disabled in Settings." },
        { status: 403 },
      );
    }

    const localModel = await getLocalModelAvailability();
    if (!localModel.available) {
      return NextResponse.json(
        {
          error:
            localModel.error ??
            "Local AI is unavailable right now. Deterministic intelligence data remains available.",
        },
        { status: 503 },
      );
    }

    const { view, weeks } = parsed.data;
    const summary =
      view === "suppliers"
        ? await generateIntelligenceSummary({
            view,
            weeks,
            supplierData: await getSupplierScorecards(restaurantId, weeks),
          })
        : view === "memory"
          ? await generateIntelligenceSummary({
              view,
              weeks,
              memories: await listActionMemories(restaurantId),
            })
          : await generateIntelligenceSummary({
              view,
              weeks,
              ingredientData: await getIngredientIntelligence(restaurantId, weeks),
            });

    log.done({ view, weeks });
    return NextResponse.json({ summary, provider: "ollama" });
  } catch (error) {
    log.error("failed", error);
    try {
      return handleTenantError(error);
    } catch {
      return NextResponse.json(
        { error: "Failed to generate intelligence summary" },
        { status: 500 },
      );
    }
  }
}
