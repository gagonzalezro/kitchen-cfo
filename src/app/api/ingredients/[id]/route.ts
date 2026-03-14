// src/app/api/ingredients/[id]/route.ts
// GET    /api/ingredients/[id] — single ingredient
// PUT    /api/ingredients/[id] — update ingredient
// DELETE /api/ingredients/[id] — delete ingredient (guarded by relations)

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { UpdateIngredientSchema } from "@/domain/schemas/ingredients";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const { id } = await params;
    const ingredient = await prisma.ingredient.findFirst({
      where: { id, restaurantId },
    });
    if (!ingredient) {
      return NextResponse.json({ error: "Ingredient not found" }, { status: 404 });
    }
    return NextResponse.json(ingredient);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const { id } = await params;

    // Verify ownership
    const existing = await prisma.ingredient.findFirst({
      where: { id, restaurantId },
    });
    if (!existing) {
      return NextResponse.json({ error: "Ingredient not found" }, { status: 404 });
    }

    const body = await request.json();
    const parsed = UpdateIngredientSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const updated = await prisma.ingredient.update({
      where: { id },
      data: {
        ...parsed.data,
        conversions: parsed.data.conversions as object ?? undefined,
      },
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const { id } = await params;

    const existing = await prisma.ingredient.findFirst({
      where: { id, restaurantId },
      include: {
        _count: { select: { recipeLines: true, purchaseLines: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "Ingredient not found" }, { status: 404 });
    }

    const recipeCount = existing._count.recipeLines;
    const purchaseCount = existing._count.purchaseLines;
    if (recipeCount > 0 || purchaseCount > 0) {
      return NextResponse.json(
        {
          error: "Cannot delete ingredient with existing records",
          details: `Used in ${recipeCount} recipe(s) and ${purchaseCount} purchase line(s). Deactivate it instead.`,
        },
        { status: 409 }
      );
    }

    await prisma.ingredient.delete({ where: { id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleTenantError(error);
  }
}
