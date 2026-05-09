// src/app/api/sales/upload/route.ts
// POST /api/sales/upload — multipart file upload with shared preflight parsing.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createRouteLogger } from "@/lib/logger";
import { handleApiRouteError } from "@/lib/api-route-error";
import { MAX_UPLOAD_BYTES } from "@/lib/sanitize";
import { requirePermission } from "@/lib/route-guards";
import { prepareSalesUpload } from "@/application/usecases/sales/prepare-sales-upload";

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/sales/upload", request);
  log.info("start");

  try {
    const { restaurantId, brandId } = await requirePermission("sales:write");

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

    if (prepared.duplicateBatch) {
      return NextResponse.json(
        {
          error: "Duplicate file",
          message: `This file was already uploaded on ${prepared.duplicateBatch.importedAt.slice(0, 10)}`,
          existingBatchId: prepared.duplicateBatch.id,
        },
        { status: 409 },
      );
    }

    if (prepared.mappedRows.length === 0) {
      return NextResponse.json(
        {
          error: "No mapped sales lines found. Add POS items before uploading.",
          unmappedItems: prepared.unmappedItems,
          format: prepared.format,
        },
        { status: 400 },
      );
    }

    const batch = await prisma.salesBatch.create({
      data: {
        restaurantId,
        weekStart: new Date(prepared.weekStart),
        weekEnd: new Date(prepared.weekEnd),
        source: prepared.format === "json" ? "API" : "CSV_UPLOAD",
        fileHash: prepared.fileHash,
      },
    });

    const createdLines = await prisma.salesLine.createManyAndReturn({
      data: prepared.mappedRows.map((row) => ({
        salesBatchId: batch.id,
        posItemId: row.posItemId,
        date: new Date(row.date),
        quantity: row.quantity,
        revenue: row.revenue,
      })),
      select: { id: true, posItemId: true, quantity: true },
    });

    const recipeRows: Array<{
      salesLineId: string;
      recipeId: string;
      recipeUnits: number;
    }> = [];

    for (const line of createdLines) {
      for (const recipe of prepared.recipeFactorsByPosItemId.get(line.posItemId) ?? []) {
        recipeRows.push({
          salesLineId: line.id,
          recipeId: recipe.recipeId,
          recipeUnits: Number(line.quantity) * Number(recipe.recipeFactor),
        });
      }
    }

    if (recipeRows.length > 0) {
      await prisma.salesLineRecipe.createMany({ data: recipeRows });
    }

    const linesRejected =
      prepared.filteredRows.length - prepared.mappedRows.length;

    log.done({
      linesImported: createdLines.length,
      linesRejected,
      format: prepared.format,
    });

    return NextResponse.json(
      {
        batchId: batch.id,
        linesImported: createdLines.length,
        linesRejected,
        unmappedItems: prepared.unmappedItems,
        format: prepared.format,
        weekStart: prepared.weekStart,
        weekEnd: prepared.weekEnd,
      },
      { status: 201 },
    );
  } catch (error) {
    log.error("failed", error);
    return handleApiRouteError(error, "Sales upload failed");
  }
}
