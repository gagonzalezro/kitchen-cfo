// src/app/api/purchases/[id]/reprocess/route.ts
// POST /api/purchases/[id]/reprocess — re-run matcher + normalizer on unmatched items
// Used after adding ingredient conversions to resolve previously unmatched lines.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { mapMeasureUnit } from "@/validators/purchaseInvoiceJson";
import {
  normalizeToBaseQuantity,
  NormalizationError,
  tryNormalizeFallback,
  packsToConversions,
} from "@/domain/purchases/normalize";
import {
  resolveIngredientMatch,
  scoreAllCandidates,
  type IngredientLite,
} from "@/domain/purchases/matcher";
import { Decimal } from "decimal.js";
import { Prisma } from "@prisma/client";

interface RawItem {
  Quantity: number;
  ReceiveQuantity: number;
  Total: number;
  ItemMeasureTypeName: string;
  ConversionRatioByReceiveType?: Record<string, number> | null;
  ReceiveTypeSelectedID?: number | null;
}

interface StoredUnmatchedItem {
  name: string;
  cleanedName: string;
  reason: string;
  candidates?: Array<{
    ingredientName: string;
    score: number;
    method: string;
  }>;
  rawItem?: RawItem;
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const { id } = await params;

    const batch = await prisma.purchaseBatch.findFirst({
      where: { id, restaurantId },
      select: { id: true, unmatchedLines: true },
    });

    if (!batch) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const storedUnmatched = (batch.unmatchedLines ?? []) as unknown as StoredUnmatchedItem[];

    console.log("[reprocess] batch:", id);
    console.log("[reprocess] unmatchedLines count:", storedUnmatched.length);
    storedUnmatched.forEach((u, i) =>
      console.log(`[reprocess] unmatched[${i}]:`, u.name, "| hasRawItem:", !!u.rawItem),
    );

    // Only reprocess items that have rawItem data (uploaded after sesión 59)
    const reprocessable = storedUnmatched.filter((u) => u.rawItem);
    const noRawData = storedUnmatched.filter((u) => !u.rawItem);

    console.log("[reprocess] reprocessable:", reprocessable.length, "| noRawData:", noRawData.length);

    if (reprocessable.length === 0) {
      console.log("[reprocess] ABORT — no items with rawItem");
      return NextResponse.json(
        {
          error: noRawData.length > 0
            ? "Unmatched items were imported before reprocessing was available. Delete and re-upload the invoice."
            : "No unmatched items to reprocess.",
        },
        { status: 400 },
      );
    }

    // Load current ingredients (with updated packs)
    const allIngredients: IngredientLite[] = (
      await prisma.ingredient.findMany({
        where: { restaurantId },
        select: { id: true, name: true, baseUnit: true, packs: { select: { packName: true, factor: true } } },
      })
    ).map((ing) => ({
      id: ing.id,
      name: ing.name,
      baseUnit: ing.baseUnit,
      conversions: packsToConversions(ing.packs),
    }));

    console.log("[reprocess] ingredients loaded:", allIngredients.length);
    allIngredients.forEach((ing) =>
      console.log(`  - "${ing.name}" (baseUnit=${ing.baseUnit}, conversions=${JSON.stringify(ing.conversions)})`),
    );

    // Re-run matcher + normalizer on each reprocessable item
    type NewLine = {
      ingredientId: string;
      quantityAP: Decimal;
      unit: string;
      totalCost: Decimal;
      invoiceUnit: string | null;
      invoiceUnitCost: Decimal | null;
      baseQuantity: Decimal;
      baseUnitCost: Decimal;
    };

    const newLines: NewLine[] = [];
    const stillUnmatched: StoredUnmatchedItem[] = [...noRawData];

