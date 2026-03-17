// src/app/api/ingredients/route.ts
// GET /api/ingredients — list all ingredients for restaurant (active + inactive)
// POST /api/ingredients — create ingredient

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { CreateIngredientSchema } from "@/domain/schemas/ingredients";

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const ingredients = await prisma.ingredient.findMany({
      where: { restaurantId },
      orderBy: { name: "asc" },
    });

    return NextResponse.json(ingredients);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const body = await request.json();
    const parsed = CreateIngredientSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { name, baseUnit, defaultYieldPct, currentPriceAP, packs, isActive } =
      parsed.data;

    const ingredient = await prisma.ingredient.create({
      data: {
        restaurantId,
        name,
        baseUnit,
        defaultYieldPct,
        currentPriceAP,
        isActive,
      },
    });

    if (packs && packs.length > 0) {
      await prisma.ingredientPack.createMany({
        data: packs.map((p) => ({
          ingredientId: ingredient.id,
          packName: p.packName,
          factor: p.factor,
          supplierId: p.supplierId ?? null,
          price: p.price ?? null,
          yieldPct: p.yieldPct ?? null,
        })),
      });
    }

    return NextResponse.json(ingredient, { status: 201 });
  } catch (error) {
    return handleTenantError(error);
  }
}
