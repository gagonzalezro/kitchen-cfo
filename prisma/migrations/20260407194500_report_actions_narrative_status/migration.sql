-- CreateEnum
CREATE TYPE "NarrativeStatus" AS ENUM ('PENDING', 'GENERATED', 'FAILED', 'SKIPPED');

-- AlterTable
ALTER TABLE "WeeklyReport"
ADD COLUMN "actionsJson" JSONB,
ADD COLUMN "narrativeError" TEXT,
ADD COLUMN "narrativeStatus" "NarrativeStatus" NOT NULL DEFAULT 'PENDING';

-- Backfill narrative status for existing rows
UPDATE "WeeklyReport"
SET "narrativeStatus" = CASE
  WHEN "narrativeOwner" IS NOT NULL OR "narrativeChef" IS NOT NULL THEN 'GENERATED'::"NarrativeStatus"
  WHEN "status" = 'FAILED' AND "metricsJson" IS NOT NULL THEN 'FAILED'::"NarrativeStatus"
  ELSE 'PENDING'::"NarrativeStatus"
END;

-- Historical narrative failures should remain valid reports
UPDATE "WeeklyReport"
SET
  "status" = 'GENERATED',
  "narrativeError" = COALESCE("narrativeError", 'Narrative generation failed')
WHERE "status" = 'FAILED'
  AND "metricsJson" IS NOT NULL;
