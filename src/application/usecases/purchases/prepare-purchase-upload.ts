// src/application/usecases/purchases/prepare-purchase-upload.ts
// Shared parser + matcher for purchase upload and preflight validation.

import { createHash } from "crypto";
import { Decimal } from "decimal.js";
import { prisma } from "@/lib/db";
import { isCalendarDate } from "@/validators/inputPrimitives";
import {
  PurchaseInvoiceJsonSchema,
  parseInvoiceDate,
  type PurchaseInvoiceJson,
} from "@/validators/purchaseInvoiceJson";
import {
  normalizeToBaseQuantity,
  NormalizationError,
  mergeConversions,
  packsToConversions,
  tryNormalizeFallback,
} from "@/domain/purchases/normalize";
import {
  createIngredientMatcher,
  type IngredientLite,
  type MatchConfidence,
  type MatchMethod,
} from "@/domain/purchases/matcher";

type RawItem = {
  Quantity: number;
  ReceiveQuantity: number;
  Total: number;
  ItemMeasureTypeName: string;
  ConversionRatioByReceiveType?: Record<string, number> | null;
  ReceiveTypeSelectedID?: number | null;
};

export interface UnmatchedPurchaseItem {
  name: string;
  cleanedName: string;
  reason: string;
  candidates?: Array<{
    ingredientName: string;
    score: number;
    method: string;
  }>;
  rawItem: RawItem;
}

export interface MatchedPurchaseLine {
  ingredientId: string;
  quantityAP: Decimal;
  unit: "KG" | "G" | "L" | "ML" | "EACH";
  totalCost: Decimal;
  invoiceUnit: string | null;
  invoiceUnitCost: Decimal | null;
  baseQuantity: Decimal;
  baseUnitCost: Decimal;
  rawInvoiceName: string;
  cleanedInvoiceName: string;
  matchMethod: MatchMethod;
  matchScore: number;
  matchConfidence: MatchConfidence;
  secondBestScore: number;
}

export interface PreparedPurchaseUpload {
  fileHash: string | null;
  duplicateBatch: { id: string; importedAt: string } | null;
  invoiceDate: string;
  invoiceRef: string | null;
  vendorName: string;
  supplier: {
    id: string | null;
    exists: boolean;
  };
  totalItems: number;
  matchedLines: MatchedPurchaseLine[];
  unmatchedItems: UnmatchedPurchaseItem[];
  matchSummary: {
    high: number;
    medium: number;
    ambiguous: number;
    unmatched: number;
  };
}

function extractRawItem(item: PurchaseInvoiceJson["Items"][number]): RawItem {
  return {
    Quantity: item.Quantity,
    ReceiveQuantity: item.ReceiveQuantity,
    Total: item.Total,
    ItemMeasureTypeName: item.ItemMeasureTypeName,
    ConversionRatioByReceiveType: item.ConversionRatioByReceiveType,
    ReceiveTypeSelectedID: item.ReceiveTypeSelectedID,
  };
}

function parsePurchasePayload(raw: unknown): PurchaseInvoiceJson {
  const parsed = PurchaseInvoiceJsonSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error("JSON validation failed");
  }
  return parsed.data;
}

