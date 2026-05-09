import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { getLocalModelAvailability } from "@/services/llm/local-model";

export async function GET() {
  try {
    await requirePermission("reports:view");
    const availability = await getLocalModelAvailability();
    return NextResponse.json(availability);
  } catch (error) {
    try {
      return handleTenantError(error);
    } catch {
      return NextResponse.json(
        { error: "Failed to check local AI availability" },
        { status: 500 },
      );
    }
  }
}
