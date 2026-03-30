// src/app/api/purchases/upload/validate/route.ts
// POST /api/purchases/upload/validate — preview matching without persistence.

import { NextRequest, NextResponse } from "next/server";
import { preparePurchaseUpload } from "@/application/usecases/purchases/prepare-purchase-upload";
import { handleApiRouteError } from "@/lib/api-route-error";
import { createRouteLogger } from "@/lib/logger";
import { MAX_UPLOAD_BYTES } from "@/lib/sanitize";
import { requireTenantRestaurantId } from "@/lib/tenant";

async function readValidationPayload(request: NextRequest) {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    return {
      tooLarge: false as const,
      fileBuffer: undefined,
      rawPayload: await request.json(),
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
      fileBuffer: undefined,
      rawPayload: undefined,
    };
  }

  return {
    tooLarge: false as const,
    fileBuffer: await file.arrayBuffer(),
    rawPayload: undefined,
  };
}

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/purchases/upload/validate", request);
  log.info("start");

  try {
    const { restaurantId, brandId } = await requireTenantRestaurantId();
    const payload = await readValidationPayload(request);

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

    log.done({
      totalItems: prepared.totalItems,
      matchedLines: prepared.matchedLines.length,
      unmatchedItems: prepared.unmatchedItems.length,
    });

    return NextResponse.json({
      supplier: prepared.vendorName,
      supplierExists: prepared.supplier.exists,
      invoiceDate: prepared.invoiceDate,
      invoiceRef: prepared.invoiceRef,
      totalItems: prepared.totalItems,
      matchedLines: prepared.matchedLines.length,
      unmatchedItems: prepared.unmatchedItems,
      matchSummary: prepared.matchSummary,
      duplicateBatch: prepared.duplicateBatch,
    });
  } catch (error) {
    log.error("failed", error);
    return handleApiRouteError(error, "Purchase validation failed");
  }
}