    for (const item of reprocessable) {
      const raw = item.rawItem!;
      const result = resolveIngredientMatch(item.name, allIngredients);

      console.log(`[reprocess] "${item.name}" → ${result.kind}`, {
        cleanedName: result.cleanedInvoiceName,
        ...(result.kind === "matched" && {
          ingredientName: result.ingredientName,
          score: result.score,
          method: result.method,
          confidence: result.confidence,
          secondBestScore: result.secondBestScore,
        }),
        ...(result.kind === "ambiguous" && {
          candidates: result.candidates.map((c) => `${c.ingredientName}(${c.score})`).join(", "),
          reason: result.reason,
        }),
      });

      if (result.kind === "unmatched") {
        stillUnmatched.push({
          name: item.name,
          cleanedName: result.cleanedInvoiceName,
          reason: "No matching ingredient found",
          rawItem: raw,
        });
        continue;
      }

      if (result.kind === "ambiguous") {
        stillUnmatched.push({
          name: item.name,
          cleanedName: result.cleanedInvoiceName,
          reason: result.reason,
          candidates: result.candidates.map((c) => ({
            ingredientName: c.ingredientName,
            score: c.score,
            method: c.method,
          })),
          rawItem: raw,
        });
        continue;
      }

      // kind === "matched" — compute quantity using same logic as upload route
      const ingredient = allIngredients.find(
        (ing) => ing.id === result.ingredientId,
      )!;

      console.log(`[reprocess] "${item.name}" → normalize:`, {
        quantityRaw: raw.ReceiveQuantity || raw.Quantity,
        unit: mapMeasureUnit(raw.ItemMeasureTypeName),
        total: raw.Total,
        ingredientBaseUnit: ingredient.baseUnit,
        ingredientConversions: ingredient.conversions,
      });

      const selectedKey =
        raw.ReceiveTypeSelectedID != null
          ? String(raw.ReceiveTypeSelectedID)
          : "1";
      const conversionRatio =
        (raw.ConversionRatioByReceiveType?.[selectedKey] ??
          raw.ConversionRatioByReceiveType?.["1"]) ??
        1;
      const receiveQty =
        raw.ReceiveQuantity > 0 ? raw.ReceiveQuantity : raw.Quantity;
      const quantityInMeasureUnit = receiveQty * conversionRatio;

      if (quantityInMeasureUnit <= 0) {
        stillUnmatched.push({
          name: item.name,
          cleanedName: result.cleanedInvoiceName,
          reason: "Quantity is zero or negative",
          rawItem: raw,
        });
        continue;
      }

      const unit = mapMeasureUnit(raw.ItemMeasureTypeName);

      try {
        const normResult = normalizeToBaseQuantity({
          quantityAP: quantityInMeasureUnit,
          unit,
          totalCost: raw.Total,
          ingredientConversions: ingredient.conversions,
          ingredientBaseUnit: ingredient.baseUnit,
        });

        const invoiceUnitCost =
          quantityInMeasureUnit > 0
            ? new Decimal(raw.Total)
                .div(quantityInMeasureUnit)
                .toDecimalPlaces(4)
            : null;

        newLines.push({
          ingredientId: ingredient.id,
          quantityAP: new Decimal(quantityInMeasureUnit),
          unit,
          totalCost: new Decimal(raw.Total),
          invoiceUnit: raw.ItemMeasureTypeName,
          invoiceUnitCost,
          baseQuantity: normResult.baseQuantity,
          baseUnitCost: normResult.baseUnitCost,
        });
      } catch (err) {
        // Top match failed normalization — try alternative candidates
        const { candidates: allCandidates } = scoreAllCandidates(item.name, allIngredients);
        const fallback = tryNormalizeFallback({
          candidates: allCandidates,
          failedIngredientId: ingredient.id,
          quantityAP: quantityInMeasureUnit,
          unit,
          totalCost: raw.Total,
          invoiceUnit: raw.ItemMeasureTypeName,
        });

        if (fallback) {
          console.log(`[reprocess] "${item.name}" → FALLBACK to "${fallback.ingredientName}" (score: ${fallback.score})`);
          const invoiceUnitCost =
            quantityInMeasureUnit > 0
              ? new Decimal(raw.Total).div(quantityInMeasureUnit).toDecimalPlaces(4)
              : null;
          newLines.push({
            ingredientId: fallback.ingredientId,
            quantityAP: new Decimal(quantityInMeasureUnit),
            unit,
            totalCost: new Decimal(raw.Total),
            invoiceUnit: raw.ItemMeasureTypeName,
            invoiceUnitCost,
            baseQuantity: fallback.normResult.baseQuantity,
            baseUnitCost: fallback.normResult.baseUnitCost,
          });
        } else {
          const reason =
            err instanceof NormalizationError
              ? `${err.message} (matched: "${ingredient.name}")`
              : "Normalization failed";
          console.log(`[reprocess] "${item.name}" → NORMALIZATION FAILED:`, reason);
          stillUnmatched.push({
            name: item.name,
            cleanedName: result.cleanedInvoiceName,
            reason,
            rawItem: raw,
          });
        }
      }
    }

    console.log("[reprocess] RESULT: newLines:", newLines.length, "| stillUnmatched:", stillUnmatched.length);

    if (newLines.length === 0) {
      return NextResponse.json(
        {
          error: "No new matches found. Check ingredient names and conversions.",
          stillUnmatched: stillUnmatched.length,
        },
        { status: 400 },
      );
    }

    // Persist new lines + update unmatched + update ingredient prices
    await prisma.$transaction(async (tx) => {
      for (const nl of newLines) {
        await tx.purchaseLine.create({
          data: {
            purchaseBatchId: id,
            ingredientId: nl.ingredientId,
            quantityAP: nl.quantityAP,
            unit: nl.unit as "KG" | "G" | "L" | "ML" | "EACH",
            totalCost: nl.totalCost,
            invoiceUnit: nl.invoiceUnit,
            invoiceUnitCost: nl.invoiceUnitCost,
            baseQuantity: nl.baseQuantity,
            baseUnitCost: nl.baseUnitCost,
          },
        });
      }

      await tx.purchaseBatch.update({
        where: { id },
        data: {
          unmatchedLines:
            stillUnmatched.length > 0
              ? (stillUnmatched as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
        },
      });

      for (const nl of newLines) {
        await tx.ingredient.update({
          where: { id: nl.ingredientId },
          data: {
            currentPriceAP: nl.baseUnitCost,
            priceUpdatedAt: new Date(),
          },
        });
      }
    });

    return NextResponse.json({
      linesCreated: newLines.length,
      stillUnmatched: stillUnmatched.length,
    });
  } catch (error) {
    return handleTenantError(error);
  }
}
