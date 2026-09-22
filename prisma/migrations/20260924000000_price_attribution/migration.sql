-- Migration: price-change-v1 attribution evidence (E03)
-- Purely additive. No existing rows change.
-- 1. PurchaseBatch.verifiedAt/verifiedBy: human verification against the
--    original invoice. NULL (including all pre-existing rows) means
--    unverified, and unverified batches can never support an attribution —
--    default-deny, no backfill.
-- 2. PriceAttributionClaim: exclusive full-line reservation. The global unique
--    on purchaseLineId is the database-level guarantee against double
--    attribution across actions, methodologies and concurrent transactions.
-- 3. ActionOutcomeAssessment.idempotencyKey (nullable unique; multiple NULLs
--    allowed) + requestHash: identical replay returns the same assessment,
--    same key with different evidence conflicts (409).

ALTER TABLE "PurchaseBatch"
  ADD COLUMN "verifiedAt" TIMESTAMP(3),
  ADD COLUMN "verifiedBy" TEXT;

ALTER TABLE "ActionOutcomeAssessment"
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "requestHash" TEXT;

CREATE UNIQUE INDEX "ActionOutcomeAssessment_idempotencyKey_key"
  ON "ActionOutcomeAssessment"("idempotencyKey");

CREATE TABLE "PriceAttributionClaim" (
  "id" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "assessmentId" TEXT NOT NULL,
  "purchaseLineId" TEXT NOT NULL,
  "claimedQty" DECIMAL(10,4) NOT NULL,
  "claimedUnitPrice" DECIMAL(10,4) NOT NULL,
  "snapshotJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PriceAttributionClaim_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PriceAttributionClaim_purchaseLineId_key"
  ON "PriceAttributionClaim"("purchaseLineId");

CREATE INDEX "PriceAttributionClaim_restaurantId_idx"
  ON "PriceAttributionClaim"("restaurantId");

CREATE INDEX "PriceAttributionClaim_assessmentId_idx"
  ON "PriceAttributionClaim"("assessmentId");

ALTER TABLE "PriceAttributionClaim"
  ADD CONSTRAINT "PriceAttributionClaim_restaurantId_fkey"
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "PriceAttributionClaim"
  ADD CONSTRAINT "PriceAttributionClaim_assessmentId_fkey"
  FOREIGN KEY ("assessmentId") REFERENCES "ActionOutcomeAssessment"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
