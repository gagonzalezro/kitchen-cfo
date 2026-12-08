// src/app/api/sales/route.ts
// GET /api/sales — list sales batches for restaurant

import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { HISTORY_PAGE_SIZE, parsePage } from "@/lib/server-pagination";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";

export async function GET(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    if (request.nextUrl.searchParams.has("page")) {
      const page = parsePage(request.nextUrl.searchParams.get("page"));
      const columns: Record<string, string> = {
        week: '"weekStart"', format: '"source"', lines: '"lineCount"',
        items: '"uniqueItems"', days: '"activeDays"', revenue: '"totalRevenue"',
        importedAt: '"importedAt"',
      };
      const sort = request.nextUrl.searchParams.get("sort") ?? "week";
      const direction = request.nextUrl.searchParams.get("direction") ?? "desc";
      if (!page || !Object.hasOwn(columns, sort) || !["asc", "desc"].includes(direction)) {
        return NextResponse.json({ error: "Invalid pagination or sort" }, { status: 400 });
      }
      const data = await prisma.$queryRaw<Array<{
        id: string | null; weekStart: Date | null; weekEnd: Date | null; source: string | null; importedAt: Date | null;
        lineCount: bigint | null; activeDays: bigint | null; uniqueItems: bigint | null; totalRevenue: Prisma.Decimal | null;
        totalItems: bigint; allLines: Prisma.Decimal; allRevenue: Prisma.Decimal; fullWeeks: bigint; latestDays: bigint | null;
      }>>(Prisma.sql`
        WITH batches AS (
          SELECT b."id", b."weekStart", b."weekEnd", b."source"::text AS "source", b."importedAt",
            COUNT(l."id") AS "lineCount", COUNT(DISTINCT l."date") AS "activeDays",
            COUNT(DISTINCT l."posItemId") AS "uniqueItems", COALESCE(SUM(l."revenue"), 0) AS "totalRevenue"
          FROM "SalesBatch" b LEFT JOIN "SalesLine" l ON l."salesBatchId" = b."id"
          WHERE b."restaurantId" = ${restaurantId}
          GROUP BY b."id"
        ), summary AS (
          SELECT COUNT(*) AS "totalItems", COALESCE(SUM("lineCount"), 0) AS "allLines",
            COALESCE(SUM("totalRevenue"), 0) AS "allRevenue",
            COUNT(*) FILTER (WHERE "activeDays" >= 7) AS "fullWeeks",
            (SELECT "activeDays" FROM batches ORDER BY "weekStart" DESC, "id" DESC LIMIT 1) AS "latestDays"
          FROM batches
        ), selected AS (
          SELECT * FROM batches
          ORDER BY ${Prisma.raw(columns[sort])} ${Prisma.raw(direction.toUpperCase())}, "id" DESC
          LIMIT ${HISTORY_PAGE_SIZE} OFFSET ${(page - 1) * HISTORY_PAGE_SIZE}
        )
        SELECT selected.*, summary.* FROM summary LEFT JOIN selected ON true
        ORDER BY ${Prisma.raw('selected.' + columns[sort])} ${Prisma.raw(direction.toUpperCase())}, selected."id" DESC
      `);
      const first = data[0];
      return NextResponse.json({
        items: data.filter((row) => row.id !== null).map((row) => ({
          id: row.id, weekStart: row.weekStart, weekEnd: row.weekEnd, source: row.source, importedAt: row.importedAt,
          _count: { lines: Number(row.lineCount) }, activeDays: Number(row.activeDays),
          uniqueItems: Number(row.uniqueItems), totalRevenue: row.totalRevenue?.toNumber() ?? 0,
        })),
        totalItems: Number(first.totalItems),
        summary: { totalLines: Number(first.allLines), totalRevenueImported: first.allRevenue.toNumber(),
          fullWeekCount: Number(first.fullWeeks), latestDays: first.latestDays === null ? null : Number(first.latestDays) },
      });
    }

    const batches = await prisma.salesBatch.findMany({
      where: { restaurantId },
      select: { id: true, weekStart: true, weekEnd: true, source: true, importedAt: true },
      orderBy: [{ weekStart: "desc" }, { id: "desc" }],
    });

    // Aggregate in Postgres with exact numeric SUM; return only one row per batch.
    const summaries = batches.length === 0 ? [] : await prisma.$queryRaw<Array<{
      salesBatchId: string;
      totalRevenue: Prisma.Decimal;
      lineCount: bigint;
      activeDays: bigint;
      uniqueItems: bigint;
    }>>(Prisma.sql`
      SELECT l."salesBatchId", SUM(l."revenue") AS "totalRevenue",
             COUNT(*) AS "lineCount", COUNT(DISTINCT l."date") AS "activeDays",
             COUNT(DISTINCT l."posItemId") AS "uniqueItems"
      FROM "SalesLine" l
      JOIN "SalesBatch" b ON b."id" = l."salesBatchId"
      WHERE b."restaurantId" = ${restaurantId}
      GROUP BY l."salesBatchId"
    `);
    const summaryByBatch = new Map(summaries.map((summary) => [summary.salesBatchId, summary]));

    return NextResponse.json(batches.map((batch) => {
      const summary = summaryByBatch.get(batch.id);
      return {
        ...batch,
        _count: { lines: Number(summary?.lineCount ?? 0) },
        totalRevenue: summary?.totalRevenue.toNumber() ?? 0,
        activeDays: Number(summary?.activeDays ?? 0),
        uniqueItems: Number(summary?.uniqueItems ?? 0),
      };
    }));
  } catch (error) {
    return handleTenantError(error);
  }
}
