-- Migration: separate commercial entitlement from operational activation (additive)
-- No automatic flag=true → paid translation. Backfill is an explicit,
-- reviewed assignment per venue (pilot / trial / contract) via
-- grantModuleEntitlement(), which logs a ModuleAccessEvent per grant.
-- Existing ModuleEntitlement rows keep their graceUntil and default to
-- origin MANUAL_GRANT; venues choose enabled/paused via RestaurantModuleSetting
-- (absent = active).

CREATE TYPE "ModuleEntitlementOrigin" AS ENUM (
  'PILOT',
  'TRIAL',
  'CONTRACT',
  'MANUAL_GRANT'
);

ALTER TABLE "ModuleEntitlement"
  ADD COLUMN "origin" "ModuleEntitlementOrigin" NOT NULL DEFAULT 'MANUAL_GRANT',
  ADD COLUMN "validFrom" DATE,
  ADD COLUMN "validUntil" DATE,
  ADD COLUMN "trialEndsAt" TIMESTAMP(3),
  ADD COLUMN "suspendedAt" TIMESTAMP(3),
  ADD COLUMN "suspendReason" TEXT,
  ADD COLUMN "grantedBy" TEXT,
  ADD COLUMN "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  ADD COLUMN "notes" TEXT;

CREATE TABLE "RestaurantModuleSetting" (
  "id" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "moduleId" "ModuleId" NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "updatedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RestaurantModuleSetting_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RestaurantModuleSetting_restaurantId_moduleId_key"
  ON "RestaurantModuleSetting"("restaurantId", "moduleId");

CREATE INDEX "RestaurantModuleSetting_restaurantId_idx"
  ON "RestaurantModuleSetting"("restaurantId");

ALTER TABLE "RestaurantModuleSetting"
  ADD CONSTRAINT "RestaurantModuleSetting_restaurantId_fkey"
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TYPE "ModuleAccessEventKind" AS ENUM (
  'ENTITLEMENT_GRANTED',
  'ENTITLEMENT_REVOKED',
  'ENTITLEMENT_SUSPENDED',
  'ENTITLEMENT_UNSUSPENDED',
  'SETTING_ENABLED',
  'SETTING_DISABLED'
);

CREATE TABLE "ModuleAccessEvent" (
  "id" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "moduleId" "ModuleId" NOT NULL,
  "kind" "ModuleAccessEventKind" NOT NULL,
  "actor" TEXT NOT NULL,
  "reason" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT NOW(),
  CONSTRAINT "ModuleAccessEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ModuleAccessEvent_restaurantId_moduleId_createdAt_idx"
  ON "ModuleAccessEvent"("restaurantId", "moduleId", "createdAt");

CREATE INDEX "ModuleAccessEvent_restaurantId_idx"
  ON "ModuleAccessEvent"("restaurantId");

ALTER TABLE "ModuleAccessEvent"
  ADD CONSTRAINT "ModuleAccessEvent_restaurantId_fkey"
  FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
