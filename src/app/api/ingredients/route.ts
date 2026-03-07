// src/app/api/ingredients/route.ts
// GET /api/ingredients — list active ingredients for restaurant
// POST /api/ingredients — create ingredient

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { CreateIngredientSchema } from "@/domain/schemas/ingredients";

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId(request);

    const ingredients = await prisma.ingredient.findMany({
      where: { restaurantId, isActive: true },
      orderBy: { name: "asc" },
    });

    return NextResponse.json(ingredients);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId(request);

    const body = await request.json();
    const parsed = CreateIngredientSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { name, baseUnit, defaultYieldPct, currentPriceAP, conversions, isActive } =
      parsed.data;

    const ingredient = await prisma.ingredient.create({
      data: {
        restaurantId,
        name,
        baseUnit,
        defaultYieldPct,
        currentPriceAP,
        conversions: conversions as object ?? undefined,
        isActive,
      },
    });

    return NextResponse.json(ingredient, { status: 201 });
  } catch (error) {
    return handleTenantError(error);
  }
}
