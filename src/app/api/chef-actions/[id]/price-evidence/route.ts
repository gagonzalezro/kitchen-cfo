// src/app/api/chef-actions/[id]/price-evidence/route.ts
// GET — evidence review bundle for price-change-v1 (E03 UI support).
// Tenant-scoped read: the DONE action, its ingredient, VERIFIED purchase
// lines for that ingredient, candidate later reports, and existing
// price-change-v1 assessments with evidence validity status. No prices
// are decided here; the POST route re-resolves everything server-side.

import { NextRequest, NextResponse } from "next/server";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { requirePermission } from "@/lib/route-guards";
import { requireModuleRead } from "@/services/modules/module-access-service";
import { createRouteLogger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { checkAssessmentEvidenceValidity } from "@/services/purchases/verification-service";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const log = createRouteLogger("/api/chef-actions/[id]/price-evidence", _request);
  try {
    const { restaurantId } = await requireTenantRestaurantId();
    await requirePermission("reports:view");
    await requireModuleRead(restaurantId, "FINANCIAL_CORE");
    const { id } = await params;

    const action = await prisma.chefAction.findFirst({
      where: { id, restaurantId },
      select: {
        id: true,
        title: true,
        status: true,
        completedAt: true,
        executedAt: true,
        ingredientId: true,
        ingredientName: true,
      },
    });
    if (!action) return NextResponse.json({ error: "Chef action not found" }, { status: 404 });
    if (!action.ingredientId) {
      return NextResponse.json({ error: "Action has no product to attribute" }, { status: 400 });
    }

    const ingredient = await prisma.ingredient.findFirst({
      where: { id: action.ingredientId, restaurantId },
      select: { id: true, name: true, baseUnit: true },
    });
    if (!ingredient) return NextResponse.json({ error: "Product not in catalog" }, { status: 404 });

    const lines = await prisma.purchaseLine.findMany({
      where: { ingredientId: ingredient.id, purchaseBatch: { restaurantId } },
      include: {
        purchaseBatch: {
          select: {
            id: true,
            supplierId: true,
            invoiceDate: true,
            invoiceRef: true,
            fileHash: true,
            verifiedAt: true,
            verifiedBy: true,
          },
        },
      },
      orderBy: { purchaseBatch: { invoiceDate: "asc" } },
      take: 200,
    });

    const executedAt = action.completedAt ?? action.executedAt;
    const reports = executedAt
      ? await prisma.weeklyReport.findMany({
          where: { restaurantId, weekStart: { gt: new Date(dayOf(executedAt)) } },
          select: { id: true, weekStart: true, weekEnd: true, status: true },
          orderBy: { weekStart: "desc" },
          take: 12,
        })
      : [];

    const assessments = await prisma.actionOutcomeAssessment.findMany({
      where: { chefActionId: id, restaurantId, methodologyType: "price_change_v1" },
      select: {
        id: true,
        observedOutcome: true,
        attributableBenefitAud: true,
        methodologyVersion: true,
        limitations: true,
        evaluatedWeekStart: true,
        evaluatedWeekEnd: true,
        createdAt: true,
        evidenceRefs: true,
      },
      orderBy: { createdAt: "desc" },
    });

    // G2: version-pinned validity per assessment. evidenceValid is true only
    // when the batches are currently valid AND unchanged since the
    // evaluation — any later audit event permanently invalidates it, so
    // re-verification never retroactively revalidates. benefitCurrent tells
    // consumers whether the stored benefit may still be presented as current:
    // withdrawn evidence keeps its audit rows but must not be shown as an
    // active saving (benefits are never auto-added to savings anywhere).
    const assessmentsWithValidity = await Promise.all(
      assessments.map(async (a) => {
        const { evidenceValid, batches } = await checkAssessmentEvidenceValidity({
          restaurantId,
          evidenceRefs: a.evidenceRefs,
          assessedAt: a.createdAt,
        });
        const benefitCurrent =
          a.observedOutcome === "ATTRIBUTABLE_BENEFIT" &&
          a.attributableBenefitAud != null &&
          evidenceValid;
        return {
          id: a.id,
          status: a.observedOutcome,
          attributableBenefitAud: a.attributableBenefitAud?.toString() ?? null,
          benefitCurrent,
          methodologyVersion: a.methodologyVersion,
          limitations: a.limitations,
          evaluatedWeekStart: a.evaluatedWeekStart?.toISOString().slice(0, 10) ?? null,
          evaluatedWeekEnd: a.evaluatedWeekEnd?.toISOString().slice(0, 10) ?? null,
          evidenceValid,
          evidenceValidity: batches.map((b) => ({
            batchId: b.batchId,
            valid: b.valid,
            reason: b.reason ?? null,
            pinnedVerificationEventId: b.pinnedVerificationEventId,
            invalidatedByEventId: b.invalidatedByEventId,
          })),
        };
      }),
    );

    log.done({ id, lines: lines.length, assessments: assessments.length });
    return NextResponse.json({
      action: {
        id: action.id,
        title: action.title,
        status: action.status,
        executedAt: executedAt?.toISOString() ?? null,
        ingredientId: ingredient.id,
        ingredientName: ingredient.name,
        baseUnit: ingredient.baseUnit,
      },
      lines: lines.map((l) => ({
        id: l.id,
        batchId: l.purchaseBatch.id,
        supplierId: l.purchaseBatch.supplierId,
        invoiceDate: l.purchaseBatch.invoiceDate.toISOString().slice(0, 10),
        invoiceRef: l.purchaseBatch.invoiceRef,
        verified: Boolean(l.purchaseBatch.verifiedAt && l.purchaseBatch.verifiedBy),
        baseQuantity: l.baseQuantity.toString(),
        baseUnitCost: l.baseUnitCost.toString(),
        invoiceUnit: l.invoiceUnit,
      })),
      reports: reports.map((r) => ({
        id: r.id,
        weekStart: r.weekStart.toISOString().slice(0, 10),
        weekEnd: r.weekEnd.toISOString().slice(0, 10),
        status: r.status,
      })),
      assessments: assessmentsWithValidity,
    });
  } catch (error) {
    log.error("failed", error);
    return handleTenantError(error);
  }
}

function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}
