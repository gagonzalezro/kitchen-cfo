// src/app/api/purchases/upload/route.ts
// POST /api/purchases/upload — invoice upload or scanned JSON confirmation.

import { Decimal } from "decimal.js";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { preparePurchaseUpload } from "@/application/usecases/purchases/prepare-purchase-upload";
import { prisma } from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";
import { handleApiRouteError } from "@/lib/api-route-error";
import { MAX_UPLOAD_BYTES } from "@/lib/sanitize";
import { requirePermission } from "@/lib/route-guards";

async function readJsonWithLimit(request: NextRequest) {
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_UPLOAD_BYTES) {
    return { tooLarge: true as const, rawPayload: undefined };
  }

  const reader = request.body?.getReader();
  if (!reader) {
    throw new Error("No JSON body provided");
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;

    totalBytes += value.byteLength;
    if (totalBytes > MAX_UPLOAD_BYTES) {
      await reader.cancel().catch(() => undefined);
      return { tooLarge: true as const, rawPayload: undefined };
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return {
      tooLarge: false as const,
      rawPayload: JSON.parse(new TextDecoder().decode(bytes)) as unknown,
    };
  } catch {
    throw new Error("Invalid JSON body");
  }
}

async function readPurchasePayload(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const jsonPayload = await readJsonWithLimit(request);
    return {
      tooLarge: jsonPayload.tooLarge,
      fileName: null,
      fileBuffer: undefined,
      rawPayload: jsonPayload.rawPayload,
    };
  }

  const formData = await request.formData();
  const file = formData.get("file") as File | null;

  if (!file) {
    throw new Error("No file provided");
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      tooLarge: true as const,
      fileName: file.name,
      fileBuffer: undefined,
      rawPayload: undefined,
    };
  }

  return {
    tooLarge: false as const,
    fileName: file.name,
    fileBuffer: await file.arrayBuffer(),
    rawPayload: undefined,
  };
}

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/purchases/upload", request);
  log.info("start");

  try {
    const { restaurantId, brandId } = await requirePermission("purchases:write");
    const payload = await readPurchasePayload(request);

    if (payload.tooLarge) {
      return NextResponse.json(
        { error: "File too large (max 10 MB)" },
        { status: 413 },
      );
    }

    const prepared = await preparePurchaseUpload({
      restaurantId,
      brandId,
      fileBuffer: payload.fileBuffer,
      rawPayload: payload.rawPayload,
    });

    if (prepared.fileHash && prepared.duplicateBatch) {
      return NextResponse.json(
        {
          error: "Duplicate file",
          message: `This invoice was already uploaded on ${prepared.duplicateBatch.importedAt.slice(0, 10)}`,
          existingBatchId: prepared.duplicateBatch.id,
        },
        { status: 409 },
      );
    }

    if (prepared.matchedLines.length === 0) {
      return NextResponse.json(
        {
          error:
            "No purchase lines could be matched to ingredients. Check ingredient names match your invoice items.",
          unmatchedItems: prepared.unmatchedItems,
          matchSummary: prepared.matchSummary,
        },
        { status: 400 },
      );
    }

    const supplierId =
      prepared.supplier.id ??
      (
        await prisma.supplier.create({
          data: { restaurantId: brandId, name: prepared.vendorName },
          select: { id: true },
        })
      ).id;

    const batch = await prisma.$transaction(async (tx) => {
      const purchaseBatch = await tx.purchaseBatch.create({
        data: {
          restaurantId,
          supplierId,
          invoiceDate: new Date(prepared.invoiceDate),
          invoiceRef: prepared.invoiceRef,
          fileHash: prepared.fileHash,
          unmatchedLines:
            prepared.unmatchedItems.length > 0
              ? (prepared.unmatchedItems as unknown as Prisma.InputJsonValue)
              : undefined,
          lines: {
            create: prepared.matchedLines.map((line) => ({
              ingredientId: line.ingredientId,
              quantityAP: line.quantityAP,
              unit: line.unit,
              totalCost: line.totalCost,
              invoiceUnit: line.invoiceUnit,
              invoiceUnitCost: line.invoiceUnitCost,
              baseQuantity: line.baseQuantity,
              baseUnitCost: line.baseUnitCost,
            })),
          },
        },
        include: { lines: true },
      });

      const priceUpdates = new Map<string, Decimal>();
      for (const line of prepared.matchedLines) {
        priceUpdates.set(line.ingredientId, line.baseUnitCost);
      }

      for (const [ingredientId, baseUnitCost] of priceUpdates) {
        await tx.ingredient.update({
          where: { id: ingredientId },
          data: { currentPriceAP: baseUnitCost, priceUpdatedAt: new Date() },
        });
      }

      return purchaseBatch;
    });

    const totalCost = prepared.matchedLines
      .reduce((sum, line) => sum.plus(line.totalCost), new Decimal(0))
      .toDecimalPlaces(2)
      .toNumber();

    log.done({
      linesCreated: prepared.matchedLines.length,
      linesSkipped: prepared.unmatchedItems.length,
      totalCost,
    });

    return NextResponse.json(
      {
        batchId: batch.id,
        supplier: prepared.vendorName,
        invoiceRef: prepared.invoiceRef,
        invoiceDate: prepared.invoiceDate,
        linesCreated: prepared.matchedLines.length,
        linesSkipped: prepared.unmatchedItems.length,
        totalCost,
        matchSummary: prepared.matchSummary,
        unmatchedItems: prepared.unmatchedItems,
      },
      { status: 201 },
    );
  } catch (error) {
    log.error("failed", error);
    return handleApiRouteError(error, "Purchase upload failed");
  }
}
