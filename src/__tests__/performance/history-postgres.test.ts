import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";

// This suite only runs against the explicitly named, disposable local test database.
const url = process.env.PERF_TEST_DATABASE_URL ?? "";
const enabled = /^postgresql:\/\/[^@]+@127\.0\.0\.1:55439\/profitlens_perf$/.test(url);
const tenant = vi.hoisted(() => ({ id: "" }));
vi.mock("@/lib/tenant", () => ({
  requireTenantRestaurantId: async () => ({ restaurantId: tenant.id }),
  handleTenantError: (error: unknown) => { throw error; },
}));
import { GET as getSales } from "@/app/api/sales/route";
import { GET as getPurchases } from "@/app/api/purchases/route";
import { GET as getReports } from "@/app/api/reports/route";
import { groupedImportUpdates } from "@/lib/grouped-import-updates";

const db = enabled ? new PrismaClient({ datasources: { db: { url } } }) : null;
const suffix = `${Date.now()}-${Math.random()}`;
const req = (path: string) => new NextRequest(`http://localhost${path}`);

describe.runIf(enabled)("paged history against disposable Postgres", () => {
  beforeAll(async () => {
    // The route singleton uses the same explicitly configured local DATABASE_URL.
    if (process.env.DATABASE_URL !== url) throw new Error("Refusing to run against a different database");
    const restaurant = await db!.restaurant.create({ data: { name: suffix } });
    tenant.id = restaurant.id;
    const supplier = await db!.supplier.create({ data: { restaurantId: tenant.id, name: "Test supplier" } });
    const ingredient = await db!.ingredient.create({ data: { restaurantId: tenant.id, name: "Oil", baseUnit: "L" } });
    const pos = await db!.posItem.create({ data: { restaurantId: tenant.id, posCode: "1", name: "Dish" } });
    for (let i = 0; i < 25; i++) {
      const date = new Date(Date.UTC(2026, 10, 1 + i));
      await db!.salesBatch.create({ data: { restaurantId: tenant.id, weekStart: date, weekEnd: date,
        lines: { create: [{ posItemId: pos.id, date, quantity: 1, revenue: "0.10" }, { posItemId: pos.id, date, quantity: 1, revenue: "0.20" }] } } });
      await db!.purchaseBatch.create({ data: { restaurantId: tenant.id, supplierId: supplier.id, invoiceDate: date,
        invoiceRef: i === 0 ? null : `INV-${i}`, unmatchedLines: i === 0 ? [{ rawItem: { Total: 1.25 } }] : [],
        lines: { create: { ingredientId: ingredient.id, quantityAP: 1, unit: "L", totalCost: "2.50" } } } });
      await db!.weeklyReport.create({ data: { restaurantId: tenant.id, weekStart: date, weekEnd: date,
        status: i % 2 ? "SENT" : "GENERATED", savingsEstimated: "1.10", metricsJson: { contractVersion: "2.1", salesTotal: i } } });
    }
    const other = await db!.restaurant.create({ data: { name: `${suffix}-other` } });
    await db!.salesBatch.create({ data: { restaurantId: other.id, weekStart: new Date("2026-11-01"), weekEnd: new Date("2026-11-01") } });
  });
  afterAll(async () => { await db?.$disconnect(); });

  it("paginates sales with tenant-wide decimal totals and sorting", async () => {
    const a = await (await getSales(req("/api/sales?page=1&sort=week&direction=desc"))).json();
    const b = await (await getSales(req("/api/sales?page=2&sort=week&direction=desc"))).json();
    expect(a.totalItems).toBe(25); expect(a.items).toHaveLength(20); expect(b.items).toHaveLength(5);
    expect(a.summary).toMatchObject({ totalLines: 50, totalRevenueImported: 7.5 });
    expect(a.items[0]).toMatchObject({ totalRevenue: 0.3, activeDays: 1, uniqueItems: 1 });
    expect(new Date(a.items[0].weekStart).getTime()).toBeGreaterThan(new Date(b.items[0].weekStart).getTime());
  });
  it("filters purchase history globally and preserves unmatched invoice totals", async () => {
    const body = await (await getPurchases(req("/api/purchases?page=1&view=missingRef"))).json();
    expect(body.totalItems).toBe(1); expect(body.summary.allCount).toBe(25);
    expect(body.items[0]).toMatchObject({ totalCost: 2.5, unmatchedCount: 1, unmatchedValue: 1.25, invoiceTotal: 3.75 });
    const search = await (await getPurchases(req("/api/purchases?page=1&search=inv-24"))).json();
    expect(search.totalItems).toBe(1);
  });
  it("groups recipe updates with restaurant isolation on Postgres", async () => {
    const other = await db!.restaurant.create({ data: { name: `${suffix}-recipe-other` } });
    const own = await Promise.all(["one", "two"].map((name) => db!.recipe.create({ data: { restaurantId: tenant.id, name, yieldServings: 1 } })));
    const foreign = await db!.recipe.create({ data: { restaurantId: other.id, name: "foreign", yieldServings: 1 } });
    const rows = own.map(({ id }) => ({ id, yieldServings: 3 }));
    const many = vi.fn((ids: string[], row: typeof rows[number]) => db!.recipe.updateMany({ where: { id: { in: ids }, restaurantId: tenant.id }, data: { yieldServings: row.yieldServings } }));
    await groupedImportUpdates(rows, (row) => db!.recipe.update({ where: { id: row.id, restaurantId: tenant.id }, data: { yieldServings: row.yieldServings } }), many);
    expect(many).toHaveBeenCalledTimes(1);
    expect((await db!.recipe.findMany({ where: { id: { in: own.map((x) => x.id) } } })).map((x) => x.yieldServings.toNumber())).toEqual([3, 3]);
    expect((await db!.recipe.findUniqueOrThrow({ where: { id: foreign.id } })).yieldServings.toNumber()).toBe(1);
  });
  it("filters reports globally and preserves tenant-wide summary", async () => {
    const body = await (await getReports(req("/api/reports?page=1&status=SENT&sort=savings&direction=desc"))).json();
    expect(body.totalItems).toBe(12); expect(body.summary.total).toBe(25);
    expect(body.summary.totalSavings).toBe(27.5); expect(body.items.every((row: { status: string }) => row.status === "SENT")).toBe(true);
    const dashboard = await (await getReports(req("/api/reports?view=dashboard"))).json();
    expect(dashboard).toHaveLength(8);
  });
});
