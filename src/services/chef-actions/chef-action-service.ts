// src/services/chef-actions/chef-action-service.ts
// Kitchen CFO AI-v2 — Chef Control Loop service layer.
//
// Owns ChefAction rows: idempotent creation per report, chef completion,
// and week N+1 auto-verification against ingredient spend movement.
// All queries are tenant-scoped (restaurantId from session, never client).
// Bulk writes only: createMany + single $transaction (P6).

import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { getOptionalPrismaDelegate } from "@/lib/prisma-compat";
import { Prisma, ChefActionStatus, ChefActionOwner } from "@prisma/client";
import {
  buildChefActions,
  type BuiltChefAction,
} from "@/domain/chef-actions/buildChefActions";
import {
  verifyActionOutcome,
  type VerifiedOutcome,
} from "@/domain/chef-actions/verifyChefActions";
import {
  observeSpendMovement,
  type OutcomeAssessmentStatus,
} from "@/domain/chef-actions/outcomeAssessment";
import type { WeeklyMetricsJSON, IngredientMetric } from "@/domain/types";

export class ChefActionNotFoundError extends Error {
  constructor() {
    super("Chef action not found");
    this.name = "ChefActionNotFoundError";
  }
}

export interface SerializedChefAction {
  id: string;
  restaurantId: string;
  weeklyReportId: string;
  actionKey: string;
  title: string;
  detail: string | null;
  ingredientId: string | null;
  ingredientName: string | null;
  owner: ChefActionOwner;
  dueDate: string | null;
  status: ChefActionStatus;
  completedAt: string | null;
  verifiedOutcome: VerifiedOutcome | null;
  verifiedDeltaAud: number | null;
  verificationNote: string | null;
  impactAud: number;
}

type ChefActionRow = {
  id: string;
  restaurantId: string;
  weeklyReportId: string;
  actionKey: string;
  title: string;
  detail: string | null;
  ingredientId: string | null;
  ingredientName: string | null;
  owner: ChefActionOwner;
  dueDate: Date | null;
  status: ChefActionStatus;
  completedAt: Date | null;
  verifiedOutcome: string | null;
  verifiedDeltaAud: Prisma.Decimal | number | null;
  verificationNote: string | null;
  impactAud: Prisma.Decimal | number;
};

function serialize(row: ChefActionRow): SerializedChefAction {
  return {
    id: row.id,
    restaurantId: row.restaurantId,
    weeklyReportId: row.weeklyReportId,
    actionKey: row.actionKey,
    title: row.title,
    detail: row.detail,
    ingredientId: row.ingredientId,
    ingredientName: row.ingredientName,
    owner: row.owner,
    dueDate: row.dueDate ? row.dueDate.toISOString().slice(0, 10) : null,
    status: row.status,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    verifiedOutcome: (row.verifiedOutcome as VerifiedOutcome | null) ?? null,
    verifiedDeltaAud: row.verifiedDeltaAud != null ? Number(row.verifiedDeltaAud.toString()) : null,
    verificationNote: row.verificationNote,
    impactAud: Number(row.impactAud.toString()),
  };
}

async function assertReportOwnership(reportId: string, restaurantId: string) {
  const report = await prisma.weeklyReport.findFirst({
    where: { id: reportId, restaurantId },
    select: { id: true },
  });
  if (!report) throw new ChefActionNotFoundError();
}

/** Due date defaults to weekEnd + 7 days ("before next report"). */
function defaultDueDate(weekEnd: string): Date {
  const due = new Date(weekEnd);
  due.setDate(due.getDate() + 7);
  return due;
}

/**
 * Idempotently materializes the checklist for a report.
 * Safe to call on every generation — actionKey unique guard skips existing.
 */
export async function ensureChefActionsForReport(params: {
  restaurantId: string;
  reportId: string;
  metrics: Pick<
    WeeklyMetricsJSON,
    "suggestedChefActions" | "ingredientBreakdown" | "purchaseExcessFlags" | "topMarginDrops" | "weekEnd"
  > & { wasteFlags?: import("@/domain/types").WasteAlert[] };
}): Promise<{ created: number; total: number }> {
  const { restaurantId, reportId, metrics } = params;
  const built: BuiltChefAction[] = buildChefActions(metrics);
  if (built.length === 0) return { created: 0, total: 0 };

  const dueDate = defaultDueDate(metrics.weekEnd);
  const result = await prisma.chefAction.createMany({
    data: built.map((action) => ({
      restaurantId,
      weeklyReportId: reportId,
      actionKey: action.actionKey,
      title: action.title,
      detail: action.detail,
      ingredientId: action.ingredientId,
      ingredientName: action.ingredientName,
      owner: action.owner,
      dueDate,
      impactAud: action.impactAud,
    })),
    skipDuplicates: true,
  });

  const total = await prisma.chefAction.count({ where: { weeklyReportId: reportId } });
  return { created: result.count, total };
}

