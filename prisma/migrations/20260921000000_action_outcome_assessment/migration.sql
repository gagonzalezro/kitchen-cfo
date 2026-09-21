-- Migration: separate action execution from outcome assessment (additive, no rewrite)
-- Preserves ChefAction history. VERIFIED stays as legacy closure; new outcome
-- rows append to ActionOutcomeAssessment. Attributable benefit is null unless
-- an explicit methodology proves it.

CREATE TYPE "OutcomeAssessmentStatus" AS ENUM (
  'NOT_EVALUATED',
  'INSUFFICIENT_EVIDENCE',
  'OBSERVED_IMPROVEMENT',
  'NO_OBSERVED_IMPROVEMENT',
  'OBSERVED_DETERIORATION',
  'ATTRIBUTABLE_BENEFIT'
);

CREATE TYPE "OutcomeMethodologyType" AS ENUM (
  'legacy_spend_delta_v1',
  'price_change_v1'
);

CREATE TABLE "ActionOutcomeAssessment" (
  "id" TIMESTAMPTZ NOT NULL DEFAULT gen_random_uuid(),
  "restaurantId" TEXT NOT NULL,
  "chefActionId" TEXT NOT NULL,
  "baselineWeekStart" DATE,
  "baselineWeekEnd" DATE,
  "evaluatedWeekStart" DATE,
  "evaluatedWeekEnd" DATE,
  "methodologyType" "OutcomeMethodologyType" NOT NULL DEFAULT 'legacy_spend_delta_v1',
  "methodologyVersion" TEXT NOT NULL DEFAULT 'legacy-spend-delta-v1/2026-09-21',
  "evidenceRefs" JSONB,
  "observedOutcome" "OutcomeAssessmentStatus" NOT NULL DEFAULT 'NOT_EVALUATED',
  "attributableBenefitAud" DECIMAL(10,2),
  "limitations" TEXT,
  "evaluatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "ActionOutcomeAssessment_pkey" PRIMARY KEY ("id")
);

-- gen_random_uuid() needs pgcrypto; fall back to cuid-style ids from Prisma.
-- Prisma generates cuid() ids client-side, so no DB default dependency.
ALTER TABLE "ActionOutcomeAssessment" ALTER COLUMN "id" DROP DEFAULT;

ALTER TABLE "ActionOutcomeAssessment"
  ADD CONSTRAINT "ActionOutcomeAssessment_restaurantId_fkey"
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ActionOutcomeAssessment"
  ADD CONSTRAINT "ActionOutcomeAssessment_chefActionId_fkey"
  FOREIGN KEY ("chefActionId") REFERENCES "ChefAction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX "ActionOutcomeAssessment_chefActionId_evaluatedAt_idx"
  ON "ActionOutcomeAssessment"("chefActionId", "evaluatedAt");

CREATE INDEX "ActionOutcomeAssessment_restaurantId_observedOutcome_idx"
  ON "ActionOutcomeAssessment"("restaurantId", "observedOutcome");
