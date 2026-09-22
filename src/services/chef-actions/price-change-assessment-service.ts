// src/services/chef-actions/price-change-assessment-service.ts
// Kitchen CFO — Price-change-v1 attribution (E03).
// Evidence-verified, tenant-scoped, transactional. The client selects evidence
// IDs and points at its comparability review; the SERVER resolves product,
// prices, quantities, belonging and windows. Free prices/quantities and
// browser-side verification flags are never accepted — such a request cannot
// even be expressed: there is no field for it.
//
// Outcomes:
//   - structural problems (unknown/cross-tenant ids, unfinished action) → HTTP
//     error, no row;
//   - evidence insufficiency → persisted INSUFFICIENT_EVIDENCE assessment with
//     null benefit (auditable review trail, never a benefit);
//   - proven benefit → persisted ATTRIBUTABLE_BENEFIT assessment plus one
//     exclusive PriceAttributionClaim per current line, all in one
//     transaction. A concurrent or later claim on the same line fails at the
//     database unique key (409), including across actions and methodologies.

import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import {
  assessPriceChangeLines,
  OUTCOME_METHODOLOGY_VERSION,
} from "@/domain/chef-actions/outcomeAssessment";
import type { PriceAssessmentRequest } from "@/validators/price-change-assessment";
import { checkBatchVerificationValidity } from "@/services/purchases/verification-service";

export class PriceAssessmentError extends Error {
  readonly status: 400 | 403 | 404 | 409;
  constructor(message: string, status: 400 | 403 | 404 | 409) {
    super(message);
    this.name = "PriceAssessmentError";
    this.status = status;
  }
}

export interface PriceAssessmentResult {
  assessmentId: string;
  status: string;
  attributableBenefitAud: number | null;
  methodology: string;
  limitations: string[];
  deduped: boolean;
  claimCount: number;
}

type LoadedLine = {
  id: string;
  ingredientId: string;
  quantityAP: unknown;
  unit: string;
  totalCost: unknown;
  invoiceUnit: string | null;
  invoiceUnitCost: unknown;
  baseQuantity: unknown;
  baseUnitCost: unknown;
  purchaseBatch: {
    id: string;
    restaurantId: string;
    supplierId: string;
    invoiceDate: Date;
    invoiceRef: string | null;
    fileHash: string | null;
    verifiedAt: Date | null;
    verifiedBy: string | null;
  };
};

const toNumber = (value: unknown): number => {
  if (typeof value === "number") return value;
  if (value !== null && typeof value === "object" && "toNumber" in value) {
    return (value as { toNumber: () => number }).toNumber();
  }
  return Number(value);
};

const dayOf = (date: Date): string => date.toISOString().slice(0, 10);

function requestHash(restaurantId: string, chefActionId: string, input: PriceAssessmentRequest): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        restaurantId,
        chefActionId,
        evaluatedReportId: input.evaluatedReportId,
        baseline: [...input.baselinePurchaseLineIds].sort(),
        current: [...input.currentPurchaseLineIds].sort(),
        comparisonEvidenceId: input.comparisonEvidenceId,
        supersedes: input.supersedesAssessmentId ?? null,
      }),
    )
    .digest("hex");
}

function serializeAssessment(row: {
  id: string;
  observedOutcome: string;
  attributableBenefitAud: unknown;
  methodologyVersion: string;
  limitations: string | null;
}, claimCount: number, deduped: boolean): PriceAssessmentResult {
  return {
    assessmentId: row.id,
    status: row.observedOutcome,
    attributableBenefitAud: row.attributableBenefitAud == null ? null : toNumber(row.attributableBenefitAud),
    methodology: row.methodologyVersion,
    limitations: row.limitations ? row.limitations.split("; ") : [],
    deduped,
    claimCount,
  };
}

