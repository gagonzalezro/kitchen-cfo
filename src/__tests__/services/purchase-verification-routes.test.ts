import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  permission: vi.fn(),
  moduleWrite: vi.fn(),
  batchFindFirst: vi.fn(),
  batchUpdateMany: vi.fn(),
  batchFindUnique: vi.fn(),
  lineFindMany: vi.fn(),
  claimCount: vi.fn(),
  auditCreate: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock("@/lib/tenant", () => ({
  TenantError: class TenantError extends Error {
    status: number;
    constructor(message: string, status = 403) {
      super(message);
      this.name = "TenantError";
      this.status = status;
    }
  },
  requireTenantRestaurantId: mocks.tenant,
  handleTenantError: (error: Error & { status?: number }) =>
    NextResponse.json({ error: error.message }, { status: error.status ?? 500 }),
}));
vi.mock("@/lib/route-guards", () => ({ requirePermission: mocks.permission }));
vi.mock("@/services/modules/module-access-service", () => ({ requireModuleWrite: mocks.moduleWrite }));
vi.mock("@/lib/db", () => ({
  prisma: {
    purchaseBatch: {
      findFirst: mocks.batchFindFirst,
      updateMany: mocks.batchUpdateMany,
      findUniqueOrThrow: mocks.batchFindUnique,
    },
    purchaseLine: { findMany: mocks.lineFindMany },
    priceAttributionClaim: { count: mocks.claimCount },
    purchaseBatchVerificationAudit: { create: mocks.auditCreate },
    $transaction: mocks.transaction,
  },
}));
vi.mock("@/lib/logger", () => ({
  createRouteLogger: () => ({ info: vi.fn(), done: vi.fn(), error: vi.fn() }),
}));

import { PATCH as revoke } from "@/app/api/admin/purchases/batches/[id]/revoke/route";
import { PATCH as verify } from "@/app/api/admin/purchases/batches/[id]/verify/route";

const params = Promise.resolve({ id: "b1" });
const revokeReq = (body: unknown) =>
  new NextRequest("http://localhost/api/admin/purchases/batches/b1/revoke", {
    method: "PATCH",
    body: JSON.stringify(body),
  });
const verifyReq = () =>
  new NextRequest("http://localhost/api/admin/purchases/batches/b1/verify", { method: "PATCH" });

describe("G2: verify/revoke verification routes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.tenant.mockResolvedValue({ restaurantId: "r1", brandId: "r1", userId: "owner-1" });
    mocks.permission.mockResolvedValue({ role: "OWNER" });
    mocks.moduleWrite.mockResolvedValue({ canWrite: true });
    // $transaction executes against the same mocked models.
    mocks.transaction.mockImplementation(async (cb: (tx: unknown) => unknown) =>
      cb({
        purchaseBatch: {
          updateMany: mocks.batchUpdateMany,
          findUniqueOrThrow: mocks.batchFindUnique,
          findFirst: mocks.batchFindFirst,
        },
        purchaseBatchVerificationAudit: { create: mocks.auditCreate },
      }),
    );
    mocks.auditCreate.mockResolvedValue({ id: "ev-1" });
  });

  it("revoke withdraws validity even with dependent claims (claims kept, never released)", async () => {
    mocks.batchFindFirst.mockResolvedValue({
      id: "b1",
      verifiedAt: new Date("2026-09-21T10:00:00Z"),
      verifiedBy: "owner-1",
      fileHash: "h",
      invoiceRef: "INV",
      invoiceDate: new Date("2026-09-20"),
    });
    mocks.lineFindMany.mockResolvedValue([{ id: "l1" }, { id: "l2" }]);
    mocks.claimCount.mockResolvedValue(2);
    mocks.batchUpdateMany.mockResolvedValue({ count: 1 });
    mocks.batchFindUnique.mockResolvedValue({ id: "b1", verifiedAt: null, verifiedBy: null });

    const res = await revoke(revokeReq({ reason: "wrong invoice attached" }), { params });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ id: "b1", verifiedAt: null, verifiedBy: null, claimsKept: 2 });
    expect(mocks.auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ kind: "REVOKED", purchaseBatchId: "b1" }),
      }),
    );
  });

  it("revoke of an unverified batch is rejected before any write", async () => {
    mocks.batchFindFirst.mockResolvedValue({ id: "b1", verifiedAt: null, verifiedBy: null });
    const res = await revoke(revokeReq({ reason: "x" }), { params });
    expect(res.status).toBe(400);
    expect(mocks.batchUpdateMany).not.toHaveBeenCalled();
    expect(mocks.auditCreate).not.toHaveBeenCalled();
  });

  it("concurrent second revoke loses atomically (409, single REVOKED event)", async () => {
    mocks.batchFindFirst.mockResolvedValue({
      id: "b1",
      verifiedAt: new Date("2026-09-21T10:00:00Z"),
      verifiedBy: "owner-1",
      fileHash: "h",
      invoiceRef: "INV",
      invoiceDate: new Date("2026-09-20"),
    });
    mocks.lineFindMany.mockResolvedValue([]);
    mocks.claimCount.mockResolvedValue(0);
    // Winner already cleared the row: conditional update matches nothing.
    mocks.batchUpdateMany.mockResolvedValue({ count: 0 });

    const res = await revoke(revokeReq({ reason: "duplicate click" }), { params });
    expect(res.status).toBe(409);
    expect(mocks.auditCreate).not.toHaveBeenCalled();
  });

  it("verify records the batch and a VERIFIED audit event", async () => {
    mocks.batchFindFirst.mockResolvedValue({
      id: "b1",
      restaurantId: "r1",
      verifiedAt: null,
      verifiedBy: null,
      fileHash: "h",
      invoiceRef: "INV",
      invoiceDate: new Date("2026-09-20"),
      lines: [],
      supplier: null,
    });
    mocks.batchUpdateMany.mockResolvedValue({ count: 1 });
    mocks.batchFindUnique.mockResolvedValue({
      id: "b1",
      verifiedAt: new Date("2026-09-24T10:00:00Z"),
      verifiedBy: "owner-1",
    });

    const res = await verify(verifyReq(), { params });
    expect(res.status).toBe(200);
    expect(mocks.auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ kind: "VERIFIED", purchaseBatchId: "b1" }),
      }),
    );
  });

  it("concurrent second verify loses atomically (409, single VERIFIED event)", async () => {
    mocks.batchFindFirst.mockResolvedValue({
      id: "b1",
      restaurantId: "r1",
      verifiedAt: null,
      verifiedBy: null,
      fileHash: "h",
      invoiceRef: "INV",
      invoiceDate: new Date("2026-09-20"),
      lines: [],
      supplier: null,
    });
    mocks.batchUpdateMany.mockResolvedValue({ count: 0 });
    mocks.batchFindFirst.mockResolvedValueOnce({
      id: "b1",
      restaurantId: "r1",
      verifiedAt: null,
      verifiedBy: null,
      fileHash: "h",
      invoiceRef: "INV",
      invoiceDate: new Date("2026-09-20"),
      lines: [],
      supplier: null,
    }).mockResolvedValueOnce({
      id: "b1",
      verifiedAt: new Date("2026-09-24T10:00:00Z"),
      verifiedBy: "owner-1",
    });

    const res = await verify(verifyReq(), { params });
    expect(res.status).toBe(409);
    expect(mocks.auditCreate).not.toHaveBeenCalled();
  });
});
