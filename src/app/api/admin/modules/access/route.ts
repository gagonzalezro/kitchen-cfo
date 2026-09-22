import { requireTenantRestaurantId } from "@/lib/tenant";
import { getModuleAccess } from "@/services/modules/module-access-service";
import type { ModuleId } from "@/domain/modules/module-catalog";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const modules: ModuleId[] = ["FINANCIAL_CORE", "BOOKINGS", "PREP", "INTELLIGENCE"];
    const results = await Promise.all(
      modules.map((moduleId) => getModuleAccess(restaurantId, moduleId)),
    );

    const access: Record<ModuleId, Awaited<ReturnType<typeof getModuleAccess>>> = {
      FINANCIAL_CORE: results[0],
      BOOKINGS: results[1],
      PREP: results[2],
      INTELLIGENCE: results[3],
    };

    return NextResponse.json({ access });
  } catch (error) {
    console.error("Module access error:", error);
    return NextResponse.json({ access: null }, { status: 401 });
  }
}