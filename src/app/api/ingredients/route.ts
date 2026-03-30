// src/app/api/ingredients/route.ts
// GET /api/ingredients — list all ingredients for restaurant (active + inactive)
// POST /api/ingredients — create ingredient

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/route-guards";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { CreateIngredientSchema } from "@/domain/schemas/ingredients";

export async function GET() {
  try {
    const { brandId } = await requireTenantRestaurantId();

    const ingredients = await prisma.ingredient.findMany({
      where: { restaurantId: brandId },
      select: {
        id: true,
        name: true,
        baseUnit: true,
        defaultYieldPct: true,
        currentPriceAP: true,
        priceUpdatedAt: true,
        isActive: true,
        packs: {
          select: {
            supplierId: true,
            price: true,
          },
        },
        _count: {
          select: {
            packs: true,
            recipeLines: true,
            purchaseLines: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    return NextResponse.json(
      ingredients.map((ingredient) => {
        const supplierCount = new Set(
          ingredient.packs
            .map((pack) => pack.supplierId)
            .filter((supplierId): supplierId is string => Boolean(supplierId)),
        ).size;
        const pricedPackCount = ingredient.packs.reduce(
          (sum, pack) => sum + (pack.price != null ? 1 : 0),
          0,
        );

        return {
          id: ingredient.id,
          name: ingredient.name,
          baseUnit: ingredient.baseUnit,
          defaultYieldPct: ingredient.defaultYieldPct,
          currentPriceAP: ingredient.currentPriceAP,
          priceUpdatedAt: ingredient.priceUpdatedAt,
          isActive: ingredient.isActive,
          packCount: ingredient._count.packs,
          supplierCount,
          pricedPackCount,
          recipeCount: ingredient._count.recipeLines,
          purchaseCount: ingredient._count.purchaseLines,
        };
      }),
    );
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { brandId } = await requirePermission("ingredients:write");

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
        restaurantId: brandId,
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
