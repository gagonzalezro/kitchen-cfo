// src/app/api/prep/items/route.ts
// GET  /api/prep/items?includeInactive=true — list prep items
// POST /api/prep/items — create a prep item

import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/route-guards";
import { handleTenantError } from "@/lib/tenant";
import { requireModuleRead, requireModuleWrite } from "@/services/modules/module-access-service";
import { createPrepItem, listPrepItems } from "@/services/prep/prep-service";

const PREP_ITEM_TYPES = ["PREPARATION", "INGREDIENT"] as const;

const CreatePrepItemSchema = z.object({
  name: z.string().min(1).max(140),
  type: z.enum(PREP_ITEM_TYPES),
  ingredientId: z.string().min(1).nullable().optional(),
  unitLabel: z.string().min(1).max(30),
  baseQty: z.number().positive(),
  station: z.string().max(60).nullable().optional(),
  sortOrder: z.number().int().optional(),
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

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requirePermission("prep:write");
    await requireModuleRead(restaurantId, "PREP");
    const includeInactive =
      request.nextUrl.searchParams.get("includeInactive") === "true";
    const items = await listPrepItems(restaurantId, includeInactive);
    return NextResponse.json(items);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId, brandId } = await requirePermission("prep:write");
    await requireModuleWrite(restaurantId, "PREP");
    const body = await request.json();
    const parsed = CreatePrepItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { type, ingredientId } = parsed.data;

    if (type === "INGREDIENT" && !ingredientId) {
      return NextResponse.json(
        { error: "Ingredient is required for ingredient prep items" },
        { status: 400 }
      );
    }

    // H3: ingredients are brand-scoped elsewhere in the app; never trust client scope.
    if (
      type === "INGREDIENT" &&
      ingredientId &&
      !(await ingredientBelongsToBrand(ingredientId, brandId))
    ) {
      return NextResponse.json(
        { error: "Ingredient not found or does not belong to this tenant" },
        { status: 400 }
      );
    }

    const item = await createPrepItem(restaurantId, {
      ...parsed.data,
      ingredientId: type === "INGREDIENT" ? ingredientId : null,
    });
    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      return NextResponse.json(
        { error: "A prep item with that name already exists" },
        { status: 409 }
      );
    }
    return handleTenantError(error);
  }
}
