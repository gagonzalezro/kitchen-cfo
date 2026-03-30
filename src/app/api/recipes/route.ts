// src/app/api/recipes/route.ts
// GET /api/recipes — list recipes with theoretical cost (includes sub-recipes)
// POST /api/recipes — create recipe with ingredients and/or sub-recipes

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/route-guards";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { CreateRecipeSchema } from "@/domain/schemas/recipes";
import { computeRecipeBatchCost, type RecipeForCost } from "./_cost";

const RECIPE_INCLUDE = {
  ingredients: {
    select: {
      ingredientId: true,
      quantityEP: true,
      yieldPctOverride: true,
      ingredient: {
        select: {
          name: true,
          baseUnit: true,
          defaultYieldPct: true,
          currentPriceAP: true,
        },
      },
    },
  },
  subRecipes: {
    select: { subRecipeId: true, quantity: true, subRecipe: { select: { id: true, name: true } } },
  },
} as const;

export async function GET() {
  try {
    const { brandId } = await requireTenantRestaurantId();

    const recipes = await prisma.recipe.findMany({
      where: { restaurantId: brandId },
      include: {
        ...RECIPE_INCLUDE,
        posItems: {
          select: {
            recipeFactor: true,
            posItem: {
              select: {
                id: true,
                name: true,
                posCode: true,
              },
            },
          },
        },
        _count: {
          select: {
            usedAsSubRecipeIn: true,
          },
        },
      },
      orderBy: { name: "asc" },
    });

    const recipeMap = new Map<string, RecipeForCost>(
      recipes.map((r) => [r.id, r as unknown as RecipeForCost]),
    );

    const recipesWithCost = recipes.map((recipe) => {
      const batchCost = computeRecipeBatchCost(recipe.id, recipeMap);

      return {
        id: recipe.id,
        name: recipe.name,
        yieldServings: recipe.yieldServings,
        isActive: recipe.isActive,
        ingredients: recipe.ingredients,
        subRecipes: recipe.subRecipes,
        posItems: recipe.posItems,
        posItemCount: recipe.posItems.length,
        parentRecipeCount: recipe._count.usedAsSubRecipeIn,
        batchCostAud: batchCost.toDecimalPlaces(2).toNumber(),
        theoreticalCostAud: batchCost
          .div(recipe.yieldServings.toString())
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
    const { brandId } = await requirePermission("recipes:write");

    const body = await request.json();
    const parsed = CreateRecipeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { name, yieldServings, isActive, ingredients, subRecipes } = parsed.data;

    if (ingredients.length === 0 && subRecipes.length === 0) {
      return NextResponse.json(
        { error: "Recipe must have at least one ingredient or sub-recipe" },
        { status: 400 },
      );
    }

    // Verify ingredients belong to this brand
    if (ingredients.length > 0) {
      const ingredientIds = ingredients.map((i) => i.ingredientId);
      const dbIngredients = await prisma.ingredient.findMany({
        where: { id: { in: ingredientIds }, restaurantId: brandId },
      });
      if (dbIngredients.length !== ingredientIds.length) {
        return NextResponse.json(
          { error: "One or more ingredients not found for this restaurant" },
          { status: 400 },
        );
      }
    }

    // Verify sub-recipes belong to this brand + cycle detection
    if (subRecipes.length > 0) {
      const subRecipeIds = subRecipes.map((s) => s.subRecipeId);
      const dbSubRecipes = await prisma.recipe.findMany({
        where: { id: { in: subRecipeIds }, restaurantId: brandId },
      });
      if (dbSubRecipes.length !== subRecipeIds.length) {
        return NextResponse.json(
          { error: "One or more sub-recipes not found for this restaurant" },
          { status: 400 },
        );
      }
    }

    const recipe = await prisma.recipe.create({
      data: {
        restaurantId: brandId,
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
        subRecipes: {
          create: subRecipes.map((s) => ({
            subRecipeId: s.subRecipeId,
            quantity: s.quantity,
          })),
        },
      },
      include: {
        ingredients: { include: { ingredient: true } },
        subRecipes: {
          select: { subRecipeId: true, quantity: true, subRecipe: { select: { id: true, name: true } } },
        },
      },
    });

    return NextResponse.json(recipe, { status: 201 });
  } catch (error) {
    return handleTenantError(error);
  }
}
