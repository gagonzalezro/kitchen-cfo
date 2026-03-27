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
  tryNormalizeFallback,
  packsToConversions,
} from "@/domain/purchases/normalize";
import {
  resolveIngredientMatch,
  scoreAllCandidates,
  type IngredientLite,
  type MatchConfidence,
  type MatchMethod,
} from "@/domain/purchases/matcher";
import { Decimal } from "decimal.js";
import { createRouteLogger } from "@/lib/logger";

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/purchases/upload", request);
  log.info("start");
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
        { status: 409 },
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
        { status: 400 },
      );
    }

    const { Doc, Items } = parsed.data;

    // Resolve invoice date
    const invoiceDate = parseInvoiceDate(Doc.Date);
    if (isNaN(Date.parse(invoiceDate))) {
      return NextResponse.json(
        { error: `Could not parse invoice date: "${Doc.Date}"` },
        { status: 400 },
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

    console.log("[upload] ingredients loaded:", allIngredients.length);
    allIngredients.forEach((ing) =>
      console.log(`  - "${ing.name}" (baseUnit=${ing.baseUnit}, conversions=${JSON.stringify(ing.conversions)})`),
    );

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
      // Audit fields (in-memory only, not persisted to DB)
      rawInvoiceName: string;
      cleanedInvoiceName: string;
      matchMethod: MatchMethod;
      matchScore: number;
      matchConfidence: MatchConfidence;
      secondBestScore: number;
    };

    type RawItem = {
      Quantity: number;
      ReceiveQuantity: number;
      Total: number;
      ItemMeasureTypeName: string;
      ConversionRatioByReceiveType?: Record<string, number> | null;
      ReceiveTypeSelectedID?: number | null;
    };

    type UnmatchedItem = {
      name: string;
      cleanedName: string;
      reason: string;
      candidates?: Array<{
        ingredientName: string;
        score: number;
        method: string;
      }>;
      /** Raw MarketMan item data — stored for reprocessing */
      rawItem: RawItem;
    };

    const matchedLines: MatchedLine[] = [];
    const unmatchedItems: UnmatchedItem[] = [];
    const matchSummary = { high: 0, medium: 0, ambiguous: 0, unmatched: 0 };

    const extractRawItem = (item: (typeof Items)[number]): RawItem => ({
      Quantity: item.Quantity,
      ReceiveQuantity: item.ReceiveQuantity,
      Total: item.Total,
      ItemMeasureTypeName: item.ItemMeasureTypeName,
      ConversionRatioByReceiveType: item.ConversionRatioByReceiveType,
      ReceiveTypeSelectedID: item.ReceiveTypeSelectedID,
    });

    for (const item of Items) {
      if (!item.Name?.trim()) continue;

      const result = resolveIngredientMatch(item.Name, allIngredients);

      console.log(`[upload] "${item.Name}" → ${result.kind}`, {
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
        }),
      });

      if (result.kind === "unmatched") {
        matchSummary.unmatched++;
        unmatchedItems.push({
          name: item.Name,
          cleanedName: result.cleanedInvoiceName,
          reason: "No matching ingredient found",
          rawItem: extractRawItem(item),
        });
        continue;
      }

      if (result.kind === "ambiguous") {
        matchSummary.ambiguous++;
        unmatchedItems.push({
          name: item.Name,
          cleanedName: result.cleanedInvoiceName,
          reason: result.reason,
          candidates: result.candidates.map((c) => ({
            ingredientName: c.ingredientName,
            score: c.score,
            method: c.method,
          })),
          rawItem: extractRawItem(item),
        });
        continue;
      }

      // kind === "matched"
      if (result.confidence === "HIGH") matchSummary.high++;
      else matchSummary.medium++;

      const ingredient = allIngredients.find(
        (ing) => ing.id === result.ingredientId,
      )!;

      // Compute quantity in measure unit.
      // MarketMan uses ReceiveTypeSelectedID to indicate which key in
      // ConversionRatioByReceiveType to use (0 is valid — don't coerce with ||)
      const selectedKey =
        item.ReceiveTypeSelectedID != null
          ? String(item.ReceiveTypeSelectedID)
          : "1";
      const conversionRatio =
        (item.ConversionRatioByReceiveType?.[selectedKey] ??
          item.ConversionRatioByReceiveType?.["1"]) ??
        1;
      const receiveQty =
        item.ReceiveQuantity > 0 ? item.ReceiveQuantity : item.Quantity;
      const quantityInMeasureUnit = receiveQty * conversionRatio;

      if (quantityInMeasureUnit <= 0) {
        unmatchedItems.push({
          name: item.Name,
          cleanedName: result.cleanedInvoiceName,
          reason: "Quantity is zero or negative",
          rawItem: extractRawItem(item),
        });
        continue;
      }

      const unit = mapMeasureUnit(item.ItemMeasureTypeName);
      const totalCost = item.Total;

      try {
        const normResult = normalizeToBaseQuantity({
          quantityAP: quantityInMeasureUnit,
          unit,
          totalCost,
          ingredientConversions: ingredient.conversions,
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
          baseQuantity: normResult.baseQuantity,
          baseUnitCost: normResult.baseUnitCost,
          rawInvoiceName: item.Name,
          cleanedInvoiceName: result.cleanedInvoiceName,
          matchMethod: result.method,
          matchScore: result.score,
          matchConfidence: result.confidence,
          secondBestScore: result.secondBestScore,
        });
      } catch (err) {
        // Top match failed normalization — try alternative candidates
        const { candidates: allCandidates } = scoreAllCandidates(item.Name, allIngredients);
        const fallback = tryNormalizeFallback({
          candidates: allCandidates,
          failedIngredientId: ingredient.id,
          quantityAP: quantityInMeasureUnit,
          unit,
          totalCost,
          invoiceUnit: item.ItemMeasureTypeName,
        });

        if (fallback) {
          console.log(`[upload] "${item.Name}" → FALLBACK to "${fallback.ingredientName}" (score: ${fallback.score})`);
          const invoiceUnitCost =
            quantityInMeasureUnit > 0
              ? new Decimal(totalCost).div(quantityInMeasureUnit).toDecimalPlaces(4)
              : null;
          matchedLines.push({
            ingredientId: fallback.ingredientId,
            quantityAP: new Decimal(quantityInMeasureUnit),
            unit,
            totalCost: new Decimal(totalCost),
            invoiceUnit: item.ItemMeasureTypeName,
            invoiceUnitCost,
            baseQuantity: fallback.normResult.baseQuantity,
            baseUnitCost: fallback.normResult.baseUnitCost,
            rawInvoiceName: item.Name,
            cleanedInvoiceName: result.cleanedInvoiceName,
            matchMethod: fallback.method as MatchMethod,
            matchScore: fallback.score,
            matchConfidence: "MEDIUM" as MatchConfidence,
            secondBestScore: result.secondBestScore,
          });
        } else {
          const reason =
            err instanceof NormalizationError
              ? `${err.message} (matched: "${ingredient.name}")`
              : "Normalization failed";
          console.log(`[upload] "${item.Name}" → NORMALIZATION FAILED:`, reason, {
            unit,
            ingredientBaseUnit: ingredient.baseUnit,
            ingredientConversions: ingredient.conversions,
          });
          unmatchedItems.push({
            name: item.Name,
            cleanedName: result.cleanedInvoiceName,
            reason,
            rawItem: extractRawItem(item),
          });
        }
      }
    }

    if (matchedLines.length === 0) {
      return NextResponse.json(
        {
          error:
            "No purchase lines could be matched to ingredients. Check ingredient names match your invoice items.",
          unmatchedItems,
          matchSummary,
        },
        { status: 400 },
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
          unmatchedLines:
            unmatchedItems.length > 0 ? unmatchedItems : undefined,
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

    // Debug matches for pilot-phase auditing
    const debugMatches = matchedLines.map((ml) => ({
      rawName: ml.rawInvoiceName,
      cleanedName: ml.cleanedInvoiceName,
      matchedIngredient: allIngredients.find(
        (ing) => ing.id === ml.ingredientId,
      )?.name,
      score: ml.matchScore,
      method: ml.matchMethod,
      confidence: ml.matchConfidence,
      secondBestScore: ml.secondBestScore,
    }));

    log.done({ linesCreated: matchedLines.length, linesSkipped: unmatchedItems.length, totalCost });

    return NextResponse.json(
      {
        batchId: batch.id,
        supplier: vendorName,
        invoiceRef: Doc.Number ?? null,
        invoiceDate,
        linesCreated: matchedLines.length,
        linesSkipped: unmatchedItems.length,
        totalCost,
        matchSummary,
        debugMatches,
        unmatchedItems,
      },
      { status: 201 },
    );
  } catch (error) {
    log.error("failed", error);
    return handleTenantError(error);
  }
}