async function persistInsufficient(params: {
  restaurantId: string;
  chefActionId: string;
  evaluatedReportId: string;
  idempotencyKey: string;
  hash: string;
  baselineWeekStart: Date | null;
  baselineWeekEnd: Date | null;
  evaluatedWeekStart: Date | null;
  evaluatedWeekEnd: Date | null;
  limitations: string[];
  evidenceRefs: unknown;
  supersedes: string | null;
}): Promise<PriceAssessmentResult> {
  const refs = [
    ...(params.evidenceRefs as unknown[]),
    ...(params.supersedes ? [{ kind: "supersedes", ref: params.supersedes }] : []),
  ];
  // G2: the INSUFFICIENT path also races on the idempotency key (two
  // concurrent evaluations with the same key). A unique violation means the
  // other transaction won: re-read the winner instead of surfacing 500.
  try {
    const row = await prisma.actionOutcomeAssessment.create({
      data: {
        restaurantId: params.restaurantId,
        chefActionId: params.chefActionId,
        baselineWeekStart: params.baselineWeekStart,
        baselineWeekEnd: params.baselineWeekEnd,
        evaluatedWeekStart: params.evaluatedWeekStart,
        evaluatedWeekEnd: params.evaluatedWeekEnd,
        methodologyType: "price_change_v1",
        methodologyVersion: OUTCOME_METHODOLOGY_VERSION,
        evidenceRefs: refs as never,
        observedOutcome: "INSUFFICIENT_EVIDENCE",
        attributableBenefitAud: null,
        attributedSpendRefs: [],
        idempotencyKey: params.idempotencyKey,
        requestHash: params.hash,
        limitations: params.limitations.join("; "),
      },
    });
    return serializeAssessment(row, 0, false);
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (code === "P2002") {
      const winner = await prisma.actionOutcomeAssessment.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (winner && winner.requestHash === params.hash) {
        const claims = await prisma.priceAttributionClaim.count({ where: { assessmentId: winner.id } });
        return serializeAssessment(winner, claims, true);
      }
      throw new PriceAssessmentError("Idempotency key reused with different evidence", 409);
    }
    throw error;
  }
}

