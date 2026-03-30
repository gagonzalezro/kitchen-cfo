// src/app/api/pos-items/route.ts
// GET /api/pos-items — list active POS items for the restaurant.
// Used by recipe editor to link recipes to POS codes.

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { DAILY_TOTAL_POS_CODE } from "@/app/api/sales/manual/route";

export async function GET() {
  try {
    const { brandId } = await requireTenantRestaurantId();

    const posItems = await prisma.posItem.findMany({
      where: {
        restaurantId: brandId,
        isActive: true,
        posCode: { not: DAILY_TOTAL_POS_CODE }, // exclude sentinel
      },
      select: { id: true, name: true, posCode: true },
      orderBy: { name: "asc" },
    });

    return NextResponse.json(posItems);
  } catch (error) {
    return handleTenantError(error);
  }
}
