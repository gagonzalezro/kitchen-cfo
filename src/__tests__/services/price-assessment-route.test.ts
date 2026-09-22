import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  permission: vi.fn(),
  moduleWrite: vi.fn(),
  assess: vi.fn(),
}));

const { TenantError, PriceAssessmentError } = vi.hoisted(() => {
  class TenantError extends Error {
    status: number;
    constructor(message: string, status = 403) {
      super(message);
      this.name = "TenantError";
      this.status = status;
    }
  }
  class PriceAssessmentError extends Error {
    status: number;
    constructor(message: string, status: 400 | 403 | 404 | 409 = 400) {
      super(message);
      this.name = "PriceAssessmentError";
      this.status = status;
    }
  }
  return { TenantError, PriceAssessmentError };
});

vi.mock("@/lib/tenant", () => ({
  TenantError,
  requireTenantRestaurantId: mocks.tenant,
  handleTenantError: (error: Error & { status?: number }) =>
    NextResponse.json({ error: error.message }, { status: error.status ?? 500 }),
}));
vi.mock("@/lib/route-guards", () => ({ requirePermission: mocks.permission }));
vi.mock("@/services/modules/module-access-service", () => ({ requireModuleWrite: mocks.moduleWrite }));
vi.mock("@/services/chef-actions/price-change-assessment-service", () => ({
  PriceAssessmentError,
  assessActionPriceChange: mocks.assess,
}));
vi.mock("@/lib/logger", () => ({
  createRouteLogger: () => ({ info: vi.fn(), done: vi.fn(), error: vi.fn() }),
}));

import { POST } from "@/app/api/chef-actions/[id]/price-assessment/route";

const BODY = {
  evaluatedReportId: "rep-2",
  baselinePurchaseLineIds: ["bl-1"],
  currentPurchaseLineIds: ["cl-1"],
  comparisonEvidenceId: "review-1",
  idempotencyKey: "key-00000001",
};
const request = (body: unknown) =>
  new NextRequest("http://localhost/api/chef-actions/act-1/price-assessment", {
    method: "POST",
    body: JSON.stringify(body),
  });
const params = Promise.resolve({ id: "act-1" });

describe("E03/D04: POST price-assessment route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tenant.mockResolvedValue({ restaurantId: "r1", brandId: "r1", userId: "owner-1" });
    mocks.permission.mockResolvedValue({ restaurantId: "r1", userId: "owner-1", role: "OWNER" });
    mocks.moduleWrite.mockResolvedValue({ canWrite: true });
  });

  it("CHEF cannot approve an attribution (D04)", async () => {
    mocks.permission.mockRejectedValue(new TenantError("Insufficient permissions", 403));
    const res = await POST(request(BODY), { params });
    expect(res.status).toBe(403);
    expect(mocks.assess).not.toHaveBeenCalled();
  });

  it("OWNER approval persists via the service (201)", async () => {
    mocks.assess.mockResolvedValue({
      assessmentId: "a-1",
      status: "ATTRIBUTABLE_BENEFIT",
      attributableBenefitAud: 30,
      methodology: "price-change-v1/2026-09-21",
      limitations: [],
      deduped: false,
      claimCount: 1,
    });
    const res = await POST(request(BODY), { params });
    expect(res.status).toBe(201);
    expect(mocks.assess).toHaveBeenCalledWith(
      expect.objectContaining({ restaurantId: "r1", chefActionId: "act-1", actor: "owner-1" }),
    );
    expect(await res.json()).toMatchObject({ attributableBenefitAud: 30 });
  });

  it("replay returns 200 deduped", async () => {
    mocks.assess.mockResolvedValue({
      assessmentId: "a-1",
      status: "ATTRIBUTABLE_BENEFIT",
      attributableBenefitAud: 30,
      methodology: "price-change-v1/2026-09-21",
      limitations: [],
      deduped: true,
      claimCount: 1,
    });
    const res = await POST(request(BODY), { params });
    expect(res.status).toBe(200);
  });

  it("evidence conflict maps to 409 without leaking internals", async () => {
    mocks.assess.mockRejectedValue(new PriceAssessmentError("already attributed", 409));
    const res = await POST(request(BODY), { params });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "already attributed" });
  });

  it("client-supplied prices never reach the service (server resolves economics)", async () => {
    mocks.assess.mockResolvedValue({
      assessmentId: "a-1",
      status: "ATTRIBUTABLE_BENEFIT",
      attributableBenefitAud: 30,
      methodology: "price-change-v1/2026-09-21",
      limitations: [],
      deduped: false,
      claimCount: 1,
    });
    const res = await POST(request({ ...BODY, currentPriceAP: 1, priceVerified: true }), { params });
    expect(res.status).toBe(201);
    const input = mocks.assess.mock.calls[0][0].input;
    expect(input).not.toHaveProperty("currentPriceAP");
    expect(input).not.toHaveProperty("priceVerified");
  });
});
