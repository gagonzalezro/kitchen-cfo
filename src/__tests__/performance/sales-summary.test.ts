import { beforeEach, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), query: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { salesBatch: { findMany: mocks.findMany }, $queryRaw: mocks.query } }));
vi.mock("@/lib/tenant", () => ({ requireTenantRestaurantId: async () => ({ restaurantId: "tenant-a" }), handleTenantError: (error: unknown) => { throw error; } }));
import { GET } from "@/app/api/sales/route";

beforeEach(() => vi.resetAllMocks());

it("returns decimal summaries and empty batches in the existing response shape", async () => {
  mocks.findMany.mockResolvedValue([{ id: "one" }, { id: "empty" }]);
  mocks.query.mockResolvedValue([{ salesBatchId: "one", totalRevenue: new Prisma.Decimal("123.45"), lineCount: BigInt(3), activeDays: BigInt(2), uniqueItems: BigInt(2) }]);
  const result = await (await GET(new NextRequest("http://localhost/api/sales"))).json();
  expect(result).toEqual([
    { id: "one", _count: { lines: 3 }, totalRevenue: 123.45, activeDays: 2, uniqueItems: 2 },
    { id: "empty", _count: { lines: 0 }, totalRevenue: 0, activeDays: 0, uniqueItems: 0 },
  ]);
  expect(mocks.findMany.mock.calls[0][0].where).toEqual({ restaurantId: "tenant-a" });
  expect(mocks.query.mock.calls[0][0].values).toEqual(["tenant-a"]);
});

it("does not query line summaries when there are no batches", async () => {
  mocks.findMany.mockResolvedValue([]);
  expect(await (await GET(new NextRequest("http://localhost/api/sales"))).json()).toEqual([]);
  expect(mocks.query).not.toHaveBeenCalled();
});
