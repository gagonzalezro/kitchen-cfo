// src/app/api/recipes/route.ts
// GET /api/recipes — list recipes with theoretical cost (includes sub-recipes)
// POST /api/recipes — create recipe with ingredients and/or sub-recipes

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { CreateRecipeSchema } from "@/domain/schemas/recipes";
import { computeRecipeBatchCost, wouldCreateCycle, type RecipeForCost } from "./_cost";

const RECIPE_INCLUDE = {
  ingredients: { include: { ingredient: true } },
  subRecipes: {
    select: { subRecipeId: true, quantity: true, subRecipe: { select: { id: true, name: true } } },
  },
} as const;

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const recipes = await prisma.recipe.findMany({
      where: { restaurantId },
      include: {
        ...RECIPE_INCLUDE,
        posItems: { include: { posItem: true } },
      },
      orderBy: { name: "asc" },
    });

    // Build map for recursive cost computation
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recipeMap = new Map<string, RecipeForCost>(
      recipes.map((r) => [r.id, r as unknown as RecipeForCost]),
    );

    const recipesWithCost = recipes.map((recipe) => {
      const batchCost = computeRecipeBatchCost(recipe.id, recipeMap);
      return {
        ...recipe,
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
    const { restaurantId } = await requireTenantRestaurantId();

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

    // Verify ingredients belong to this restaurant
    if (ingredients.length > 0) {
      const ingredientIds = ingredients.map((i) => i.ingredientId);
      const dbIngredients = await prisma.ingredient.findMany({
        where: { id: { in: ingredientIds }, restaurantId },
      });
      if (dbIngredients.length !== ingredientIds.length) {
        return NextResponse.json(
          { error: "One or more ingredients not found for this restaurant" },
          { status: 400 },
        );
      }
    }

    // Verify sub-recipes belong to this restaurant + cycle detection
    if (subRecipes.length > 0) {
      const subRecipeIds = subRecipes.map((s) => s.subRecipeId);
      const dbSubRecipes = await prisma.recipe.findMany({
        where: { id: { in: subRecipeIds }, restaurantId },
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
