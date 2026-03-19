// src/app/api/suppliers/route.ts
// GET /api/suppliers — list suppliers for restaurant (with purchase count)
// POST /api/suppliers — create supplier

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { CreateSupplierSchema } from "@/domain/schemas/suppliers";

export async function GET() {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const suppliers = await prisma.supplier.findMany({
      where: { restaurantId },
      include: {
        _count: {
          select: {
            purchases: true,
            ingredientPacks: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json(suppliers);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const body = await request.json();
    const parsed = CreateSupplierSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const supplier = await prisma.supplier.create({
      data: {
        restaurantId,
        ...parsed.data,
      },
    });

    return NextResponse.json(supplier, { status: 201 });
  } catch (error) {
    return handleTenantError(error);
  }
}
