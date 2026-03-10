// src/app/api/purchases/upload/route.ts
// POST /api/purchases/upload — upload MarketMan-style invoice JSON
// Parses the JSON, fuzzy-matches ingredients/supplier, creates purchase batch.

import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import {
  PurchaseInvoiceJsonSchema,
  mapMeasureUnit,
  parseInvoiceDate,
} from "@/validators/purchaseInvoiceJson";
import {
  normalizeToBaseQuantity,
  NormalizationError,
} from "@/domain/purchases/normalize";
import { Decimal } from "decimal.js";

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const fileBuffer = await file.arrayBuffer();
    const fileHash = createHash("sha256")
      .update(Buffer.from(fileBuffer))
      .digest("hex");

    // SHA-256 dedup against existing purchase batches
    const existing = await prisma.purchaseBatch.findFirst({
      where: { restaurantId, fileHash },
      select: { id: true, importedAt: true },
    });
    if (existing) {
      return NextResponse.json(
        {
          error: "Duplicate file",
          message: `This invoice was already uploaded on ${existing.importedAt.toISOString().slice(0, 10)}`,
          existingBatchId: existing.id,
        },
        { status: 409 }
      );
    }

    // Parse JSON
    let raw: unknown;
    try {
      raw = JSON.parse(new TextDecoder().decode(fileBuffer));
    } catch {
      return NextResponse.json({ error: "Invalid JSON file" }, { status: 400 });
    }

    const parsed = PurchaseInvoiceJsonSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "JSON validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { Doc, Items } = parsed.data;

    // Resolve invoice date
    const invoiceDate = parseInvoiceDate(Doc.Date);
    if (isNaN(Date.parse(invoiceDate))) {
      return NextResponse.json(
        { error: `Could not parse invoice date: "${Doc.Date}"` },
        { status: 400 }
      );
    }

    // Find or create supplier by vendor name (case-insensitive)
    const vendorName = Doc.VendorName.trim();
    let supplier = await prisma.supplier.findFirst({
      where: {
        restaurantId,
        name: { equals: vendorName, mode: "insensitive" },
      },
    });
    if (!supplier) {
      supplier = await prisma.supplier.create({
        data: { restaurantId, name: vendorName },
      });
    }

    // Load all ingredients for fuzzy matching
    const allIngredients = await prisma.ingredient.findMany({
      where: { restaurantId },
      select: { id: true, name: true, baseUnit: true, conversions: true },
    });

    // Match invoice items to ingredients
    type MatchedLine = {
      ingredientId: string;
      quantityAP: Decimal;
      unit: string;
      totalCost: Decimal;
      invoiceUnit: string | null;
      invoiceUnitCost: Decimal | null;
      baseQuantity: Decimal;
      baseUnitCost: Decimal;
    };

    const matchedLines: MatchedLine[] = [];
    const unmatchedItems: Array<{ name: string; reason: string }> = [];

    for (const item of Items) {
      if (!item.Name?.trim()) continue;

      // Fuzzy match: case-insensitive contains
      const itemNameLower = item.Name.toLowerCase();
      const ingredient = allIngredients.find(
        (ing) =>
          ing.name.toLowerCase() === itemNameLower ||
          ing.name.toLowerCase().includes(itemNameLower) ||
          itemNameLower.includes(ing.name.toLowerCase())
      );

      if (!ingredient) {
        unmatchedItems.push({
          name: item.Name,
          reason: "No matching ingredient found",
        });
        continue;
      }

      // Compute quantity in measure unit
      const conversionRatio =
        item.ConversionRatioByReceiveType?.["1"] ?? 1;
      const receiveQty = item.ReceiveQuantity > 0 ? item.ReceiveQuantity : item.Quantity;
      const quantityInMeasureUnit = receiveQty * conversionRatio;

      if (quantityInMeasureUnit <= 0) {
        unmatchedItems.push({
          name: item.Name,
          reason: "Quantity is zero or negative",
        });
        continue;
      }

      const unit = mapMeasureUnit(item.ItemMeasureTypeName);
      const totalCost = item.Total;

      try {
        const result = normalizeToBaseQuantity({
          quantityAP: quantityInMeasureUnit,
          unit,
          totalCost,
          ingredientConversions: ingredient.conversions as Record<string, number> | null,
          ingredientBaseUnit: ingredient.baseUnit,
        });

        const invoiceUnitCost =
          quantityInMeasureUnit > 0
            ? new Decimal(totalCost)
                .div(quantityInMeasureUnit)
                .toDecimalPlaces(4)
            : null;

        matchedLines.push({
          ingredientId: ingredient.id,
          quantityAP: new Decimal(quantityInMeasureUnit),
          unit,
          totalCost: new Decimal(totalCost),
          invoiceUnit: item.ItemMeasureTypeName,
          invoiceUnitCost,
          baseQuantity: result.baseQuantity,
          baseUnitCost: result.baseUnitCost,
        });
      } catch (err) {
        unmatchedItems.push({
          name: item.Name,
          reason:
            err instanceof NormalizationError
              ? err.message
              : "Normalization failed",
        });
      }
    }

    if (matchedLines.length === 0) {
      return NextResponse.json(
        {
          error:
            "No purchase lines could be matched to ingredients. Check ingredient names match your invoice items.",
          unmatchedItems,
        },
        { status: 400 }
      );
    }

    // Create batch + lines + update ingredient prices in transaction
    const batch = await prisma.$transaction(async (tx) => {
      const purchaseBatch = await tx.purchaseBatch.create({
        data: {
          restaurantId,
          supplierId: supplier.id,
          invoiceDate: new Date(invoiceDate),
          invoiceRef: Doc.Number ?? null,
          fileHash,
          unmatchedLines: unmatchedItems.length > 0 ? unmatchedItems : undefined,
          lines: {
            create: matchedLines.map((ml) => ({
              ingredientId: ml.ingredientId,
              quantityAP: ml.quantityAP,
              unit: ml.unit as "KG" | "G" | "L" | "ML" | "EACH",
              totalCost: ml.totalCost,
              invoiceUnit: ml.invoiceUnit,
              invoiceUnitCost: ml.invoiceUnitCost,
              baseQuantity: ml.baseQuantity,
              baseUnitCost: ml.baseUnitCost,
            })),
          },
        },
        include: { lines: true },
      });

      for (const ml of matchedLines) {
        await tx.ingredient.update({
          where: { id: ml.ingredientId },
          data: {
            currentPriceAP: ml.baseUnitCost,
            priceUpdatedAt: new Date(),
          },
        });
      }

      return purchaseBatch;
    });

    const totalCost = matchedLines
      .reduce((sum, ml) => sum.plus(ml.totalCost), new Decimal(0))
      .toDecimalPlaces(2)
      .toNumber();

    return NextResponse.json(
      {
        batchId: batch.id,
        supplier: vendorName,
        invoiceRef: Doc.Number ?? null,
        invoiceDate,
        linesCreated: matchedLines.length,
        linesSkipped: unmatchedItems.length,
        totalCost,
        unmatchedItems,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleTenantError(error);
  }
}
