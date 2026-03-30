// src/app/api/ingredients/[id]/route.ts
// GET    /api/ingredients/[id] — single ingredient with packs
// PUT    /api/ingredients/[id] — update ingredient + reconcile packs
// DELETE /api/ingredients/[id] — delete ingredient (guarded by relations)

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { UpdateIngredientSchema } from "@/domain/schemas/ingredients";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { restaurantId, brandId } = await requireTenantRestaurantId();
    const { id } = await params;
    const [ingredient, latestPurchaseBatch] = await Promise.all([
      prisma.ingredient.findFirst({
        where: { id, restaurantId: brandId },
        include: {
          packs: {
            include: {
              supplier: {
                select: { id: true, name: true, leadTimeDays: true },
              },
            },
            orderBy: { packName: "asc" },
          },
          _count: {
            select: { packs: true, recipeLines: true, purchaseLines: true },
          },
        },
      }),
      prisma.purchaseBatch.findFirst({
        where: {
          restaurantId,
          lines: { some: { ingredientId: id } },
        },
        orderBy: { invoiceDate: "desc" },
        select: {
          invoiceDate: true,
          supplier: { select: { name: true } },
          lines: {
            where: { ingredientId: id },
            select: { baseUnitCost: true },
            take: 1,
          },
        },
      }),
    ]);
    if (!ingredient) {
      return NextResponse.json(
        { error: "Ingredient not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      ...ingredient,
      latestPurchase:
        latestPurchaseBatch && latestPurchaseBatch.lines[0]
          ? {
              invoiceDate: latestPurchaseBatch.invoiceDate,
              supplierName: latestPurchaseBatch.supplier.name,
              baseUnitCost: latestPurchaseBatch.lines[0].baseUnitCost,
            }
          : null,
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
    const { brandId } = await requireTenantRestaurantId();
    const { id } = await params;

    // Verify ownership
    const existing = await prisma.ingredient.findFirst({
      where: { id, restaurantId: brandId },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Ingredient not found" },
        { status: 404 },
      );
    }

    const body = await request.json();
    const parsed = UpdateIngredientSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { packs, ...ingredientData } = parsed.data;
    const currentPriceChanged =
      ingredientData.currentPriceAP !== undefined &&
      existing.currentPriceAP.toString() !== String(ingredientData.currentPriceAP);

    const updated = await prisma.$transaction(async (tx) => {
      const ing = await tx.ingredient.update({
        where: { id },
        data: {
          ...ingredientData,
          ...(currentPriceChanged ? { priceUpdatedAt: new Date() } : {}),
        },
      });

      if (packs !== undefined) {
        await tx.ingredientPack.deleteMany({ where: { ingredientId: id } });
        if (packs.length > 0) {
          await tx.ingredientPack.createMany({
            data: packs.map((p) => ({
              ingredientId: id,
              packName: p.packName,
              factor: p.factor,
              supplierId: p.supplierId ?? null,
              price: p.price ?? null,
              yieldPct: p.yieldPct ?? null,
            })),
          });
        }
      }

      return ing;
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
    const { brandId } = await requireTenantRestaurantId();
    const { id } = await params;

    const existing = await prisma.ingredient.findFirst({
      where: { id, restaurantId: brandId },
      include: {
        _count: { select: { recipeLines: true, purchaseLines: true } },
      },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Ingredient not found" },
        { status: 404 },
      );
    }

    const recipeCount = existing._count.recipeLines;
    const purchaseCount = existing._count.purchaseLines;
    if (recipeCount > 0 || purchaseCount > 0) {
      return NextResponse.json(
        {
          error: "Cannot delete ingredient with existing records",
          details: `Used in ${recipeCount} recipe(s) and ${purchaseCount} purchase line(s). Deactivate it instead.`,
        },
        { status: 409 },
      );
    }

    await prisma.ingredient.delete({ where: { id } });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return handleTenantError(error);
  }
}
