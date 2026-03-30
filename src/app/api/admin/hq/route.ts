import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { getHqOverview } from "@/services/intelligence/hq-overview";

function parseWeeks(value: string | null, fallback = 8) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export async function GET(request: NextRequest) {
  try {
    const { brandId, userId } = await requirePermission("reports:view");
    const weeks = parseWeeks(request.nextUrl.searchParams.get("weeks"));
    const data = await getHqOverview(userId, brandId, weeks);
    return NextResponse.json(data);
  } catch (error) {
    return handleTenantError(error);
  }
}
