// src/app/api/purchases/[id]/reprocess/route.ts
// POST /api/purchases/[id]/reprocess — re-run matcher + normalizer on unmatched items
// Used after adding ingredient conversions to resolve previously unmatched lines.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { handleTenantError, TenantError } from "@/lib/tenant";
import { requirePermission } from "@/lib/route-guards";
import { mapMeasureUnit } from "@/validators/purchaseInvoiceJson";
import {
  normalizeToBaseQuantity,
  NormalizationError,
  tryNormalizeFallback,
  mergeConversions,
  packsToConversions,
} from "@/domain/purchases/normalize";
import {
  createIngredientMatcher,
  type IngredientLite,
} from "@/domain/purchases/matcher";
import { Decimal } from "decimal.js";
import { autoInvalidateVerification } from "@/services/purchases/verification-service";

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
    const { restaurantId, brandId, userId } = await requirePermission("purchases:write");
    const { id } = await params;

    const batch = await prisma.purchaseBatch.findFirst({
      where: { id, restaurantId },
      select: { id: true, unmatchedLines: true },
    });

    if (!batch) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const storedUnmatched = (batch.unmatchedLines ?? []) as unknown as StoredUnmatchedItem[];

    console.log("[reprocess] batch:", id, "unmatchedLines:", storedUnmatched.length);

    // Only reprocess items that have rawItem data (uploaded after sesión 59)
    const reprocessable = storedUnmatched.filter((u) => u.rawItem);
    const noRawData = storedUnmatched.filter((u) => !u.rawItem);

    if (reprocessable.length === 0) {
      return NextResponse.json(
        {
          error: noRawData.length > 0
            ? "Unmatched items were imported before reprocessing was available. Delete and re-upload the invoice."
            : "No unmatched items to reprocess.",
        },
        { status: 400 },
      );
    }

    // Load current brand ingredients (with updated packs)
    const allIngredients: IngredientLite[] = (
      await prisma.ingredient.findMany({
        where: { restaurantId: brandId },
        select: { id: true, name: true, baseUnit: true, conversions: true, packs: { select: { packName: true, factor: true } } },
      })
    ).map((ing) => ({
      id: ing.id,
      name: ing.name,
      baseUnit: ing.baseUnit,
      conversions: mergeConversions(
        (ing.conversions as Record<string, number> | null | undefined) ?? null,
        packsToConversions(ing.packs),
      ),
    }));

    const matcher = createIngredientMatcher(allIngredients);
    console.log("[reprocess] ingredients loaded:", allIngredients.length);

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
      const result = matcher.resolveIngredientMatch(item.name);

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
        const { candidates: allCandidates } = matcher.scoreAllCandidates(item.name);
        const fallback = tryNormalizeFallback({
          candidates: allCandidates,
          failedIngredientId: ingredient.id,
          quantityAP: quantityInMeasureUnit,
          unit,
          totalCost: raw.Total,
          invoiceUnit: raw.ItemMeasureTypeName,
        });

        if (fallback) {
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
    // If the batch was verified, auto-invalidate since lines are being added
    //
    // G2 race closure: lock the batch row first (ordered single row, no
    // deadlock risk) so a concurrent price-attribution assessment holding
    // FOR UPDATE serializes against us: either it committed first (we then
    // see its claimed state and auto-invalidate — claims stay reserved) or
    // it runs after us (it re-verifies post-invalidation → no benefit).
    // A second concurrent reprocess is detected via optimistic version
    // check on unmatchedLines: if the batch changed since the matcher ran
    // outside, abort instead of double-adding lines.
    const unmatchedSnapshot = JSON.stringify(storedUnmatched);
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "PurchaseBatch" WHERE "id" = ${id} FOR UPDATE`;
      const locked = await tx.purchaseBatch.findUnique({
        where: { id },
        select: { unmatchedLines: true, verifiedAt: true, verifiedBy: true },
      });
      if (!locked) throw new TenantError("Not found", 404);
      const lockedSnapshot = JSON.stringify(locked.unmatchedLines ?? []);
      if (lockedSnapshot !== unmatchedSnapshot) {
        throw new TenantError(
          "Batch changed during processing — retry reprocess",
          409,
        );
      }
      // Check if batch is verified before modifying
      const batchForInvalidation = { verifiedAt: locked.verifiedAt, verifiedBy: locked.verifiedBy };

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

      // Auto-invalidate verification if batch was verified
      if (batchForInvalidation?.verifiedAt && batchForInvalidation?.verifiedBy) {
        await tx.purchaseBatch.update({
          where: { id },
          data: { verifiedAt: null, verifiedBy: null },
        });
await tx.purchaseBatchVerificationAudit.create({
          data: {
            restaurantId,
            purchaseBatchId: id,
            kind: "INVALIDATED_AUTO",
            actor: userId,
            reason: "Purchase lines added via reprocess — verification invalidated",
            evidenceSnapshot: Prisma.JsonNull,
          },
        });
      }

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
