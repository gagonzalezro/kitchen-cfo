import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  count: vi.fn(),
  findUnique: vi.fn(),
  restaurantFindUnique: vi.fn(),
  txRestaurantFindUnique: vi.fn(),
  txRestaurantCreate: vi.fn(),
  txUserRestaurantCreate: vi.fn(),
  transaction: vi.fn(),
  requirePermission: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    userRestaurant: { count: mocks.count, findUnique: mocks.findUnique },
    restaurant: { findUnique: mocks.restaurantFindUnique },
    $transaction: mocks.transaction,
  },
}));

vi.mock("@/lib/tenant", () => {
  class TenantError extends Error {
    constructor(message: string, public status = 403) {
      super(message);
    }
  }
  return {
    TenantError,
    ACTIVE_RESTAURANT_COOKIE: "pfl_active_restaurant",
    getAuthUserId: async () => "user-1",
    handleTenantError: (error: Error & { status?: number }) =>
      NextResponse.json({ error: error.message }, { status: error.status ?? 500 }),
  };
});

vi.mock("@/lib/route-guards", () => ({ requirePermission: mocks.requirePermission }));
vi.mock("@/lib/logger", () => ({
  createRouteLogger: () => ({ info: vi.fn(), done: vi.fn(), error: vi.fn() }),
}));

import { POST } from "@/app/api/restaurants/route";

const request = (body: unknown) =>
  new NextRequest("http://localhost/api/restaurants", {
    method: "POST",
    body: JSON.stringify(body),
  });

describe("E01: restaurant signup never grants commercial admin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (cb: (tx: unknown) => unknown) =>
      cb({
        restaurant: {
          findUnique: mocks.txRestaurantFindUnique,
          create: mocks.txRestaurantCreate,
          update: vi.fn(),
        },
        userRestaurant: { create: mocks.txUserRestaurantCreate },
      }),
    );
    mocks.txRestaurantFindUnique.mockResolvedValue({ chainId: null, name: "Parent" });
  });

  it("first restaurant creates an OWNER membership, not FOUNDER_ADMIN", async () => {
    mocks.count.mockResolvedValue(0);
    mocks.txRestaurantCreate.mockResolvedValue({ id: "r-1", name: "Venue A" });
    const res = await POST(request({ name: "Venue A" }));
    expect(res.status).toBe(201);
    expect(mocks.txUserRestaurantCreate).toHaveBeenCalledWith({
      data: { userId: "user-1", restaurantId: "r-1", role: "OWNER" },
    });
    expect(mocks.requirePermission).not.toHaveBeenCalled();
  });

  it("branch creation keeps OWNER and never escalates", async () => {
    mocks.count.mockResolvedValue(1);
    mocks.requirePermission.mockResolvedValue({ userId: "user-1" });
    // Parent exists, is a brand (no parentId), and the user can access it.
    mocks.findUnique.mockResolvedValue({ restaurantId: "r-1" });
    mocks.restaurantFindUnique.mockResolvedValue({ parentId: null });
    mocks.txRestaurantCreate.mockResolvedValue({ id: "r-2", name: "Branch" });
    const res = await POST(request({ name: "Branch", parentId: "r-1" }));
    expect(res.status).toBe(201);
    expect(mocks.txUserRestaurantCreate).toHaveBeenCalledWith({
      data: { userId: "user-1", restaurantId: "r-2", role: "OWNER" },
    });
  });
});
