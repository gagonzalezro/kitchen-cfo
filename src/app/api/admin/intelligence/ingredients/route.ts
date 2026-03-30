import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { getIngredientIntelligence } from "@/services/intelligence/ingredient-intelligence";

function parseWeeks(value: string | null, fallback = 12) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("reports:view");
    const weeks = parseWeeks(request.nextUrl.searchParams.get("weeks"));
    const data = await getIngredientIntelligence(restaurantId, weeks);
    return NextResponse.json(data);
  } catch (error) {
    return handleTenantError(error);
  }
}
