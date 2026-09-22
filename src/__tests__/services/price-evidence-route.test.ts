import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  permission: vi.fn(),
  moduleRead: vi.fn(),
  chefAction: { findFirst: vi.fn() },
  ingredient: { findFirst: vi.fn() },
  purchaseLine: { findMany: vi.fn(), findUnique: vi.fn() },
  purchaseBatch: { findFirst: vi.fn() },
  audit: { findMany: vi.fn() },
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
    purchaseBatch: mocks.purchaseBatch,
    purchaseBatchVerificationAudit: mocks.audit,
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

  // G2: version-pinned validity. The evaluation is bound to the VERIFIED
  // event it relied on; later events permanently invalidate it and the
  // stored benefit must not be presented as current.
  const assessedAt = new Date("2026-09-22T10:00:00Z");
  const verifiedEventAt = new Date("2026-09-21T10:00:00Z");
  const pinRefs = (ev1: string, ev2: string) => [
    { kind: "report", ref: "rep-2" },
    { kind: "baseline-line", ref: "bl-1" },
    { kind: "current-line", ref: "cl-1" },
    { kind: "verification-pin", ref: "b1", detail: { verificationEventId: ev1, verifiedAt: "2026-09-21T10:00:00.000Z" } },
    { kind: "verification-pin", ref: "b2", detail: { verificationEventId: ev2, verifiedAt: "2026-09-21T10:00:00.000Z" } },
  ];
  function mockPinnedAssessment() {
    mocks.assessment.findMany.mockResolvedValue([
      {
        id: "a-1",
        observedOutcome: "ATTRIBUTABLE_BENEFIT",
        attributableBenefitAud: { toString: () => "30" },
        methodologyVersion: "price-change-v1/2026-09-21",
        limitations: null,
        evaluatedWeekStart: new Date("2026-09-15"),
        evaluatedWeekEnd: new Date("2026-09-21"),
        createdAt: assessedAt,
        evidenceRefs: pinRefs("ev-1", "ev-2"),
      },
    ]);
    mocks.purchaseLine.findUnique.mockImplementation(async ({ where }: { where?: { id?: string; purchaseBatchId?: string } }) => {
      if (where?.id === "bl-1") return { purchaseBatchId: "b1" };
      if (where?.id === "cl-1") return { purchaseBatchId: "b2" };
      return null;
    });
    const validBatch = (id: string) => ({
      id,
      fileHash: "h",
      verifiedAt: new Date("2026-09-21T10:00:00Z"),
      verifiedBy: "owner-1",
      lines: [],
      verificationEvents: [],
    });
    mocks.purchaseBatch.findFirst.mockImplementation(async ({ where }: { where?: { id?: string; purchaseBatchId?: string } }) =>
      validBatch(where?.id ?? "b?"),
    );
  }

  it("pinned evaluation with unchanged evidence stays current", async () => {
    mockPinnedAssessment();
    mocks.audit.findMany.mockImplementation(async ({ where }: { where?: { id?: string; purchaseBatchId?: string } }) => [
      { id: where?.purchaseBatchId === "b1" ? "ev-1" : "ev-2", kind: "VERIFIED", createdAt: verifiedEventAt },
    ]);
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.assessments).toHaveLength(1);
    expect(body.assessments[0]).toMatchObject({
      evidenceValid: true,
      benefitCurrent: true,
      attributableBenefitAud: "30",
    });
  });

  it("revoke after evaluation invalidates it without erasing the benefit", async () => {
    mockPinnedAssessment();
    const revokedAt = new Date("2026-09-23T10:00:00Z");
    mocks.audit.findMany.mockImplementation(async ({ where }: { where?: { id?: string; purchaseBatchId?: string } }) => {
      const ev = where?.purchaseBatchId === "b1" ? "ev-1" : "ev-2";
      return [
        { id: ev, kind: "VERIFIED", createdAt: verifiedEventAt },
        ...(where?.purchaseBatchId === "b1"
          ? [{ id: "ev-revoked", kind: "REVOKED", createdAt: revokedAt }]
          : []),
      ];
    });
    // Current state is withdrawn (revoke cleared the flags).
    mocks.purchaseBatch.findFirst.mockImplementation(async ({ where }: { where?: { id?: string; purchaseBatchId?: string } }) =>
      where?.id === "b1"
        ? {
            id: "b1",
            fileHash: "h",
            verifiedAt: null,
            verifiedBy: null,
            lines: [],
            verificationEvents: [{ kind: "REVOKED", createdAt: revokedAt, evidenceSnapshot: null }],
          }
        : {
            id: "b2",
            fileHash: "h",
            verifiedAt: new Date("2026-09-21T10:00:00Z"),
            verifiedBy: "owner-1",
            lines: [],
            verificationEvents: [],
          },
    );
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.assessments[0]).toMatchObject({ evidenceValid: false, benefitCurrent: false });
    // Audit history is preserved: the stored benefit is still returned.
    expect(body.assessments[0].attributableBenefitAud).toBe("30");
    const b1 = body.assessments[0].evidenceValidity.find((v: { batchId: string }) => v.batchId === "b1");
    expect(b1.invalidatedByEventId).toBe("ev-revoked");
  });

  it("re-verification after withdrawal does not retroactively revalidate", async () => {
    mockPinnedAssessment();
    const reverifyAt = new Date("2026-09-24T10:00:00Z");
    mocks.audit.findMany.mockImplementation(async ({ where }: { where?: { id?: string; purchaseBatchId?: string } }) => {
      const ev = where?.purchaseBatchId === "b1" ? "ev-1" : "ev-2";
      const rows = [{ id: ev, kind: "VERIFIED", createdAt: verifiedEventAt }];
      if (where?.purchaseBatchId === "b1") {
        rows.push(
          { id: "ev-revoked", kind: "REVOKED", createdAt: new Date("2026-09-23T10:00:00Z") },
          { id: "ev-3", kind: "VERIFIED", createdAt: reverifyAt },
        );
      }
      return rows;
    });
    // Currently verified again — but for a NEWER version than the evaluation.
    mocks.purchaseBatch.findFirst.mockImplementation(async ({ where }: { where?: { id?: string; purchaseBatchId?: string } }) => ({
      id: where?.id ?? "b?",
      fileHash: "h",
      verifiedAt: reverifyAt,
      verifiedBy: "owner-1",
      lines: [],
      verificationEvents: [],
    }));
    const res = await get();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.assessments[0]).toMatchObject({ evidenceValid: false, benefitCurrent: false });
  });
});
