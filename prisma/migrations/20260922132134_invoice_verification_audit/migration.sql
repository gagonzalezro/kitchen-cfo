-- CreateEnum
CREATE TYPE "VerificationEventKind" AS ENUM ('VERIFIED', 'REVOKED', 'INVALIDATED_AUTO');

-- AlterEnum
ALTER TYPE "ReportStatus" ADD VALUE 'QUEUED';

-- CreateTable
CREATE TABLE "PurchaseBatchVerificationAudit" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "purchaseBatchId" TEXT NOT NULL,
    "kind" "VerificationEventKind" NOT NULL,
    "actor" TEXT NOT NULL,
    "reason" TEXT,
    "evidenceSnapshot" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseBatchVerificationAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PurchaseBatchVerificationAudit_restaurantId_idx" ON "PurchaseBatchVerificationAudit"("restaurantId");

-- CreateIndex
CREATE INDEX "PurchaseBatchVerificationAudit_purchaseBatchId_idx" ON "PurchaseBatchVerificationAudit"("purchaseBatchId");

-- AddForeignKey
ALTER TABLE "PurchaseBatchVerificationAudit" ADD CONSTRAINT "PurchaseBatchVerificationAudit_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseBatchVerificationAudit" ADD CONSTRAINT "PurchaseBatchVerificationAudit_purchaseBatchId_fkey" FOREIGN KEY ("purchaseBatchId") REFERENCES "PurchaseBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
