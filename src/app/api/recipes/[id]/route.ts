// src/app/api/recipes/[id]/route.ts
// GET    /api/recipes/[id] — single recipe with ingredient + sub-recipe detail
// PUT    /api/recipes/[id] — update recipe
// DELETE /api/recipes/[id] — delete recipe (guarded by relations)

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { requirePermission } from "@/lib/route-guards";
import { UpdateRecipeSchema } from "@/domain/schemas/recipes";
import {
  computeRecipeBatchCost,
  wouldCreateCycle,
  type RecipeForCost,
} from "../_cost";

const SUB_RECIPE_SELECT = {
  subRecipeId: true,
  quantity: true,
  subRecipe: {
    select: { id: true, name: true, yieldServings: true, isActive: true },
  },
} as const;

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { brandId } = await requireTenantRestaurantId();
    const { id } = await params;

    const recipe = await prisma.recipe.findFirst({
      where: { id, restaurantId: brandId },
      include: {
        ingredients: { include: { ingredient: true } },
        subRecipes: { select: SUB_RECIPE_SELECT },
        _count: {
          select: { posItems: true, salesLines: true, usedAsSubRecipeIn: true },
        },
      },
    });

    if (!recipe) {
      return NextResponse.json({ error: "Recipe not found" }, { status: 404 });
    }

    // Build cost map from all brand recipes for recursive computation
    const allRecipes = await prisma.recipe.findMany({
      where: { restaurantId: brandId },
      include: {
        ingredients: { include: { ingredient: true } },
        subRecipes: { select: { subRecipeId: true, quantity: true } },
      },
    });
    const recipeMap = new Map<string, RecipeForCost>(
      allRecipes.map((r) => [r.id, r as unknown as RecipeForCost]),
    );

    const batchCost = computeRecipeBatchCost(recipe.id, recipeMap);
    const theoreticalCostAud = batchCost
      .div(recipe.yieldServings.toString())
      .toDecimalPlaces(2)
      .toNumber();
    const posItemsPreview = await prisma.posItemRecipe.findMany({
      where: { recipeId: id, posItem: { restaurantId: brandId } },
      select: {
        posItemId: true,
        recipeFactor: true,
        posItem: {
          select: { name: true, posCode: true, isActive: true },
        },
      },
      orderBy: { posItemId: "asc" },
    });

    // Compute lineCostAud for each sub-recipe line
    const subRecipesWithCost = recipe.subRecipes.map((sr) => {
      const subBatch = computeRecipeBatchCost(sr.subRecipeId, recipeMap);
      const subYield = Number(sr.subRecipe.yieldServings);
      const lineCostAud =
        subYield > 0
          ? subBatch
              .div(subYield)
              .mul(sr.quantity.toString())
              .toDecimalPlaces(4)
              .toNumber()
          : 0;
      return { ...sr, lineCostAud };
    });

    return NextResponse.json({
      ...recipe,
      subRecipes: subRecipesWithCost,
      theoreticalCostAud,
      posItemsPreview: posItemsPreview.map((mapping) => ({
        posItemId: mapping.posItemId,
        recipeFactor: Number(mapping.recipeFactor),
        ...mapping.posItem,
      })),
    });
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { brandId } = await requirePermission("recipes:write");
    const { id } = await params;

    const existing = await prisma.recipe.findFirst({
      where: { id, restaurantId: brandId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Recipe not found" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = UpdateRecipeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { name, yieldServings, isActive, ingredients, subRecipes, posItems } =
      parsed.data;

    // Validate sub-recipes + cycle detection if provided
    if (subRecipes !== undefined && subRecipes.length > 0) {
      const subRecipeIds = subRecipes.map((s) => s.subRecipeId);

      if (subRecipeIds.includes(id)) {
        return NextResponse.json(
          { error: "A recipe cannot reference itself as a sub-recipe" },
          { status: 400 },
        );
      }

      const dbSubRecipes = await prisma.recipe.findMany({
        where: { id: { in: subRecipeIds }, restaurantId: brandId },
      });
      if (dbSubRecipes.length !== subRecipeIds.length) {
        return NextResponse.json(
          { error: "One or more sub-recipes not found for this restaurant" },
          { status: 400 },
        );
      }

      const existingRelations = await prisma.recipeSubRecipe.findMany({
        where: { recipe: { restaurantId: brandId } },
        select: { recipeId: true, subRecipeId: true },
      });
      if (wouldCreateCycle(id, subRecipeIds, existingRelations)) {
        return NextResponse.json(
          {
            error: "Adding these sub-recipes would create a circular reference",
          },
          { status: 400 },
        );
      }
    }

    if (posItems !== undefined && posItems.length > 0) {
      const posItemIds = Array.from(new Set(posItems.map((p) => p.posItemId)));
      const dbPosItemCount = await prisma.posItem.count({
        where: { id: { in: posItemIds }, restaurantId: brandId },
      });
      if (dbPosItemCount !== posItemIds.length) {
        return NextResponse.json(
          { error: "One or more POS items not found for this restaurant" },
          { status: 400 },
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const recipe = await tx.recipe.update({
        where: { id },
        data: { name, yieldServings, isActive },
      });

      if (ingredients !== undefined) {
        if (ingredients.length > 0) {
          const ingredientIds = ingredients.map((i) => i.ingredientId);
          const dbIngredients = await tx.ingredient.findMany({
            where: { id: { in: ingredientIds }, restaurantId: brandId },
          });
          if (dbIngredients.length !== ingredientIds.length) {
            throw new Error("One or more ingredients not found");
          }
        }
        await tx.recipeIngredient.deleteMany({ where: { recipeId: id } });
        if (ingredients.length > 0) {
          await tx.recipeIngredient.createMany({
            data: ingredients.map((i) => ({
              recipeId: id,
              ingredientId: i.ingredientId,
              quantityEP: i.quantityEP,
              yieldPctOverride: i.yieldPctOverride ?? null,
            })),
          });
        }
      }

      if (subRecipes !== undefined) {
        await tx.recipeSubRecipe.deleteMany({ where: { recipeId: id } });
        if (subRecipes.length > 0) {
          await tx.recipeSubRecipe.createMany({
            data: subRecipes.map((s) => ({
              recipeId: id,
              subRecipeId: s.subRecipeId,
              quantity: s.quantity,
            })),
          });
        }
      }

      if (posItems !== undefined) {
        await tx.posItemRecipe.deleteMany({ where: { recipeId: id } });
        if (posItems.length > 0) {
          await tx.posItemRecipe.createMany({
            data: posItems.map((p) => ({
              recipeId: id,
              posItemId: p.posItemId,
              recipeFactor: p.recipeFactor,
            })),
          });
        }
      }

      return recipe;
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { brandId } = await requirePermission("recipes:write");
    const { id } = await params;

    const existing = await prisma.recipe.findFirst({
      where: { id, restaurantId: brandId },
      include: {
        _count: {
          select: { posItems: true, salesLines: true, usedAsSubRecipeIn: true },
        },
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Recipe not found" }, { status: 404 });
    }

    const { posItems, salesLines, usedAsSubRecipeIn } = existing._count;

    if (usedAsSubRecipeIn > 0 || posItems > 0 || salesLines > 0) {
      const reasons: string[] = [];
      if (usedAsSubRecipeIn > 0)
        reasons.push(`used as sub-recipe in ${usedAsSubRecipeIn} recipe(s)`);
      if (posItems > 0) reasons.push(`linked to ${posItems} POS item(s)`);
      if (salesLines > 0) reasons.push(`has sales history`);
      return NextResponse.json(
        {
          error: "Cannot delete recipe with existing records",
          details: `This recipe is ${reasons.join(", ")}. Deactivate it instead.`,
        },
        { status: 409 },
      );
    }

    // Cascade deletes RecipeIngredient and RecipeSubRecipe (parent side)
    await prisma.recipe.delete({ where: { id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleTenantError(error);
  }
}
