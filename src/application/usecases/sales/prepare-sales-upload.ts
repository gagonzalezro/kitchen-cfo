// src/application/usecases/sales/prepare-sales-upload.ts
// Shared parser + validator for sales upload and preflight validation.

import { createHash } from "crypto";
import { prisma } from "@/lib/db";
import { SalesCsvSchema } from "@/validators/salesCsv";
import {
  PosJsonSchema,
  filterValidTransactions,
  parseRecordDate,
} from "@/validators/salesJson";
import { splitCsvLine, splitCsvRecords } from "@/lib/parse-file";

type ParsedSalesRow = {
  date: string;
  posCode: string;
  itemName: string;
  quantity: number;
  revenue: number;
};

export interface PreparedSalesUpload {
  fileHash: string;
  format: "csv" | "json";
  duplicateBatch: { id: string; importedAt: string } | null;
  totalRows: number;
  filteredRows: ParsedSalesRow[];
  weekStart: string;
  weekEnd: string;
  mappedRows: Array<ParsedSalesRow & { posItemId: string }>;
  recipeFactorsByPosItemId: Map<string, Array<{ recipeId: string; recipeFactor: number }>>;
  unmappedItems: Array<{
    posCode: string;
    itemName: string;
    occurrences: number;
  }>;
}

function parseSalesRows(
  fileName: string,
  text: string,
): { format: "csv" | "json"; rows: ParsedSalesRow[] } {
  const isJson =
    fileName.endsWith(".json") || text.trimStart().startsWith("{");

  if (isJson) {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error("Invalid JSON file");
    }

    const parsed = PosJsonSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error("JSON validation failed");
    }

    return {
      format: "json",
      rows: filterValidTransactions(parsed.data.Transactions).map((tx) => ({
        date: parseRecordDate(tx.RecordDate),
        posCode: tx.DishPOSCode,
        itemName: tx.DishNameString,
        quantity: Math.round(tx.Quantity),
        revenue: tx.TotalPriceWithVAT,
      })),
    };
  }

  const lines = splitCsvRecords(text);
  if (lines.length < 2) {
    throw new Error("CSV must have header + at least 1 data row");
  }

  const headers = splitCsvLine(lines[0]).map((header) =>
    header.trim().toLowerCase(),
  );
  const requiredHeaders = [
    "date",
    "pos_item_code",
    "item_name",
    "quantity",
    "revenue",
  ];
  const missingHeaders = requiredHeaders.filter(
    (header) => !headers.includes(header),
  );

  if (missingHeaders.length > 0) {
    throw new Error(`Missing CSV columns: ${missingHeaders.join(", ")}`);
  }

  const rawRows = lines.slice(1).map((line) => {
    const values = splitCsvLine(line);
    return headers.reduce(
      (row, header, index) => {
        row[header] = (values[index] ?? "").trim();
        return row;
      },
      {} as Record<string, string>,
    );
  });

  const parsed = SalesCsvSchema.safeParse(rawRows);
  if (!parsed.success) {
    throw new Error("CSV validation failed");
  }

  return {
    format: "csv",
    rows: parsed.data.map((row) => ({
      date: row.date,
      posCode: row.pos_item_code,
      itemName: row.item_name ?? "",
      quantity: row.quantity,
      revenue: row.revenue,
    })),
  };
}

export async function prepareSalesUpload(params: {
  fileName: string;
  fileBuffer: ArrayBuffer;
  restaurantId: string;
  brandId: string;
}): Promise<PreparedSalesUpload> {
  const { fileName, fileBuffer, restaurantId, brandId } = params;
  const fileHash = createHash("sha256")
    .update(Buffer.from(fileBuffer))
    .digest("hex");

  const existing = await prisma.salesBatch.findFirst({
    where: { restaurantId, fileHash },
    select: { id: true, importedAt: true },
  });

  const { format, rows } = parseSalesRows(
    fileName,
    new TextDecoder().decode(fileBuffer),
  );
  const filteredRows = rows.filter((row) => row.revenue > 0);

  if (filteredRows.length === 0) {
    throw new Error(
      "No valid sales lines found in file (all filtered as discounts/comps).",
    );
  }

  const allDates = filteredRows.map((row) => row.date).sort();
  const weekStart = allDates[0];
  const weekEnd = allDates[allDates.length - 1];

  const posItems = await prisma.posItem.findMany({
    where: { restaurantId: brandId },
    include: {
      recipes: {
        select: { recipeId: true, recipeFactor: true },
      },
    },
  });

  const posItemMap = new Map(posItems.map((posItem) => [posItem.posCode, posItem]));
  const unmappedCodes = new Map<string, { itemName: string; count: number }>();
  const mappedRows: Array<ParsedSalesRow & { posItemId: string }> = [];

  for (const row of filteredRows) {
    const posItem = posItemMap.get(row.posCode);
    if (!posItem) {
      const existingUnmapped = unmappedCodes.get(row.posCode);
      if (existingUnmapped) {
        existingUnmapped.count++;
      } else {
        unmappedCodes.set(row.posCode, {
          itemName: row.itemName,
          count: 1,
        });
      }
      continue;
    }

    mappedRows.push({ ...row, posItemId: posItem.id });
  }

  return {
    fileHash,
    format,
    duplicateBatch: existing
      ? {
          id: existing.id,
          importedAt: existing.importedAt.toISOString(),
        }
      : null,
    totalRows: rows.length,
    filteredRows,
    weekStart,
    weekEnd,
    mappedRows,
    recipeFactorsByPosItemId: new Map(
      posItems.map((posItem) => [
        posItem.id,
        posItem.recipes.map((recipe) => ({
          recipeId: recipe.recipeId,
          recipeFactor: Number(recipe.recipeFactor),
        })),
      ]),
    ),
    unmappedItems: Array.from(unmappedCodes.entries()).map(([posCode, data]) => ({
      posCode,
      itemName: data.itemName,
      occurrences: data.count,
    })),
  };
}
