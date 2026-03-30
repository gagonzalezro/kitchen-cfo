// src/app/api/sales/upload/validate/route.ts
// POST /api/sales/upload/validate — preflight validation without persistence.

import { NextRequest, NextResponse } from "next/server";
import { prepareSalesUpload } from "@/application/usecases/sales/prepare-sales-upload";
import { handleApiRouteError } from "@/lib/api-route-error";
import { createRouteLogger } from "@/lib/logger";
import { MAX_UPLOAD_BYTES } from "@/lib/sanitize";
import { requireTenantRestaurantId } from "@/lib/tenant";

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/sales/upload/validate", request);
  log.info("start");

  try {
    const { restaurantId, brandId } = await requireTenantRestaurantId();
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "File too large (max 10 MB)" },
        { status: 413 },
      );
    }

    const prepared = await prepareSalesUpload({
      fileName: file.name,
      fileBuffer: await file.arrayBuffer(),
      restaurantId,
      brandId,
    });

    const linesRejected =
      prepared.filteredRows.length - prepared.mappedRows.length;

    log.done({
      totalRows: prepared.totalRows,
      mappedRows: prepared.mappedRows.length,
      linesRejected,
    });

    return NextResponse.json({
      format: prepared.format,
      totalRows: prepared.totalRows,
      validRows: prepared.filteredRows.length,
      mappedRows: prepared.mappedRows.length,
      linesRejected,
      weekStart: prepared.weekStart,
      weekEnd: prepared.weekEnd,
      duplicateBatch: prepared.duplicateBatch,
      unmappedItems: prepared.unmappedItems,
    });
  } catch (error) {
    log.error("failed", error);
    return handleApiRouteError(error, "Sales validation failed");
  }
}
