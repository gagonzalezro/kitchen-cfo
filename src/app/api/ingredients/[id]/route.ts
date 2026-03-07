// src/app/api/ingredients/[id]/route.ts
// PUT /api/ingredients/[id] — update ingredient

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { UpdateIngredientSchema } from "@/domain/schemas/ingredients";

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { restaurantId } = await requireTenantRestaurantId(request);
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