export async function assessActionPriceChange(params: {
  restaurantId: string;
  chefActionId: string;
  actor: string;
  input: PriceAssessmentRequest;
}): Promise<PriceAssessmentResult> {
  const { restaurantId, chefActionId, actor, input } = params;
  void actor;
  const hash = requestHash(restaurantId, chefActionId, input);

  // Idempotency first: same key + same evidence → same result; same key +
  // different evidence → 409. The unique key is the backstop for races.
  const prior = await prisma.actionOutcomeAssessment.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
  });
  if (prior) {
    if (prior.restaurantId !== restaurantId || prior.chefActionId !== chefActionId) {
      throw new PriceAssessmentError("Idempotency key already used by another evaluation", 409);
    }
    if (prior.requestHash !== hash) {
      throw new PriceAssessmentError("Idempotency key reused with different evidence", 409);
    }
    const claims = await prisma.priceAttributionClaim.count({ where: { assessmentId: prior.id } });
    return serializeAssessment(prior, claims, true);
  }

  const overlap = input.baselinePurchaseLineIds.filter((id) => input.currentPurchaseLineIds.includes(id));
  if (overlap.length > 0) {
    throw new PriceAssessmentError("A purchase line cannot be both baseline and current evidence", 400);
  }

  const action = await prisma.chefAction.findFirst({ where: { id: chefActionId, restaurantId } });
  if (!action) throw new PriceAssessmentError("Chef action not found", 404);
  const executedAt: Date | null = action.completedAt ?? action.executedAt ?? null;
  if (action.status !== "DONE" || !executedAt) {
    throw new PriceAssessmentError("Action is not completed with execution evidence", 400);
  }
  const execDay = dayOf(executedAt);

  const evaluatedReport = await prisma.weeklyReport.findFirst({
    where: { id: input.evaluatedReportId, restaurantId },
    select: { id: true, weekStart: true, weekEnd: true },
  });
  if (!evaluatedReport) throw new PriceAssessmentError("Evaluated report not found", 404);

  const lineIds = [...input.baselinePurchaseLineIds, ...input.currentPurchaseLineIds];
  const lines = (await prisma.purchaseLine.findMany({
    where: { id: { in: lineIds } },
    include: { purchaseBatch: true },
  })) as unknown as LoadedLine[];
  if (lines.length !== lineIds.length) {
    throw new PriceAssessmentError("Unknown purchase line in evidence selection", 404);
  }
  for (const line of lines) {
    if (line.purchaseBatch.restaurantId !== restaurantId) {
      throw new PriceAssessmentError("Evidence line from another restaurant", 404);
    }
  }

  const byId = new Map(lines.map((l) => [l.id, l]));
  const baseline = input.baselinePurchaseLineIds.map((id) => byId.get(id)!);
  const current = input.currentPurchaseLineIds.map((id) => byId.get(id)!);

  const evidenceRefs: { kind: string; ref: string; detail?: string }[] = [
    { kind: "report", ref: evaluatedReport.id },
    { kind: "review", ref: input.comparisonEvidenceId, detail: "reviewer comparability attestation (structural checks still server-enforced)" },
    ...baseline.map((l) => ({ kind: "baseline-line", ref: l.id })),
    ...current.map((l) => ({ kind: "current-line", ref: l.id })),
  ];

  const insufficient = (limitations: string[]): Promise<PriceAssessmentResult> => {
    const days = [...baseline, ...current].map((l) => dayOf(l.purchaseBatch.invoiceDate)).sort();
    return persistInsufficient({
      restaurantId,
      chefActionId,
      evaluatedReportId: evaluatedReport.id,
      idempotencyKey: input.idempotencyKey,
      hash,
      baselineWeekStart: days.length > 0 ? new Date(days[0]) : null,
      baselineWeekEnd: days.length > 0 ? new Date(days[days.length - 1]) : null,
      evaluatedWeekStart: evaluatedReport.weekStart,
      evaluatedWeekEnd: evaluatedReport.weekEnd,
      limitations,
      evidenceRefs,
      supersedes: input.supersedesAssessmentId ?? null,
    });
  };

  // 1. Verified batches only. Unverified (including all legacy rows) → insufficient.
  // Also checks if verification was auto-invalidated due to data changes.
  const unverified = [...baseline, ...current].filter(
    (l) => !l.purchaseBatch.verifiedAt || !l.purchaseBatch.verifiedBy,
  );
  if (unverified.length > 0) {
    return insufficient([
      `${unverified.length} evidence line(s) come from unverified invoice batches — verify against the original first.`,
    ]);
  }

  // 1b. Check verification validity (not revoked, not auto-invalidated by data changes).
  const batchIds = new Set(
    [...baseline, ...current].map((l) => l.purchaseBatch.id),
  );
  for (const batchId of batchIds) {
    const validity = await checkBatchVerificationValidity(restaurantId, batchId);
    if (!validity.valid) {
      return insufficient([
        `Batch ${batchId} verification is no longer valid: ${validity.reason}. Re-verify before attributing.`,
      ]);
    }
  }

  // 2. Canonical business identity: a re-exported PDF with a new hash/line id
  //    must not become new evidence. Same supplier/ref/date on different
  //    batches, or a missing ref, means the identity is unresolvable.
  const batchKey = (restaurantId_: string, supplierId: string, ref: string, day: string) =>
    `${restaurantId_}|${supplierId}|${ref}|${day}`;
  const seenBatches = new Map<string, string>();
  for (const line of [...baseline, ...current]) {
    const batch = line.purchaseBatch;
    if (!batch.invoiceRef) {
      return insufficient([`Batch ${batch.id} has no invoice reference — commercial identity unresolvable.`]);
    }
    const key = batchKey(restaurantId, batch.supplierId, batch.invoiceRef, dayOf(batch.invoiceDate));
    const first = seenBatches.get(key);
    if (first && first !== batch.id) {
      return insufficient([
        `Batches ${first} and ${batch.id} share supplier/ref/date — possible re-export or duplicate; reconcile before attributing.`,
      ]);
    }
    seenBatches.set(key, batch.id);
  }

  // 3. Temporal order on day granularity (invoiceDate carries no time):
  //    baseline strictly before execution day, current strictly after.
  //    Same-day ambiguity needs intraday evidence — out of scope.
  const baselineDays = baseline.map((l) => dayOf(l.purchaseBatch.invoiceDate));
  const currentDays = current.map((l) => dayOf(l.purchaseBatch.invoiceDate));
  if (!baselineDays.every((d) => d < execDay)) {
    return insufficient(["Baseline evidence must predate the action execution day."]);
  }
  if (!currentDays.every((d) => d > execDay)) {
    return insufficient(["Evaluated evidence must postdate the action execution day (same-day needs intraday proof)."]);
  }

  // 4. Same product and normalized unit; same supplier and pack; reconciled totals.
  const ingredientIds = new Set([...baseline, ...current].map((l) => l.ingredientId));
  if (ingredientIds.size !== 1) {
    return insufficient(["Evidence spans multiple products — attribute one product per evaluation."]);
  }
  const ingredientId = [...ingredientIds][0];
  if (action.ingredientId && action.ingredientId !== ingredientId) {
    return insufficient(["Evidence product differs from the action product."]);
  }
  const ingredient = await prisma.ingredient.findFirst({ where: { id: ingredientId, restaurantId } });
  if (!ingredient) {
    return insufficient(["Evidence product is not in this restaurant catalog."]);
  }
  const supplierIds = new Set([...baseline, ...current].map((l) => l.purchaseBatch.supplierId));
  if (supplierIds.size !== 1) {
    return insufficient(["Supplier change without reconciled terms — evidence insufficient."]);
  }
  const packs = new Set([...baseline, ...current].map((l) => (l.invoiceUnit ?? "").trim().toLowerCase()));
  if (packs.size !== 1 || [...packs][0] === "") {
    return insufficient(["Pack change or missing pack identity without reconciliation — evidence insufficient."]);
  }
  for (const line of [...baseline, ...current]) {
    if (line.invoiceUnitCost != null) {
      const expected = toNumber(line.quantityAP) * toNumber(line.invoiceUnitCost);
      const actual = toNumber(line.totalCost);
      const tolerance = Math.max(0.02, Math.abs(actual) * 0.005);
      if (!Number.isFinite(expected) || Math.abs(expected - actual) > tolerance) {
        return insufficient([
          `Line ${line.id} total does not reconcile with qty × unit price (discount/tax/credit?) — reconcile before attributing.`,
        ]);
      }
    }
  }

  // 5. Server-resolved normalized economics + Decimal math (no client numbers).
  const computed = assessPriceChangeLines({
    ingredientId,
    ingredientName: ingredient.name,
    baseUnit: ingredient.baseUnit,
    baselineLabel: `${baselineDays.sort()[0]}/${currentDays.sort()[currentDays.length - 1]}`,
    baselineLines: baseline.map((l) => ({ baseUnitCost: toNumber(l.baseUnitCost), baseQuantity: toNumber(l.baseQuantity) })),
    currentLines: current.map((l) => ({ baseUnitCost: toNumber(l.baseUnitCost), baseQuantity: toNumber(l.baseQuantity) })),
  });
  if (computed.status !== "ATTRIBUTABLE_BENEFIT" || computed.attributableBenefitAud == null) {
    return insufficient(computed.limitations);
  }
  const benefit = computed.attributableBenefitAud;

  // 6. One transaction: assessment + exclusive claims. A unique violation on
  //    purchaseLineId (same spend claimed elsewhere, incl. races) → 409 with
  //    no partial benefit. A violation on idempotencyKey → re-read the winner.
  //    Re-verifies batch verification validity inside the transaction to prevent
  //    races between check and persistence.
  //
  //    G2 race closure: the re-read alone does NOT protect the check→commit
  //    interval (READ COMMITTED re-reads see only committed state at read
  //    time; a concurrent revoke/reprocess could commit right after the
  //    re-read and before our commit). The batch rows are therefore locked
  //    with SELECT … FOR UPDATE — in deterministic id order to avoid
  //    deadlocks between concurrent assessments — before re-verifying.
  //    Concurrent revoke/reprocess transactions UPDATE the same rows, so
  //    they block on the lock until this transaction commits or rolls back:
  //    either they applied first (we see revoked state → 409, no benefit)
  //    or they wait and apply after (claims already reserved → their
  //    auto-invalidation/revoke withdraws validity without releasing lines).
  const baselineSorted = [...baselineDays].sort();
  try {
    const created = await prisma.$transaction(async (tx) => {
      // Lock evidence batches first (ordered): serializes concurrent
      // revoke/reprocess writers against this assessment's commit.
      const lockIds = [...new Set([...baseline, ...current].map((l) => l.purchaseBatch.id))].sort();
      for (const batchId of lockIds) {
        await tx.$queryRaw`SELECT "id" FROM "PurchaseBatch" WHERE "id" = ${batchId} FOR UPDATE`;
      }
      // Re-verify batch verification validity inside the transaction.
      // This prevents races where verification is revoked/invalidated between
      // the initial check and the assessment creation.
      // G2: capture the verification version each batch was evaluated
      // against (latest VERIFIED audit event id, if any). Stored in
      // evidenceRefs so later validity checks can pin the evaluation to its
      // historical version: any newer audit event permanently invalidates
      // the evaluation, and re-verification never revalidates it.
      const verificationPins: { kind: "verification-pin"; ref: string; detail: { verificationEventId: string | null; verifiedAt: string | null } }[] = [];
      const batchIds = new Set(
        [...baseline, ...current].map((l) => l.purchaseBatch.id),
      );
      for (const batchId of batchIds) {
        const batch = await tx.purchaseBatch.findUnique({
          where: { id: batchId },
          include: {
            lines: {
              select: {
                id: true,
                ingredientId: true,
                quantityAP: true,
                unit: true,
                totalCost: true,
                invoiceUnit: true,
                invoiceUnitCost: true,
                baseQuantity: true,
                baseUnitCost: true,
              },
            },
            verificationEvents: {
              orderBy: { createdAt: "desc" },
              select: {
                id: true,
                kind: true,
                createdAt: true,
                evidenceSnapshot: true,
              },
            },
          },
        });
        if (!batch || !batch.verifiedAt || !batch.verifiedBy) {
          throw new PriceAssessmentError(
            `Batch ${batchId} verification was revoked or invalidated during processing`,
            409,
          );
        }
        const invalidatedEvent = batch.verificationEvents.find(
          (e) => e.kind === "INVALIDATED_AUTO",
        );
        if (invalidatedEvent) {
          throw new PriceAssessmentError(
            `Batch ${batchId} verification was auto-invalidated during processing`,
            409,
          );
        }
        const verifiedEvent = batch.verificationEvents.find((e) => e.kind === "VERIFIED");
        verificationPins.push({
          kind: "verification-pin",
          ref: batchId,
          detail: {
            verificationEventId: verifiedEvent?.id ?? null,
            verifiedAt: batch.verifiedAt?.toISOString() ?? null,
          },
        });
        if (verifiedEvent && verifiedEvent.evidenceSnapshot) {
          const snapshot = verifiedEvent.evidenceSnapshot as {
            fileHash?: string | null;
            lines?: Array<{
              ingredientId: string;
              baseQuantity: string;
              baseUnitCost: string;
            }>;
          };
          if (snapshot.fileHash !== null && snapshot.fileHash !== batch.fileHash) {
            throw new PriceAssessmentError(
              `Batch ${batchId} file changed since verification during processing`,
              409,
            );
          }
          if (snapshot.lines) {
            const currentLines = batch.lines.map((l) => ({
              ingredientId: l.ingredientId,
              baseQuantity: l.baseQuantity.toString(),
              baseUnitCost: l.baseUnitCost.toString(),
            }));
            const snapLines = [...snapshot.lines].sort((a, b) =>
              a.ingredientId.localeCompare(b.ingredientId),
            );
            const currLines = [...currentLines].sort((a, b) =>
              a.ingredientId.localeCompare(b.ingredientId),
            );
            if (snapLines.length !== currLines.length) {
              throw new PriceAssessmentError(
                `Batch ${batchId} lines added/removed since verification during processing`,
                409,
              );
            }
            for (let i = 0; i < snapLines.length; i++) {
              if (
                snapLines[i].ingredientId !== currLines[i].ingredientId ||
                snapLines[i].baseQuantity !== currLines[i].baseQuantity ||
                snapLines[i].baseUnitCost !== currLines[i].baseUnitCost
              ) {
                throw new PriceAssessmentError(
                  `Batch ${batchId} line data changed since verification during processing`,
                  409,
                );
              }
            }
          }
        }
      }

      const assessment = await tx.actionOutcomeAssessment.create({
        data: {
          restaurantId,
          chefActionId,
          baselineWeekStart: new Date(baselineSorted[0]),
          baselineWeekEnd: new Date(baselineSorted[baselineSorted.length - 1]),
          evaluatedWeekStart: evaluatedReport.weekStart,
          evaluatedWeekEnd: evaluatedReport.weekEnd,
          methodologyType: "price_change_v1",
          methodologyVersion: OUTCOME_METHODOLOGY_VERSION,
          evidenceRefs: [
            ...evidenceRefs,
            ...verificationPins,
            ...(input.supersedesAssessmentId
              ? [{ kind: "supersedes", ref: input.supersedesAssessmentId }]
              : []),
          ] as never,
          observedOutcome: "ATTRIBUTABLE_BENEFIT",
          attributableBenefitAud: benefit,
          attributedSpendRefs: [{ ingredientId, amountAud: benefit, basis: "price-change-v1", methodology: computed.methodology }],
          idempotencyKey: input.idempotencyKey,
          requestHash: hash,
          limitations: computed.limitations.join("; "),
        },
      });
      const pinByBatch = new Map(verificationPins.map((p) => [p.ref, p.detail]));
      for (const line of current) {
        const batch = line.purchaseBatch;
        await tx.priceAttributionClaim.create({
          data: {
            restaurantId,
            assessmentId: assessment.id,
            purchaseLineId: line.id,
            claimedQty: toNumber(line.baseQuantity),
            claimedUnitPrice: toNumber(line.baseUnitCost),
            snapshotJson: {
              ingredientId,
              baseUnit: ingredient.baseUnit,
              batchId: batch.id,
              invoiceRef: batch.invoiceRef,
              invoiceDate: dayOf(batch.invoiceDate),
              fileHash: batch.fileHash,
              verifiedAt: batch.verifiedAt?.toISOString() ?? null,
              verifiedBy: batch.verifiedBy,
              // G2: pins the claim to the exact VERIFIED audit event the
              // evaluation relied on (null when verified without an event,
              // e.g. legacy rows). Lets auditors tie the claim to its
              // historical evidence version.
              verificationEventId: pinByBatch.get(batch.id)?.verificationEventId ?? null,
            },
          },
        });
      }
      return assessment;
    });
    return serializeAssessment(created, current.length, false);
  } catch (error) {
    if (error instanceof PriceAssessmentError) throw error;
    const code = (error as { code?: string })?.code;
    const target = (error as { meta?: { target?: string[] } })?.meta?.target ?? [];
    if (code === "P2002") {
      if (target.includes("purchaseLineId")) {
        throw new PriceAssessmentError(
          "Evidence line already attributed to another evaluation — no partial benefit recorded",
          409,
        );
      }
      if (target.includes("idempotencyKey")) {
        const winner = await prisma.actionOutcomeAssessment.findUnique({
          where: { idempotencyKey: input.idempotencyKey },
        });
        if (winner && winner.requestHash === hash) {
          const claims = await prisma.priceAttributionClaim.count({ where: { assessmentId: winner.id } });
          return serializeAssessment(winner, claims, true);
        }
        throw new PriceAssessmentError("Idempotency key reused with different evidence", 409);
      }
    }
    throw error;
  }
}
