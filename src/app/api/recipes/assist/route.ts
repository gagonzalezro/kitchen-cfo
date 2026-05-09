import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createRouteLogger } from "@/lib/logger";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { isRestaurantFlagEnabled } from "@/services/feature-flags/feature-flag-service";
import { generateRecipeDraft } from "@/services/llm/recipe-assistant";

const RecipeAssistSchema = z.object({
  notes: z.string().trim().min(10).max(4000),
});

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/recipes/assist", request);
  log.info("start");

  try {
    const { brandId, restaurantId } = await requirePermission("recipes:write");
    const body = RecipeAssistSchema.safeParse(await request.json());

    if (!body.success) {
      return NextResponse.json(
        { error: "Recipe notes are required", details: body.error.flatten() },
        { status: 400 },
      );
    }

    if (!(await isRestaurantFlagEnabled(restaurantId, "ai.recipeAssistant"))) {
      log.warn("feature-disabled", { flagId: "ai.recipeAssistant" });
      return NextResponse.json(
        { error: "Recipe assistant is disabled in Settings." },
        { status: 403 },
      );
    }

    const draft = await generateRecipeDraft({
      brandId,
      notes: body.data.notes,
    });

    log.done({ ingredientCount: draft.ingredients.length });
    return NextResponse.json({ draft, provider: "ollama" });
  } catch (error) {
    log.error("failed", error);
    try {
      return handleTenantError(error);
    } catch {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Failed to generate recipe draft" },
        { status: 500 },
      );
    }
  }
}
