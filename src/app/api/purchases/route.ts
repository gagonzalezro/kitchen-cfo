// src/app/api/purchases/route.ts
// POST /api/purchases — create purchase batch with normalized lines
// GET /api/purchases — list purchase batches

import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { HISTORY_PAGE_SIZE, parsePage } from "@/lib/server-pagination";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/route-guards";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { CreatePurchaseBatchSchema } from "@/domain/schemas/purchases";
import {
  normalizeToBaseQuantity,
  NormalizationError,
  mergeConversions,
  packsToConversions,
} from "@/domain/purchases/normalize";
import { Decimal } from "decimal.js";

function summarizeUnmatchedLines(unmatchedLines: unknown) {
  if (!Array.isArray(unmatchedLines)) {
    return { unmatchedCount: 0, unmatchedValue: 0 };
  }

  let unmatchedValue = 0;

  for (const item of unmatchedLines) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const rawItem =
      record.rawItem && typeof record.rawItem === "object"
        ? (record.rawItem as Record<string, unknown>)
        : null;
    const total =
      typeof rawItem?.Total === "number"
        ? rawItem.Total
        : typeof record.Total === "number"
          ? record.Total
          : 0;

    unmatchedValue += total;
  }

  return {
    unmatchedCount: unmatchedLines.length,
    unmatchedValue: Number(unmatchedValue.toFixed(2)),
  };
}

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    if (request.nextUrl.searchParams.has("page")) {
      const params = request.nextUrl.searchParams;
      const page = parsePage(params.get("page"));
      const columns: Record<string, string> = { invoiceDate: '"invoiceDate"', supplier: '"supplierName"',
        reference: '"invoiceRef"', lines: '"lineCount"', total: '"totalCost"', importedAt: '"importedAt"' };
      const sort = params.get("sort") ?? "invoiceDate";
      const direction = params.get("direction") ?? "desc";
      const view = params.get("view") ?? "all";
      const search = (params.get("search") ?? "").trim().toLowerCase();
      if (!page || !Object.hasOwn(columns, sort) || !["asc", "desc"].includes(direction) ||
          !["all", "recent", "missingRef"].includes(view) || search.length > 200) {
        return NextResponse.json({ error: "Invalid pagination or filter" }, { status: 400 });
      }
      const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const rows = await prisma.$queryRaw<Array<{
        id: string | null; invoiceDate: Date; invoiceRef: string | null; importedAt: Date; supplierName: string;
        leadTimeDays: number | null; lineCount: bigint; totalCost: Prisma.Decimal; unmatchedCount: number;
        unmatchedValue: Prisma.Decimal; totalItems: bigint; allCount: bigint; recentCount: bigint; missingRefCount: bigint;
        gapCount: bigint; recentSpend: Prisma.Decimal;
      }>>(Prisma.sql`
        WITH batches AS (
          SELECT b."id", b."invoiceDate", b."invoiceRef", b."importedAt", s."name" AS "supplierName", s."leadTimeDays",
            COALESCE(l."lineCount", 0) AS "lineCount", COALESCE(l."totalCost", 0) AS "totalCost",
            CASE WHEN jsonb_typeof(b."unmatchedLines") = 'array' THEN jsonb_array_length(b."unmatchedLines") ELSE 0 END AS "unmatchedCount",
            COALESCE(u."unmatchedValue", 0) AS "unmatchedValue"
          FROM "PurchaseBatch" b JOIN "Supplier" s ON s."id" = b."supplierId"
          LEFT JOIN LATERAL (SELECT COUNT(*) AS "lineCount", SUM("totalCost") AS "totalCost" FROM "PurchaseLine" WHERE "purchaseBatchId" = b."id") l ON true
          LEFT JOIN LATERAL (
            SELECT ROUND(COALESCE(SUM(CASE
              WHEN jsonb_typeof(item->'rawItem'->'Total') = 'number' THEN (item->'rawItem'->>'Total')::numeric
              WHEN jsonb_typeof(item->'Total') = 'number' THEN (item->>'Total')::numeric ELSE 0 END), 0), 2) AS "unmatchedValue"
            FROM jsonb_array_elements(CASE WHEN jsonb_typeof(b."unmatchedLines") = 'array' THEN b."unmatchedLines" ELSE '[]'::jsonb END) item
          ) u ON true
          WHERE b."restaurantId" = ${restaurantId}
        ), filtered AS (
          SELECT * FROM batches WHERE
            (${view} = 'all' OR (${view} = 'recent' AND "invoiceDate" >= ${cutoff}) OR (${view} = 'missingRef' AND COALESCE(BTRIM("invoiceRef"), '') = ''))
            AND (${search} = '' OR POSITION(${search} IN LOWER("supplierName")) > 0 OR POSITION(${search} IN LOWER(COALESCE("invoiceRef", ''))) > 0)
        ), summary AS (
          SELECT (SELECT COUNT(*) FROM filtered) AS "totalItems", COUNT(*) AS "allCount",
            COUNT(*) FILTER (WHERE "invoiceDate" >= ${cutoff}) AS "recentCount",
            COUNT(*) FILTER (WHERE COALESCE(BTRIM("invoiceRef"), '') = '') AS "missingRefCount",
            COUNT(*) FILTER (WHERE "unmatchedCount" > 0) AS "gapCount",
            COALESCE(SUM(ROUND("totalCost" + "unmatchedValue", 2)) FILTER (WHERE "invoiceDate" >= ${cutoff}), 0) AS "recentSpend"
          FROM batches
        ), selected AS (
          SELECT * FROM filtered ORDER BY ${Prisma.raw(columns[sort])} ${Prisma.raw(direction.toUpperCase())} NULLS LAST, "id" DESC
          LIMIT ${HISTORY_PAGE_SIZE} OFFSET ${(page - 1) * HISTORY_PAGE_SIZE}
        )
        SELECT selected.*, summary.* FROM summary LEFT JOIN selected ON true
        ORDER BY ${Prisma.raw('selected.' + columns[sort])} ${Prisma.raw(direction.toUpperCase())} NULLS LAST, selected."id" DESC
      `);
      const first = rows[0];
      return NextResponse.json({
        items: rows.filter((row) => row.id !== null).map((row) => {
          const lineCount = Number(row.lineCount), unmatchedCount = row.unmatchedCount;
          const trackedTotal = row.totalCost.toNumber(), unmatchedValue = row.unmatchedValue.toNumber();
          const capturedLineCount = lineCount + unmatchedCount;
          return { id: row.id, invoiceDate: row.invoiceDate, invoiceRef: row.invoiceRef, importedAt: row.importedAt,
            supplier: { name: row.supplierName, leadTimeDays: row.leadTimeDays }, _count: { lines: lineCount },
            totalCost: trackedTotal, invoiceTotal: new Decimal(row.totalCost.toString()).plus(row.unmatchedValue.toString()).toDecimalPlaces(2).toNumber(),
            unmatchedCount, unmatchedValue, capturedLineCount,
            matchCoveragePct: capturedLineCount ? Math.round(lineCount / capturedLineCount * 100) : 100 };
        }),
        totalItems: Number(first.totalItems),
        summary: { allCount: Number(first.allCount), recentCount: Number(first.recentCount), missingRefCount: Number(first.missingRefCount),
          gapCount: Number(first.gapCount), recentSpend: first.recentSpend.toNumber() },
      });
    }

    const batches = await prisma.purchaseBatch.findMany({
      where: { restaurantId },
      select: {
        id: true,
        invoiceDate: true,
        invoiceRef: true,
        importedAt: true,
        unmatchedLines: true,
        supplier: { select: { name: true, leadTimeDays: true } },
        _count: { select: { lines: true } },
      },
      orderBy: { invoiceDate: "desc" },
    });

    const lineTotals = await prisma.purchaseLine.groupBy({
      by: ["purchaseBatchId"],
      where: { purchaseBatchId: { in: batches.map((b) => b.id) } },
      _sum: { totalCost: true },
    });

    const totalMap = new Map(
      lineTotals.map((t) => [t.purchaseBatchId, t._sum.totalCost?.toNumber() ?? 0])
    );

    return NextResponse.json(
      batches.map((batch) => {
        const trackedTotal = totalMap.get(batch.id) ?? 0;
        const unmatchedSummary = summarizeUnmatchedLines(batch.unmatchedLines);
        const capturedLineCount =
          batch._count.lines + unmatchedSummary.unmatchedCount;

        return {
          id: batch.id,
          invoiceDate: batch.invoiceDate,
          invoiceRef: batch.invoiceRef,
          importedAt: batch.importedAt,
          supplier: batch.supplier,
          _count: batch._count,
          totalCost: trackedTotal,
          invoiceTotal: Number(
            (trackedTotal + unmatchedSummary.unmatchedValue).toFixed(2),
          ),
          ...unmatchedSummary,
          capturedLineCount,
          matchCoveragePct:
            capturedLineCount > 0
              ? Math.round((batch._count.lines / capturedLineCount) * 100)
              : 100,
        };
      })
    );
  } catch (error) {
    return handleTenantError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { restaurantId, brandId } = await requirePermission("purchases:write");

    const body = await request.json();
    const parsed = CreatePurchaseBatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { supplierId, invoiceDate, invoiceRef, lines } = parsed.data;

    // Dedup: prevent double-submit for same supplier + date + ref
    const dupCheck = await prisma.purchaseBatch.findFirst({
      where: {
        restaurantId,
        supplierId,
        invoiceDate: new Date(invoiceDate),
        invoiceRef: invoiceRef ?? null,
      },
      select: { id: true },
    });
    if (dupCheck) {
      return NextResponse.json(
        { error: "Duplicate purchase batch", existingId: dupCheck.id },
        { status: 409 }
      );
    }

    // Supplier and ingredients are brand-level entities — use brandId
    const supplier = await prisma.supplier.findFirst({
      where: { id: supplierId, restaurantId: brandId },
    });
    if (!supplier) {
      return NextResponse.json(
        { error: `Supplier ${supplierId} not found for this restaurant` },
        { status: 404 }
      );
    }

    // Verify all ingredients exist and belong to the brand
    const ingredientIds = [...new Set(lines.map((l) => l.ingredientId))];
    const ingredients = await prisma.ingredient.findMany({
      where: { id: { in: ingredientIds }, restaurantId: brandId },
      include: { packs: { select: { packName: true, factor: true } } },
    });
    const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));

    const missingIngredients = ingredientIds.filter(
      (id) => !ingredientMap.has(id)
    );
    if (missingIngredients.length > 0) {
      return NextResponse.json(
        { error: "Unknown ingredients", details: missingIngredients },
        { status: 400 }
      );
    }

    // Normalize each line
    type NormalizedLine = {
      ingredientId: string;
      quantityAP: Decimal;
      unit: string;
      totalCost: Decimal;
      invoiceUnit: string | null;
      invoiceUnitCost: Decimal | null;
      baseQuantity: Decimal;
      baseUnitCost: Decimal;
    };

    const normalizedLines: NormalizedLine[] = [];
    const normalizationErrors: { index: number; error: string }[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const ingredient = ingredientMap.get(line.ingredientId)!;

      try {
        const result = normalizeToBaseQuantity({
          quantityAP: line.quantityAP,
          unit: line.unit,
          totalCost: line.totalCost,
          invoiceUnit: line.invoiceUnit,
          ingredientConversions: mergeConversions(
            (ingredient.conversions as Record<string, number> | null | undefined) ?? null,
            packsToConversions(ingredient.packs),
          ),
          ingredientBaseUnit: ingredient.baseUnit,
        });

        const invoiceUnitCost = line.invoiceUnitCost
          ? new Decimal(line.invoiceUnitCost)
          : line.quantityAP > 0
            ? new Decimal(line.totalCost)
                .div(line.quantityAP)
                .toDecimalPlaces(4)
            : null;

        normalizedLines.push({
          ingredientId: line.ingredientId,
          quantityAP: new Decimal(line.quantityAP),
          unit: line.unit,
          totalCost: new Decimal(line.totalCost),
          invoiceUnit: line.invoiceUnit ?? null,
          invoiceUnitCost,
          baseQuantity: result.baseQuantity,
          baseUnitCost: result.baseUnitCost,
        });
      } catch (err) {
        if (err instanceof NormalizationError) {
          normalizationErrors.push({ index: i, error: err.message });
        } else {
          throw err;
        }
      }
    }

    if (normalizationErrors.length > 0) {
      return NextResponse.json(
        {
          error: "Normalization failed for some purchase lines",
          details: normalizationErrors,
        },
        { status: 400 }
      );
    }

    // Create batch + lines + update ingredient prices in transaction
    const batch = await prisma.$transaction(async (tx) => {
      const purchaseBatch = await tx.purchaseBatch.create({
        data: {
          restaurantId,
          supplierId,
          invoiceDate: new Date(invoiceDate),
          invoiceRef: invoiceRef ?? null,
          lines: {
            create: normalizedLines.map((nl) => ({
              ingredientId: nl.ingredientId,
              quantityAP: nl.quantityAP,
              unit: nl.unit as "KG" | "G" | "L" | "ML" | "EACH",
              totalCost: nl.totalCost,
              invoiceUnit: nl.invoiceUnit,
              invoiceUnitCost: nl.invoiceUnitCost,
              baseQuantity: nl.baseQuantity,
              baseUnitCost: nl.baseUnitCost,
            })),
          },
        },
        include: { lines: true },
      });

      // Update ingredient currentPriceAP — one update per ingredient (dedup)
      const priceUpdates = new Map<string, Decimal>();
      for (const nl of normalizedLines) {
        priceUpdates.set(nl.ingredientId, nl.baseUnitCost);
      }
      for (const [ingredientId, baseUnitCost] of priceUpdates) {
        await tx.ingredient.update({
          where: { id: ingredientId },
          data: { currentPriceAP: baseUnitCost, priceUpdatedAt: new Date() },
        });
      }

      return purchaseBatch;
    });

    return NextResponse.json(
      {
        id: batch.id,
        linesCreated: batch.lines.length,
        totalCost: normalizedLines
          .reduce((sum, nl) => sum.plus(nl.totalCost), new Decimal(0))
          .toDecimalPlaces(2)
          .toNumber(),
      },
      { status: 201 }
    );
  } catch (error) {
    return handleTenantError(error);
  }
}