export async function listChefActionsForReport(
  reportId: string,
  restaurantId: string,
): Promise<SerializedChefAction[]> {
  await assertReportOwnership(reportId, restaurantId);
  const rows = await prisma.chefAction.findMany({
    where: { weeklyReportId: reportId, restaurantId },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((row) => serialize(row as ChefActionRow));
}

export interface ChefActionPatch {
  status?: "PENDING" | "DONE" | "SKIPPED";
  owner?: ChefActionOwner;
  dueDate?: string | null; // YYYY-MM-DD
}

const PATCHABLE_STATUS: Record<string, ChefActionStatus> = {
  PENDING: ChefActionStatus.PENDING,
  DONE: ChefActionStatus.DONE,
  SKIPPED: ChefActionStatus.SKIPPED,
};

export async function updateChefAction(
  id: string,
  restaurantId: string,
  patch: ChefActionPatch,
): Promise<SerializedChefAction> {
  const data: {
    status?: ChefActionStatus;
    owner?: ChefActionOwner;
    dueDate?: Date | null;
    completedAt?: Date | null;
  } = {};

  if (patch.status !== undefined) {
    const status = PATCHABLE_STATUS[patch.status];
    if (!status) throw new Error(`Invalid status: ${patch.status}`);
    data.status = status;
    // VERIFIED is system-owned (week N+1 auto-verification), never set by hand.
    data.completedAt = status === ChefActionStatus.DONE ? new Date() : null;
  }
  if (patch.owner !== undefined) {
    if (!Object.values(ChefActionOwner).includes(patch.owner)) {
      throw new Error(`Invalid owner: ${patch.owner}`);
    }
    data.owner = patch.owner;
  }
  if (patch.dueDate !== undefined) {
    data.dueDate = patch.dueDate ? new Date(patch.dueDate) : null;
  }

  const updated = await prisma.chefAction.updateMany({
    where: { id, restaurantId },
    data,
  });
  if (updated.count === 0) throw new ChefActionNotFoundError();

  const row = await prisma.chefAction.findFirstOrThrow({
    where: { id, restaurantId },
  });
  return serialize(row as ChefActionRow);
}

function spendMaps(breakdown: IngredientMetric[]): {
  byId: Map<string, number>;
  byName: Map<string, number>;
} {
  const byId = new Map<string, number>();
  const byName = new Map<string, number>();
  for (const ing of breakdown) {
    byId.set(ing.ingredientId, ing.costActualAud);
    byName.set(ing.ingredientName.toLowerCase(), ing.costActualAud);
  }
  return { byId, byName };
}

function lookupSpend(
  maps: { byId: Map<string, number>; byName: Map<string, number> },
  ingredientId: string | null,
  ingredientName: string | null,
): number | null {
  if (ingredientId && maps.byId.has(ingredientId)) {
    return maps.byId.get(ingredientId)!;
  }
  if (ingredientName) {
    const hit = maps.byName.get(ingredientName.toLowerCase());
    if (hit !== undefined) return hit;
  }
  return null;
}

export interface VerifySummary {
  checked: number;
  verified: number;
  improved: number;
  worsened: number;
  insufficientEvidence: number;
  assessmentsCreated: number;
}

export interface SerializedOutcomeAssessment {
  id: string;
  chefActionId: string;
  observedOutcome: OutcomeAssessmentStatus;
  attributableBenefitAud: number | null;
  methodologyType: string;
  limitations: string | null;
  evaluatedAt: string;
}

/**
 * Week N+1 outcome evaluation (non-causal).
 * For each PENDING/DONE action of the prior report, records a spend
 * OBSERVATION as a new ActionOutcomeAssessment row (methodology
 * legacy-spend-delta-v1, attributableBenefitAud always null).
 * Only chef-completed (DONE) actions close as VERIFIED (legacy execution
 * closure) — spend improvement alone never closes an unexecuted action and
 * never claims attributable benefit. A new report appends; retries are idempotent.
 */
export async function verifyPriorChefActions(params: {
  restaurantId: string;
  priorReportId: string;
  evaluatedReportId: string;
  priorMetrics: Pick<WeeklyMetricsJSON, "ingredientBreakdown" | "salesTotal" | "salesDaysCount">;
  currentMetrics: Pick<WeeklyMetricsJSON, "ingredientBreakdown" | "salesTotal" | "salesDaysCount">;
}): Promise<VerifySummary> {
  const { restaurantId, priorReportId, priorMetrics, currentMetrics } = params;

  const open = await prisma.chefAction.findMany({
    where: {
      weeklyReportId: priorReportId,
      restaurantId,
      status: { in: [ChefActionStatus.PENDING, ChefActionStatus.DONE] },
    },
  });

  const summary: VerifySummary = {
    checked: open.length,
    verified: 0,
    improved: 0,
    worsened: 0,
    insufficientEvidence: 0,
    assessmentsCreated: 0,
  };
  if (open.length === 0) return summary;

  const priorMaps = spendMaps(priorMetrics.ingredientBreakdown ?? []);
  const currentMaps = spendMaps(currentMetrics.ingredientBreakdown ?? []);

  const writes: Prisma.PrismaPromise<unknown>[] = [];
  const assessmentWrites: Prisma.PrismaPromise<Prisma.BatchPayload>[] = [];
  for (const action of open) {
    // A retry of the same report/action/methodology is the same assessment.
    // New evaluation reports append; existing evidence is never overwritten.
    const assessmentId = createHash("sha256").update(JSON.stringify([
      restaurantId, action.id, params.evaluatedReportId, "legacy-spend-delta-v1/2026-09-21",
    ])).digest("hex");
    const priorSpend = lookupSpend(priorMaps, action.ingredientId, action.ingredientName);
    const currentSpend = lookupSpend(currentMaps, action.ingredientId, action.ingredientName);
    const observation = observeSpendMovement({
      priorSpendAud: priorSpend,
      currentSpendAud: currentSpend,
      priorSalesTotal: priorMetrics.salesTotal ?? null,
      currentSalesTotal: currentMetrics.salesTotal ?? null,
      priorSalesDays: priorMetrics.salesDaysCount ?? null,
      currentSalesDays: currentMetrics.salesDaysCount ?? null,
      ingredientName: action.ingredientName,
    });
    // Legacy stamp for readers of old snapshots (observation mapped, no causal claim).
    const verification = verifyActionOutcome(priorSpend, currentSpend, action.ingredientName);
    if (!verification && observation.observedDeltaAud == null) {
      if (observation.status === "INSUFFICIENT_EVIDENCE") summary.insufficientEvidence++;
      // Still record the assessment: missing spend IS the evidence.
      assessmentWrites.push(
        prisma.actionOutcomeAssessment.createMany({
          skipDuplicates: true,
          data: {
            restaurantId,
            chefActionId: action.id,
            id: assessmentId,
            methodologyType: "legacy_spend_delta_v1",
            methodologyVersion: "legacy-spend-delta-v1/2026-09-21",
            evidenceRefs: {
              priorReportId,
              evaluatedReportId: params.evaluatedReportId,
              priorSpendAud: priorSpend,
              currentSpendAud: currentSpend,
            },
            observedOutcome: "INSUFFICIENT_EVIDENCE",
            attributableBenefitAud: null,
            limitations: observation.reason,
          },
        }),
      );
      continue;
    }

    // Only chef-completed actions close. Improvement without execution stays open.
    const closes = action.status === ChefActionStatus.DONE;
    if (observation.status === "OBSERVED_IMPROVEMENT") summary.improved++;
    if (observation.status === "OBSERVED_DETERIORATION") summary.worsened++;
    if (observation.status === "INSUFFICIENT_EVIDENCE") summary.insufficientEvidence++;
    if (closes) summary.verified++;

    writes.push(
      prisma.chefAction.update({
        where: { id: action.id },
        data: {
          verifiedOutcome: verification?.outcome ?? "unchanged",
          verifiedDeltaAud: observation.observedDeltaAud ?? verification?.deltaAud ?? 0,
          verificationNote: observation.reason,
          ...(closes ? { status: ChefActionStatus.VERIFIED } : {}),
        },
      }),
    );

    assessmentWrites.push(
      prisma.actionOutcomeAssessment.createMany({
        skipDuplicates: true,
        data: {
          restaurantId,
          chefActionId: action.id,
          id: assessmentId,
          methodologyType: "legacy_spend_delta_v1",
          methodologyVersion: "legacy-spend-delta-v1/2026-09-21",
          evidenceRefs: {
            priorReportId,
            evaluatedReportId: params.evaluatedReportId,
            priorSpendAud: priorSpend,
            currentSpendAud: currentSpend,
            priorSalesTotal: priorMetrics.salesTotal ?? null,
            currentSalesTotal: currentMetrics.salesTotal ?? null,
          },
          observedOutcome: observation.status,
          attributableBenefitAud: null,
          limitations: observation.reason,
        },
      }),
    );
  }

  // Commit execution stamps and evidence atomically; surface persistence failures.
  const results = await prisma.$transaction([...writes, ...assessmentWrites]);
  summary.assessmentsCreated = results.slice(writes.length).reduce<number>(
    (total, result) => total + (result as Prisma.BatchPayload).count, 0,
  );
  return summary;
}

export async function listOutcomeAssessments(
  chefActionId: string,
  restaurantId: string,
): Promise<SerializedOutcomeAssessment[]> {
  const delegate = getOptionalPrismaDelegate<{
    findMany: (args: unknown) => Promise<Array<{
      id: string;
      chefActionId: string;
      observedOutcome: string;
      attributableBenefitAud: { toString: () => string } | number | null;
      methodologyType: string;
      limitations: string | null;
      evaluatedAt: Date;
    }>>;
  }>("actionOutcomeAssessment", "Action outcome assessments");
  if (!delegate?.findMany) return [];
  const rows = await delegate.findMany({
    where: { chefActionId, restaurantId },
    orderBy: { evaluatedAt: "asc" },
  });
  return rows.map((row) => ({
    id: row.id,
    chefActionId: row.chefActionId,
    observedOutcome: row.observedOutcome as OutcomeAssessmentStatus,
    attributableBenefitAud:
      row.attributableBenefitAud != null ? Number(row.attributableBenefitAud.toString()) : null,
    methodologyType: row.methodologyType,
    limitations: row.limitations,
    evaluatedAt: row.evaluatedAt.toISOString(),
  }));
}
