-- Migration: durable per-recipient delivery ledger + provider webhook inbox (E04)
-- Purely additive. No existing rows change; no backfill.
-- ReportDelivery persists one row per report/channel/recipient/content-version:
-- a repeated send with the same idempotencyKey reuses the ACCEPTED row instead
-- of resending, and a failed recipient retries without regenerating the report
-- or resending the recipient that already succeeded.
-- InboundEvent persists one row per provider eventId BEFORE processing so a
-- replayed webhook returns the stored outcome instead of re-importing, and a
-- transient failure is visible as FAILED_TRANSIENT (provider retries) rather
-- than a misleading HTTP 200.

CREATE TABLE "ReportDelivery" (
  "id" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "weeklyReportId" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "providerMessageId" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "contentHash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 1,
  "lastError" TEXT,
  "nextRetryAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ReportDelivery_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReportDelivery_idempotencyKey_key"
  ON "ReportDelivery"("idempotencyKey");

CREATE INDEX "ReportDelivery_restaurantId_weeklyReportId_idx"
  ON "ReportDelivery"("restaurantId", "weeklyReportId");

CREATE INDEX "ReportDelivery_status_nextRetryAt_idx"
  ON "ReportDelivery"("status", "nextRetryAt");

ALTER TABLE "ReportDelivery"
  ADD CONSTRAINT "ReportDelivery_restaurantId_fkey"
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ReportDelivery"
  ADD CONSTRAINT "ReportDelivery_weeklyReportId_fkey"
  FOREIGN KEY ("weeklyReportId") REFERENCES "WeeklyReport"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "InboundEvent" (
  "id" TEXT NOT NULL,
  "provider" TEXT NOT NULL DEFAULT 'resend',
  "eventId" TEXT NOT NULL,
  "eventType" TEXT,
  "restaurantId" TEXT,
  "status" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 1,
  "error" TEXT,
  "resultSummary" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InboundEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "InboundEvent_eventId_key"
  ON "InboundEvent"("eventId");

CREATE INDEX "InboundEvent_restaurantId_idx"
  ON "InboundEvent"("restaurantId");

ALTER TABLE "InboundEvent"
  ADD CONSTRAINT "InboundEvent_restaurantId_fkey"
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
