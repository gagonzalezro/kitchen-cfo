import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  moduleWrite: vi.fn(),
  updateAction: vi.fn(),
}));

const { TenantError, ChefActionNotFoundError } = vi.hoisted(() => {
  class TenantError extends Error {
    status: number;
    constructor(message: string, status = 403) {
      super(message);
      this.name = "TenantError";
      this.status = status;
    }
  }
  class ChefActionNotFoundError extends Error {
    constructor() {
      super("not found");
      this.name = "ChefActionNotFoundError";
    }
  }
  return { TenantError, ChefActionNotFoundError };
});

vi.mock("@/lib/tenant", () => ({
  TenantError,
  requireTenantRestaurantId: mocks.tenant,
  handleTenantError: (error: Error & { status?: number }) =>
    NextResponse.json(
      { error: error.message },
      { status: (error as { status?: number }).status ?? 500 },
    ),
}));

vi.mock("@/services/modules/module-access-service", () => ({
  requireModuleWrite: mocks.moduleWrite,
}));

vi.mock("@/services/chef-actions/chef-action-service", () => ({
  ChefActionNotFoundError,
  updateChefAction: mocks.updateAction,
}));

vi.mock("@/lib/logger", () => ({
  createRouteLogger: () => ({ info: vi.fn(), done: vi.fn(), error: vi.fn() }),
}));

import { PATCH } from "@/app/api/chef-actions/[id]/route";

const request = (body: unknown) =>
  new NextRequest("http://localhost/api/chef-actions/act-1", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
const params = Promise.resolve({ id: "act-1" });

describe("E05/D10: PATCH chef-actions guards", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tenant.mockResolvedValue({ restaurantId: "rest-a", brandId: "rest-a", userId: "chef-a" });
  });

  it("cross-restaurant action is not found (tenant-scoped, no leak)", async () => {
    mocks.moduleWrite.mockResolvedValue({ canWrite: true });
    mocks.updateAction.mockRejectedValue(new ChefActionNotFoundError());
    const res = await PATCH(request({ status: "DONE" }), { params });
    expect(res.status).toBe(404);
    expect(mocks.updateAction).toHaveBeenCalledWith("act-1", "rest-a", { status: "DONE" });
  });

  it("suspended/uncontracted module denies completion before any write", async () => {
    mocks.moduleWrite.mockRejectedValue(new TenantError("Module FINANCIAL_CORE unavailable", 403));
    const res = await PATCH(request({ status: "DONE" }), { params });
    expect(res.status).toBe(403);
    expect(mocks.updateAction).not.toHaveBeenCalled();
  });

  it("paused module still allows completing planned work (D10)", async () => {
    // requireModuleWrite passes while paused (canWrite stays true for entry);
    // the domain decision tests pin that semantic. The route must consult it.
    mocks.moduleWrite.mockResolvedValue({ canWrite: true, canRunAutomation: false });
    mocks.updateAction.mockResolvedValue({ id: "act-1", status: "DONE" });
    const res = await PATCH(request({ status: "DONE" }), { params });
    expect(res.status).toBe(200);
    expect(mocks.moduleWrite).toHaveBeenCalledWith("rest-a", "FINANCIAL_CORE");
    expect(await res.json()).toMatchObject({ action: { id: "act-1", status: "DONE" } });
  });
});
