import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
const mocks = vi.hoisted(() => ({ membership: vi.fn(), grant: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { userRestaurant: { findUnique: mocks.membership } } }));
vi.mock("@/lib/dev-bypass", () => ({ isDevAuthBypass: () => false }));
vi.mock("@/lib/tenant", () => {
  class TenantError extends Error {
    constructor(message: string, public status = 403) { super(message); }
  }
  return {
    TenantError,
    requireTenantRestaurantId: async () => ({ restaurantId: "restaurant-a", brandId: "restaurant-a", userId: "actor-a" }),
    handleTenantError: (error: Error & { status?: number }) => NextResponse.json({ error: error.message }, { status: error.status ?? 500 }),
  };
});
vi.mock("@/services/modules/module-management-service", () => ({ grantModuleEntitlement: mocks.grant }));
import { POST } from "@/app/api/admin/modules/[moduleId]/grant/route";

const request = () => new NextRequest("http://localhost/api/admin/modules/PREP/grant", { method: "POST", body: JSON.stringify({ origin: "PILOT", restaurantId: "restaurant-b", actor: "forged" }) });
describe("grant route with real permission matrix and development bypass disabled", () => {
  beforeEach(() => vi.resetAllMocks());
  it.each(["OWNER", "CHEF"])("denies %s before any grant", async (role) => {
    mocks.membership.mockResolvedValue({ role });
    expect((await POST(request(), { params: Promise.resolve({ moduleId: "PREP" }) })).status).toBe(403);
    expect(mocks.grant).not.toHaveBeenCalled();
  });
  it("denies missing restaurant membership", async () => {
    mocks.membership.mockResolvedValue(null);
    expect((await POST(request(), { params: Promise.resolve({ moduleId: "PREP" }) })).status).toBe(403);
    expect(mocks.grant).not.toHaveBeenCalled();
  });
  it("founder grants only to the authenticated restaurant with the session actor", async () => {
    mocks.membership.mockResolvedValue({ role: "FOUNDER_ADMIN" });
    expect((await POST(request(), { params: Promise.resolve({ moduleId: "PREP" }) })).status).toBe(201);
    expect(mocks.grant).toHaveBeenCalledWith(expect.objectContaining({ restaurantId: "restaurant-a", actor: "actor-a", moduleId: "PREP" }));
  });
  it("E01: rejects validFrom after validUntil without granting", async () => {
    mocks.membership.mockResolvedValue({ role: "FOUNDER_ADMIN" });
    const bad = new NextRequest("http://localhost/api/admin/modules/PREP/grant", {
      method: "POST",
      body: JSON.stringify({ origin: "PILOT", validFrom: "2026-12-31", validUntil: "2026-01-01" }),
    });
    expect((await POST(bad, { params: Promise.resolve({ moduleId: "PREP" }) })).status).toBe(400);
    expect(mocks.grant).not.toHaveBeenCalled();
  });
  it("E01: replay response carries the deduped flag from the service", async () => {
    mocks.membership.mockResolvedValue({ role: "FOUNDER_ADMIN" });
    mocks.grant.mockResolvedValue({ entitlement: { id: "e1" }, deduped: true });
    const res = await POST(request(), { params: Promise.resolve({ moduleId: "PREP" }) });
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ moduleId: "PREP", granted: true, deduped: true });
  });
});
