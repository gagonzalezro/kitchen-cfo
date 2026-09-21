// src/app/api/prep/items/[id]/route.ts
// PATCH  /api/prep/items/[id] — edit a prep item
// DELETE /api/prep/items/[id] — soft-delete (isActive = false)

import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { requireModuleWrite } from "@/services/modules/module-access-service";
import {
  deactivatePrepItem,
  PrepNotFoundError,
  updatePrepItem,
} from "@/services/prep/prep-service";

const PREP_ITEM_TYPES = ["PREPARATION", "INGREDIENT"] as const;

const UpdatePrepItemSchema = z.object({
  name: z.string().min(1).max(140).optional(),
  type: z.enum(PREP_ITEM_TYPES).optional(),
  ingredientId: z.string().min(1).nullable().optional(),
  unitLabel: z.string().min(1).max(30).optional(),
  baseQty: z.number().positive().optional(),
  station: z.string().max(60).nullable().optional(),
  sortOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
});

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

async function ingredientBelongsToBrand(ingredientId: string, brandId: string) {
  const ingredient = await prisma.ingredient.findFirst({
    where: { id: ingredientId, restaurantId: brandId },
    select: { id: true },
  });

  return Boolean(ingredient);
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { restaurantId, brandId } = await requirePermission("prep:write");
    await requireModuleWrite(restaurantId, "PREP");
    const { id } = await params;
    const body = await request.json();
    const parsed = UpdatePrepItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const existing = await prisma.prepItem.findFirst({
      where: { id, restaurantId },
      select: { type: true, ingredientId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Prep item not found" }, { status: 404 });
    }

    const finalType = parsed.data.type ?? existing.type;
    const finalIngredientId =
      finalType === "PREPARATION"
        ? null
        : (parsed.data.ingredientId ?? existing.ingredientId);

    if (finalType === "INGREDIENT" && !finalIngredientId) {
      return NextResponse.json(
        { error: "Ingredient is required for ingredient prep items" },
        { status: 400 }
      );
    }

    if (
      finalType === "INGREDIENT" &&
      finalIngredientId &&
      !(await ingredientBelongsToBrand(finalIngredientId, brandId))
    ) {
      return NextResponse.json(
        { error: "Ingredient not found or does not belong to this tenant" },
        { status: 400 }
      );
    }

    const item = await updatePrepItem(restaurantId, id, {
      ...parsed.data,
      ingredientId: finalIngredientId,
    });
    return NextResponse.json(item);
  } catch (error) {
    if (error instanceof PrepNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    // L1: duplicate name returns 409
    if (isUniqueConstraintError(error)) {
      return NextResponse.json(
        { error: "A prep item with that name already exists" },
        { status: 409 }
      );
    }
    return handleTenantError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { restaurantId } = await requirePermission("prep:write");
    await requireModuleWrite(restaurantId, "PREP");
    const { id } = await params;
    await deactivatePrepItem(restaurantId, id);
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof PrepNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    return handleTenantError(error);
  }
}