export async function preparePurchaseUpload(params: {
  brandId: string;
  restaurantId: string;
  fileBuffer?: ArrayBuffer;
  rawPayload?: unknown;
}): Promise<PreparedPurchaseUpload> {
  const { brandId, restaurantId, fileBuffer, rawPayload } = params;
  const fileHash = fileBuffer
    ? createHash("sha256").update(Buffer.from(fileBuffer)).digest("hex")
    : null;

  const duplicateBatch = fileHash
    ? await prisma.purchaseBatch.findFirst({
        where: { restaurantId, fileHash },
        select: { id: true, importedAt: true },
      })
    : null;

  const raw = rawPayload ??
    (() => {
      if (!fileBuffer) {
        throw new Error("No invoice payload provided");
      }
      try {
        return JSON.parse(new TextDecoder().decode(fileBuffer));
      } catch {
        throw new Error("Invalid JSON file");
      }
    })();

  const { Doc, Items } = parsePurchasePayload(raw);
  const invoiceDate = parseInvoiceDate(Doc.Date);
  if (!isCalendarDate(invoiceDate)) {
    throw new Error(`Could not parse invoice date: "${Doc.Date}"`);
  }

  const vendorName = Doc.VendorName.trim();
  const supplier = await prisma.supplier.findFirst({
    where: {
      restaurantId: brandId,
      name: { equals: vendorName, mode: "insensitive" },
    },
    select: { id: true },
  });

  const allIngredients: IngredientLite[] = (
    await prisma.ingredient.findMany({
      where: { restaurantId: brandId },
      select: {
        id: true,
        name: true,
        baseUnit: true,
        conversions: true,
        packs: { select: { packName: true, factor: true } },
      },
    })
  ).map((ingredient) => ({
    id: ingredient.id,
    name: ingredient.name,
    baseUnit: ingredient.baseUnit,
    conversions: mergeConversions(
      (ingredient.conversions as Record<string, number> | null | undefined) ?? null,
      packsToConversions(ingredient.packs),
    ),
  }));

  const matcher = createIngredientMatcher(allIngredients);
  const matchedLines: MatchedPurchaseLine[] = [];
  const unmatchedItems: UnmatchedPurchaseItem[] = [];
  const matchSummary = { high: 0, medium: 0, ambiguous: 0, unmatched: 0 };

  for (const item of Items) {
    if (!item.Name?.trim()) continue;

    const result = matcher.resolveIngredientMatch(item.Name);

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
        candidates: result.candidates.map((candidate) => ({
          ingredientName: candidate.ingredientName,
          score: candidate.score,
          method: candidate.method,
        })),
        rawItem: extractRawItem(item),
      });
      continue;
    }

    if (result.confidence === "HIGH") matchSummary.high++;
    else matchSummary.medium++;

    const ingredient = allIngredients.find(
      (candidate) => candidate.id === result.ingredientId,
    );
    if (!ingredient) continue;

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

    const unit = item.ItemMeasureTypeName.toLowerCase().trim();
    const mappedUnit =
      unit === "kg" || unit === "kgs" || unit === "kilogram"
        ? "KG"
        : unit === "l" || unit === "lt" || unit === "ltr" || unit === "litre" || unit === "liter"
          ? "L"
          : unit === "gr" || unit === "g" || unit === "gram" || unit === "grams"
            ? "G"
            : unit === "ml" || unit === "millilitre" || unit === "milliliter"
              ? "ML"
              : "EACH";

    try {
      const normResult = normalizeToBaseQuantity({
        quantityAP: quantityInMeasureUnit,
        unit: mappedUnit,
        totalCost: item.Total,
        ingredientConversions: ingredient.conversions,
        ingredientBaseUnit: ingredient.baseUnit,
      });

      matchedLines.push({
        ingredientId: ingredient.id,
        quantityAP: new Decimal(quantityInMeasureUnit),
        unit: mappedUnit,
        totalCost: new Decimal(item.Total),
        invoiceUnit: item.ItemMeasureTypeName,
        invoiceUnitCost:
          quantityInMeasureUnit > 0
            ? new Decimal(item.Total)
                .div(quantityInMeasureUnit)
                .toDecimalPlaces(4)
            : null,
        baseQuantity: normResult.baseQuantity,
        baseUnitCost: normResult.baseUnitCost,
        rawInvoiceName: item.Name,
        cleanedInvoiceName: result.cleanedInvoiceName,
        matchMethod: result.method,
        matchScore: result.score,
        matchConfidence: result.confidence,
        secondBestScore: result.secondBestScore,
      });
    } catch (error) {
      const { candidates } = matcher.scoreAllCandidates(item.Name);
      const fallback = tryNormalizeFallback({
        candidates,
        failedIngredientId: ingredient.id,
        quantityAP: quantityInMeasureUnit,
        unit: mappedUnit,
        totalCost: item.Total,
        invoiceUnit: item.ItemMeasureTypeName,
      });

      if (fallback) {
        matchedLines.push({
          ingredientId: fallback.ingredientId,
          quantityAP: new Decimal(quantityInMeasureUnit),
          unit: mappedUnit,
          totalCost: new Decimal(item.Total),
          invoiceUnit: item.ItemMeasureTypeName,
          invoiceUnitCost:
            quantityInMeasureUnit > 0
              ? new Decimal(item.Total)
                  .div(quantityInMeasureUnit)
                  .toDecimalPlaces(4)
              : null,
          baseQuantity: fallback.normResult.baseQuantity,
          baseUnitCost: fallback.normResult.baseUnitCost,
          rawInvoiceName: item.Name,
          cleanedInvoiceName: result.cleanedInvoiceName,
          matchMethod: fallback.method as MatchMethod,
          matchScore: fallback.score,
          matchConfidence: "MEDIUM",
          secondBestScore: result.secondBestScore,
        });
      } else {
        unmatchedItems.push({
          name: item.Name,
          cleanedName: result.cleanedInvoiceName,
          reason:
            error instanceof NormalizationError
              ? `${error.message} (matched: "${ingredient.name}")`
              : "Normalization failed",
          rawItem: extractRawItem(item),
        });
      }
    }
  }

  return {
    fileHash,
    duplicateBatch: duplicateBatch
      ? {
          id: duplicateBatch.id,
          importedAt: duplicateBatch.importedAt.toISOString(),
        }
      : null,
    invoiceDate,
    invoiceRef: Doc.Number ?? null,
    vendorName,
    supplier: {
      id: supplier?.id ?? null,
      exists: Boolean(supplier),
    },
    totalItems: Items.length,
    matchedLines,
    unmatchedItems,
    matchSummary,
  };
}
