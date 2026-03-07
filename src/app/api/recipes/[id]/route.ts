// src/app/api/recipes/[id]/route.ts
// PUT /api/recipes/[id] — update recipe

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { UpdateRecipeSchema } from "@/domain/schemas/recipes";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { restaurantId } = await requireTenantRestaurantId(request);
    const { id } = await params;

    const existing = await prisma.recipe.findFirst({
      where: { id, restaurantId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Recipe not found" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = UpdateRecipeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { name, yieldServings, isActive, ingredients } = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const recipe = await tx.recipe.update({
        where: { id },
        data: { name, yieldServings, isActive },
      });

      if (ingredients) {
        // Verify all ingredients belong to this restaurant
        const ingredientIds = ingredients.map((i) => i.ingredientId);
        const dbIngredients = await tx.ingredient.findMany({
          where: { id: { in: ingredientIds }, restaurantId },
        });
        if (dbIngredients.length !== ingredientIds.length) {
          throw new Error("One or more ingredients not found");
        }

        // Replace all recipe ingredients
        await tx.recipeIngredient.deleteMany({ where: { recipeId: id } });
        await tx.recipeIngredient.createMany({
          data: ingredients.map((i) => ({
            recipeId: id,
            ingredientId: i.ingredientId,
            quantityEP: i.quantityEP,
            yieldPctOverride: i.yieldPctOverride ?? null,
          })),
        });
      }

      return recipe;
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleTenantError(error);
  }
}
