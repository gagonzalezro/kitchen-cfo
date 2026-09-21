-- CreateEnum
CREATE TYPE "ChefActionStatus" AS ENUM ('PENDING', 'DONE', 'VERIFIED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "ChefActionOwner" AS ENUM ('KITCHEN', 'OWNER', 'SHARED');

-- AlterTable: WhatsApp push phones (nullable, additive)
ALTER TABLE "Restaurant" ADD COLUMN "ownerPhone" TEXT;
ALTER TABLE "Restaurant" ADD COLUMN "chefPhone" TEXT;

-- CreateTable
CREATE TABLE "ChefAction" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "weeklyReportId" TEXT NOT NULL,
    "actionKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "ingredientId" TEXT,
    "ingredientName" TEXT,
    "owner" "ChefActionOwner" NOT NULL DEFAULT 'KITCHEN',
    "dueDate" DATE,
    "status" "ChefActionStatus" NOT NULL DEFAULT 'PENDING',
    "completedAt" TIMESTAMP(3),
    "verifiedOutcome" TEXT,
    "verifiedDeltaAud" DECIMAL(10,2),
    "verificationNote" TEXT,
    "impactAud" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChefAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChefAction_weeklyReportId_actionKey_key" ON "ChefAction"("weeklyReportId", "actionKey");

-- CreateIndex
CREATE INDEX "ChefAction_restaurantId_status_idx" ON "ChefAction"("restaurantId", "status");

-- CreateIndex
CREATE INDEX "ChefAction_weeklyReportId_idx" ON "ChefAction"("weeklyReportId");

-- AddForeignKey
ALTER TABLE "ChefAction" ADD CONSTRAINT "ChefAction_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChefAction" ADD CONSTRAINT "ChefAction_weeklyReportId_fkey" FOREIGN KEY ("weeklyReportId") REFERENCES "WeeklyReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;
