// src/app/api/recipes/route.ts
// GET /api/recipes — list recipes with theoretical cost
// POST /api/recipes — create recipe with ingredients

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { CreateRecipeSchema } from "@/domain/schemas/recipes";
import { Decimal } from "decimal.js";

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId(request);

    const recipes = await prisma.recipe.findMany({
      where: { restaurantId, isActive: true },
      include: {
        ingredients: {
          include: { ingredient: true },
        },
        posItems: {
          include: { posItem: true },
        },
      },
      orderBy: { name: "asc" },
    });

    // Attach theoretical cost per serving
    const recipesWithCost = recipes.map((recipe) => {
      const theoreticalCostAP = recipe.ingredients.reduce((sum, ri) => {
        const yieldPct =
          ri.yieldPctOverride ?? ri.ingredient.defaultYieldPct;
        // costAP = (quantityEP / (yieldPct/100)) * currentPriceAP
        const costAP = new Decimal(ri.quantityEP.toString())
          .div(new Decimal(yieldPct.toString()).div(100))
          .mul(ri.ingredient.currentPriceAP.toString());
        return sum.plus(costAP);
      }, new Decimal(0));

      return {
        ...recipe,
        theoreticalCostAud: theoreticalCostAP
          .div(recipe.yieldServings)
          .toDecimalPlaces(2)
          .toNumber(),
      };
    });

    return NextResponse.json(recipesWithCost);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId(request);

    const body = await request.json();
    const parsed = CreateRecipeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { name, yieldServings, isActive, ingredients } = parsed.data;

    // Verify all ingredients belong to this restaurant
    const ingredientIds = ingredients.map((i) => i.ingredientId);
    const dbIngredients = await prisma.ingredient.findMany({
      where: { id: { in: ingredientIds }, restaurantId },
    });
    if (dbIngredients.length !== ingredientIds.length) {
      return NextResponse.json(
        { error: "One or more ingredients not found for this restaurant" },
        { status: 400 }
      );
    }

    const recipe = await prisma.recipe.create({
      data: {
        restaurantId,
        name,
        yieldServings,
        isActive,
        ingredients: {
          create: ingredients.map((i) => ({
            ingredientId: i.ingredientId,
            quantityEP: i.quantityEP,
            yieldPctOverride: i.yieldPctOverride ?? null,
          })),
        },
      },
      include: {
        ingredients: { include: { ingredient: true } },
      },
    });

    return NextResponse.json(recipe, { status: 201 });
  } catch (error) {
    return handleTenantError(error);
  }
}
