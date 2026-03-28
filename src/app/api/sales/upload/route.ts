// src/app/api/sales/upload/route.ts
// POST /api/sales/upload — multipart file upload
// Auto-detects CSV vs POS JSON format.
// Creates SalesBatch + SalesLines + SalesLineRecipe decomposition.

import { createHash } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { SalesCsvSchema } from "@/validators/salesCsv";
import {
  PosJsonSchema,
  filterValidTransactions,
  parseRecordDate,
} from "@/validators/salesJson";
import { createRouteLogger } from "@/lib/logger";
import { MAX_UPLOAD_BYTES } from "@/lib/sanitize";
import { splitCsvLine } from "@/lib/parse-file";

export async function POST(request: NextRequest) {
  const log = createRouteLogger("/api/sales/upload", request);
  log.info("start");
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File too large (max 10 MB)" }, { status: 413 });
    }

    const fileBuffer = await file.arrayBuffer();
    const fileHash = createHash("sha256")
      .update(Buffer.from(fileBuffer))
      .digest("hex");

    // Check for existing batch with same hash (duplicate prevention)
    const existing = await prisma.salesBatch.findFirst({
      where: { restaurantId, fileHash },
    });
    if (existing) {
      return NextResponse.json(
        {
          error: "Duplicate file",
          message: `This file was already uploaded on ${existing.importedAt.toISOString().slice(0, 10)}`,
          existingBatchId: existing.id,
        },
        { status: 409 }
      );
    }

    const text = new TextDecoder().decode(fileBuffer);
    const isJson =
      file.name.endsWith(".json") || text.trimStart().startsWith("{");

    let format: "csv" | "json";
    let salesRows: Array<{
      date: string;
      posCode: string;
      itemName: string;
      quantity: number;
      revenue: number;
    }>;

    if (isJson) {
      // ─── Parse JSON POS format ───
      format = "json";
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        return NextResponse.json(
          { error: "Invalid JSON file" },
          { status: 400 }
        );
      }

      const parsed = PosJsonSchema.safeParse(raw);
      if (!parsed.success) {
        return NextResponse.json(
          { error: "JSON validation failed", details: parsed.error.flatten() },
          { status: 400 }
        );
      }

      const validTx = filterValidTransactions(parsed.data.Transactions);
      salesRows = validTx.map((tx) => ({
        date: parseRecordDate(tx.RecordDate),
        posCode: tx.DishPOSCode,
        itemName: tx.DishNameString,
        quantity: Math.round(tx.Quantity), // POS sends 1.0
        revenue: tx.TotalPriceWithVAT,
      }));
    } else {
      // ─── Parse CSV format ───
      format = "csv";
      const lines = text.trim().split("\n");
      if (lines.length < 2) {
        return NextResponse.json(
          { error: "CSV must have header + at least 1 data row" },
          { status: 400 }
        );
      }

      const headers = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
      const requiredHeaders = [
        "date",
        "pos_item_code",
        "item_name",
        "quantity",
        "revenue",
      ];
      const missingHeaders = requiredHeaders.filter(
        (h) => !headers.includes(h)
      );
      if (missingHeaders.length > 0) {
        return NextResponse.json(
          { error: `Missing CSV columns: ${missingHeaders.join(", ")}` },
          { status: 400 }
        );
      }

      const rawRows = lines.slice(1).map((line) => {
        const values = splitCsvLine(line);
        return headers.reduce(
          (obj, h, i) => {
            obj[h] = (values[i] ?? "").trim();
            return obj;
          },
          {} as Record<string, string>
        );
      });

      const csvParsed = SalesCsvSchema.safeParse(rawRows);
      if (!csvParsed.success) {
        return NextResponse.json(
          { error: "CSV validation failed", details: csvParsed.error.flatten() },
          { status: 400 }
        );
      }

      salesRows = csvParsed.data.map((row) => ({
        date: row.date,
        posCode: row.pos_item_code,
        itemName: row.item_name ?? "",
        quantity: row.quantity,
        revenue: row.revenue,
      }));
    }

    // Filter comps (revenue=0) and discounts/promos (revenue<0)
    const filteredRows = salesRows.filter((r) => r.revenue > 0);

    // Auto-extract batch date range from the data itself (supports daily and weekly uploads)
    const allDates = filteredRows.map((r) => r.date).sort();
    if (allDates.length === 0) {
      return NextResponse.json(
        { error: "No valid sales lines found in file (all filtered as discounts/comps)." },
        { status: 400 }
      );
    }
    const weekStart = allDates[0];
    const weekEnd = allDates[allDates.length - 1];

    // Load PosItem map for this restaurant
    const posItems = await prisma.posItem.findMany({
      where: { restaurantId },
      include: {
        recipes: {
          include: {
            recipe: {
              include: { ingredients: true },
            },
          },
        },
      },
    });
    const posItemMap = new Map(posItems.map((p) => [p.posCode, p]));

    // Segregate mapped vs unmapped
    const unmappedItems: Array<{
      posCode: string;
      itemName: string;
      occurrences: number;
    }> = [];
    const unmappedCodes = new Map<string, { itemName: string; count: number }>();

    const mappedRows = filteredRows.filter((row) => {
      if (!posItemMap.has(row.posCode)) {
        const existing = unmappedCodes.get(row.posCode);
        if (existing) {
          existing.count++;
        } else {
          unmappedCodes.set(row.posCode, {
            itemName: row.itemName,
            count: 1,
          });
        }
        return false;
      }
      return true;
    });

    for (const [posCode, data] of unmappedCodes) {
      unmappedItems.push({
        posCode,
        itemName: data.itemName,
        occurrences: data.count,
      });
    }

    if (mappedRows.length === 0) {
      return NextResponse.json(
        {
          error: "No mapped sales lines found. Add POS items before uploading.",
          unmappedItems,
          format,
        },
        { status: 400 }
      );
    }

    // Build posItemId → posItem map for recipe lookup
    const posItemIdMap = new Map(posItems.map((p) => [p.id, p]));

    // ── Batch insert (3 queries total — avoids interactive tx timeout on Neon HTTP) ──

    // 1. Create SalesBatch
    const batch = await prisma.salesBatch.create({
      data: {
        restaurantId,
        weekStart: new Date(weekStart),
        weekEnd: new Date(weekEnd),
        source: format === "json" ? "API" : "CSV_UPLOAD",
        fileHash,
      },
    });

    // 2. Bulk-create SalesLines, return ids for recipe decomposition
    const createdLines = await prisma.salesLine.createManyAndReturn({
      data: mappedRows.map((row) => ({
        salesBatchId: batch.id,
        posItemId: posItemMap.get(row.posCode)!.id,
        date: new Date(row.date),
        quantity: row.quantity,
        revenue: row.revenue,
      })),
      select: { id: true, posItemId: true, quantity: true },
    });

    // 3. Bulk-create SalesLineRecipe decomposition
    const recipeRows: Array<{
      salesLineId: string;
      recipeId: string;
      recipeUnits: number;
    }> = [];
    for (const line of createdLines) {
      const posItem = posItemIdMap.get(line.posItemId);
      if (!posItem) continue;
      for (const pir of posItem.recipes) {
        recipeRows.push({
          salesLineId: line.id,
          recipeId: pir.recipeId,
          recipeUnits: Number(line.quantity) * Number(pir.recipeFactor),
        });
      }
    }
    if (recipeRows.length > 0) {
      await prisma.salesLineRecipe.createMany({ data: recipeRows });
    }

    const result = {
      batchId: batch.id,
      linesImported: createdLines.length,
      linesRejected: filteredRows.length - mappedRows.length,
    };

    log.done({ linesImported: result.linesImported, linesRejected: result.linesRejected, format });

    return NextResponse.json(
      {
        batchId: result.batchId,
        linesImported: result.linesImported,
        linesRejected: result.linesRejected,
        unmappedItems,
        format,
      },
      { status: 201 }
    );
  } catch (error) {
    log.error("failed", error);
    return handleTenantError(error);
  }
}
