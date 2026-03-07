// src/app/api/sales/upload/route.ts
// POST /api/sales/upload — multipart file upload
// Auto-detects CSV vs POS JSON format.
// Creates SalesBatch + SalesLines + SalesLineRecipe decomposition.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { SalesLineSchema, SalesCsvSchema } from "@/validators/salesCsv";
import {
  PosJsonSchema,
  filterValidTransactions,
  parseRecordDate,
} from "@/validators/salesJson";
import { z } from "zod";

const UploadQuerySchema = z.object({
  weekStart: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "weekStart required (YYYY-MM-DD)"),
  weekEnd: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "weekEnd required (YYYY-MM-DD)"),
});

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId(request);

    // Parse weekStart/weekEnd from query params
    const { searchParams } = new URL(request.url);
    const qParsed = UploadQuerySchema.safeParse({
      weekStart: searchParams.get("weekStart"),
      weekEnd: searchParams.get("weekEnd"),
    });
    if (!qParsed.success) {
      return NextResponse.json(
        { error: "Query validation failed", details: qParsed.error.flatten() },
        { status: 400 }
      );
    }
    const { weekStart, weekEnd } = qParsed.data;

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const text = await file.text();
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

      const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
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
        const values = line.split(",");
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

    // Filter comps (revenue=0 && quantity>0 — intentional give-aways)
    const filteredRows = salesRows.filter(
      (r) => !(r.revenue === 0 && r.quantity > 0)
    );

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

    // Create SalesBatch + SalesLines + SalesLineRecipe in transaction
    const result = await prisma.$transaction(async (tx) => {
      const batch = await tx.salesBatch.create({
        data: {
          restaurantId,
          weekStart: new Date(weekStart),
          weekEnd: new Date(weekEnd),
          source: format === "json" ? "API" : "CSV_UPLOAD",
        },
      });

      let linesImported = 0;
      let linesRejected = 0;

      for (const row of mappedRows) {
        const posItem = posItemMap.get(row.posCode)!;

        const salesLine = await tx.salesLine.create({
          data: {
            salesBatchId: batch.id,
            posItemId: posItem.id,
            date: new Date(row.date),
            quantity: row.quantity,
            revenue: row.revenue,
          },
        });
        linesImported++;

        // Create SalesLineRecipe decomposition
        for (const pir of posItem.recipes) {
          await tx.salesLineRecipe.create({
            data: {
              salesLineId: salesLine.id,
              recipeId: pir.recipeId,
              recipeUnits: row.quantity * Number(pir.recipeFactor),
            },
          });
        }
      }

      linesRejected = filteredRows.length - mappedRows.length;

      return { batchId: batch.id, linesImported, linesRejected };
    });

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
    return handleTenantError(error);
  }
}
