// src/app/api/purchases/route.ts
// POST /api/purchases — create purchase batch with normalized lines
// GET /api/purchases — list purchase batches

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { CreatePurchaseBatchSchema } from "@/domain/schemas/purchases";
import {
  normalizeToBaseQuantity,
  NormalizationError,
} from "@/domain/purchases/normalize";
import { Decimal } from "decimal.js";

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const batches = await prisma.purchaseBatch.findMany({
      where: { restaurantId },
      include: {
        supplier: { select: { name: true } },
        _count: { select: { lines: true } },
        lines: { select: { totalCost: true } },
      },
      orderBy: { invoiceDate: "desc" },
    });

    const result = batches.map(({ lines, ...batch }) => ({
      ...batch,
      totalCost: lines.reduce((sum, l) => sum + Number(l.totalCost), 0),
    }));

    return NextResponse.json(result);
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const body = await request.json();
    const parsed = CreatePurchaseBatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { supplierId, invoiceDate, invoiceRef, lines } = parsed.data;

    // Verify supplier belongs to restaurant
    const supplier = await prisma.supplier.findFirst({
      where: { id: supplierId, restaurantId },
    });
    if (!supplier) {
      return NextResponse.json(
        { error: `Supplier ${supplierId} not found for this restaurant` },
        { status: 404 }
      );
    }

    // Verify all ingredients exist and belong to restaurant
    const ingredientIds = [...new Set(lines.map((l) => l.ingredientId))];
    const ingredients = await prisma.ingredient.findMany({
      where: { id: { in: ingredientIds }, restaurantId },
    });
    const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));

    const missingIngredients = ingredientIds.filter(
      (id) => !ingredientMap.has(id)
    );
    if (missingIngredients.length > 0) {
      return NextResponse.json(
        { error: "Unknown ingredients", details: missingIngredients },
        { status: 400 }
      );
    }

    // Normalize each line
    type NormalizedLine = {
      ingredientId: string;
      quantityAP: Decimal;
      unit: string;
      totalCost: Decimal;
      invoiceUnit: string | null;
      invoiceUnitCost: Decimal | null;
      baseQuantity: Decimal;
      baseUnitCost: Decimal;
    };

    const normalizedLines: NormalizedLine[] = [];
    const normalizationErrors: { index: number; error: string }[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const ingredient = ingredientMap.get(line.ingredientId)!;

      try {
        const result = normalizeToBaseQuantity({
          quantityAP: line.quantityAP,
          unit: line.unit,
          totalCost: line.totalCost,
          invoiceUnit: line.invoiceUnit,
          ingredientConversions: ingredient.conversions as Record<
            string,
            number
          > | null,
          ingredientBaseUnit: ingredient.baseUnit,
        });

        const invoiceUnitCost = line.invoiceUnitCost
          ? new Decimal(line.invoiceUnitCost)
          : line.quantityAP > 0
            ? new Decimal(line.totalCost)
                .div(line.quantityAP)
                .toDecimalPlaces(4)
            : null;

        normalizedLines.push({
          ingredientId: line.ingredientId,
          quantityAP: new Decimal(line.quantityAP),
          unit: line.unit,
          totalCost: new Decimal(line.totalCost),
          invoiceUnit: line.invoiceUnit ?? null,
          invoiceUnitCost,
          baseQuantity: result.baseQuantity,
          baseUnitCost: result.baseUnitCost,
        });
      } catch (err) {
        if (err instanceof NormalizationError) {
          normalizationErrors.push({ index: i, error: err.message });
        } else {
          throw err;
        }
      }
    }

    if (normalizationErrors.length > 0) {
      return NextResponse.json(
        {
          error: "Normalization failed for some purchase lines",
          details: normalizationErrors,
        },
        { status: 400 }
      );
    }

    // Create batch + lines + update ingredient prices in transaction
    const batch = await prisma.$transaction(async (tx) => {
      const purchaseBatch = await tx.purchaseBatch.create({
        data: {
          restaurantId,
          supplierId,
          invoiceDate: new Date(invoiceDate),
          invoiceRef: invoiceRef ?? null,
          lines: {
            create: normalizedLines.map((nl) => ({
              ingredientId: nl.ingredientId,
              quantityAP: nl.quantityAP,
              unit: nl.unit as "KG" | "G" | "L" | "ML" | "EACH",
              totalCost: nl.totalCost,
              invoiceUnit: nl.invoiceUnit,
              invoiceUnitCost: nl.invoiceUnitCost,
              baseQuantity: nl.baseQuantity,
              baseUnitCost: nl.baseUnitCost,
            })),
          },
        },
        include: { lines: true },
      });

      // Update ingredient currentPriceAP with latest purchase price
      for (const nl of normalizedLines) {
        await tx.ingredient.update({
          where: { id: nl.ingredientId },
          data: {
            currentPriceAP: nl.baseUnitCost,
            priceUpdatedAt: new Date(),
          },
        });
      }

      return purchaseBatch;
    });

    return NextResponse.json(
      {
        id: batch.id,
        linesCreated: batch.lines.length,
        totalCost: normalizedLines
          .reduce((sum, nl) => sum.plus(nl.totalCost), new Decimal(0))
          .toDecimalPlaces(2)
          .toNumber(),
      },
      { status: 201 }
    );
  } catch (error) {
    return handleTenantError(error);
  }
}
