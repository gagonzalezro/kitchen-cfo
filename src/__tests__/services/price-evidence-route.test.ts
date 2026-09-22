import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  permission: vi.fn(),
  moduleRead: vi.fn(),
  chefAction: { findFirst: vi.fn() },
  ingredient: { findFirst: vi.fn() },
  purchaseLine: { findMany: vi.fn() },
  weeklyReport: { findMany: vi.fn() },
  assessment: { findMany: vi.fn() },
}));

vi.mock("@/lib/tenant", () => ({
  requireTenantRestaurantId: mocks.tenant,
  handleTenantError: (error: Error & { status?: number }) =>
    NextResponse.json({ error: error.message }, { status: error.status ?? 500 }),
}));
vi.mock("@/lib/route-guards", () => ({ requirePermission: mocks.permission }));
vi.mock("@/services/modules/module-access-service", () => ({ requireModuleRead: mocks.moduleRead }));
vi.mock("@/lib/db", () => ({
  prisma: {
    chefAction: mocks.chefAction,
    ingredient: mocks.ingredient,
    purchaseLine: mocks.purchaseLine,
    weeklyReport: mocks.weeklyReport,
    actionOutcomeAssessment: mocks.assessment,
  },
}));
vi.mock("@/lib/logger", () => ({
  createRouteLogger: () => ({ info: vi.fn(), done: vi.fn(), error: vi.fn() }),
}));

import { GET } from "@/app/api/chef-actions/[id]/price-evidence/route";

describe("E03: GET price-evidence bundle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tenant.mockResolvedValue({ restaurantId: "r1", brandId: "r1", userId: "owner-1" });
    mocks.permission.mockResolvedValue({ role: "OWNER" });
    mocks.moduleRead.mockResolvedValue({ canReadHistory: true });
    mocks.chefAction.findFirst.mockResolvedValue({
      id: "act-1",
      title: "Renegotiate",
      status: "DONE",
      completedAt: new Date("2026-09-14T10:00:00Z"),
      executedAt: null,
      ingredientId: "ing-1",
      ingredientName: "Chicken",
    });
    mocks.ingredient.findFirst.mockResolvedValue({ id: "ing-1", name: "Chicken", baseUnit: "KG" });
    mocks.purchaseLine.findMany.mockResolvedValue([
      {
        id: "bl-1",
        baseQuantity: 15,
        baseUnitCost: 22,
        invoiceUnit: "kg",
        purchaseBatch: {
          id: "b1",
          supplierId: "s1",
          invoiceDate: new Date("2026-09-08"),
          invoiceRef: "INV-1",
          fileHash: "h1",
          verifiedAt: new Date("2026-09-20"),
          verifiedBy: "owner-1",
        },
      },
      {
        id: "cl-1",
        baseQuantity: 15,
        baseUnitCost: 20,
        invoiceUnit: "kg",
        purchaseBatch: {
          id: "b2",
          supplierId: "s1",
          invoiceDate: new Date("2026-09-20"),
          invoiceRef: "INV-2",
          fileHash: "h2",
          verifiedAt: null,
          verifiedBy: null,
        },
      },
    ]);
    mocks.weeklyReport.findMany.mockResolvedValue([]);
    mocks.assessment.findMany.mockResolvedValue([]);
  });

  const get = () =>
    GET(new NextRequest("http://localhost/api/chef-actions/act-1/price-evidence"), {
      params: Promise.resolve({ id: "act-1" }),
    });

  it("scopes everything to the session restaurant and flags verification", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.action).toMatchObject({ id: "act-1", ingredientName: "Chicken", baseUnit: "KG" });
    expect(body.lines).toMatchObject([{ id: "bl-1", verified: true }, { id: "cl-1", verified: false }]);
    expect(mocks.chefAction.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "act-1", restaurantId: "r1" } }),
    );
    expect(mocks.purchaseLine.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ingredientId: "ing-1", purchaseBatch: { restaurantId: "r1" } },
      }),
    );
  });

  it("foreign action is 404 without disclosure", async () => {
    mocks.chefAction.findFirst.mockResolvedValue(null);
    const res = await get();
    expect(res.status).toBe(404);
    expect(mocks.purchaseLine.findMany).not.toHaveBeenCalled();
  });
});
