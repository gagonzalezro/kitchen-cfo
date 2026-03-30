-- CreateEnum
CREATE TYPE "InsightRuleMetric" AS ENUM ('RECURRING_INGREDIENT_LEAKAGE', 'RECURRENT_WASTE', 'PURCHASE_SURGE', 'SUPPLIER_PRICE_VOLATILITY', 'BRANCH_VARIANCE');

-- CreateEnum
CREATE TYPE "InsightRuleSeverity" AS ENUM ('INFO', 'WATCH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "InsightRuleScope" AS ENUM ('RESTAURANT', 'BRAND');

-- CreateEnum
CREATE TYPE "ActionMemoryStatus" AS ENUM ('WATCH', 'ACCEPTED', 'RESOLVED', 'FALSE_POSITIVE');

-- CreateEnum
CREATE TYPE "ActionMemoryKind" AS ENUM ('INGREDIENT', 'SUPPLIER', 'HQ');

-- CreateTable
CREATE TABLE "InsightRule" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "metric" "InsightRuleMetric" NOT NULL,
    "scope" "InsightRuleScope" NOT NULL DEFAULT 'RESTAURANT',
    "severity" "InsightRuleSeverity" NOT NULL DEFAULT 'WATCH',
    "threshold" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "minOccurrences" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InsightRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ActionMemory" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "kind" "ActionMemoryKind" NOT NULL,
    "memoryKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "entityId" TEXT,
    "entityName" TEXT NOT NULL,
    "status" "ActionMemoryStatus" NOT NULL DEFAULT 'WATCH',
    "impactAud" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "occurrences" INTEGER NOT NULL DEFAULT 1,
    "firstSeenWeek" DATE,
    "lastSeenWeek" DATE,
    "note" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActionMemory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InsightRule_restaurantId_isActive_idx" ON "InsightRule"("restaurantId", "isActive");

-- CreateIndex
CREATE INDEX "ActionMemory_restaurantId_status_idx" ON "ActionMemory"("restaurantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ActionMemory_restaurantId_memoryKey_key" ON "ActionMemory"("restaurantId", "memoryKey");

-- AddForeignKey
ALTER TABLE "InsightRule" ADD CONSTRAINT "InsightRule_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActionMemory" ADD CONSTRAINT "ActionMemory_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
