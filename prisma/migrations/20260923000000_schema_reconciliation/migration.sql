-- Migration: versioned reconciliation of db-push drift (E04 pre-E03 gate).
-- READ THIS BEFORE EDITING HISTORY: several features landed via `db push`
-- without migrations (prep lists, intelligence flags, report runs, purchase/
-- sales fileHash, restaurant branches/scan config, report snapshots, POS
-- enrichment). Staging/production built that way already HAVE these objects;
-- history-built databases do NOT. This migration converges both targets
-- WITHOUT touching applied migrations and WITHOUT deleting data:
--   - every statement is guarded (IF NOT EXISTS / catalog check), so it is a
--     no-op where the object already exists (staging) and a repair where it
--     is missing (history-built);
--   - purely additive except the 7 restaurantId FKs below, which change
--     ON DELETE CASCADE → RESTRICT to match the schema and ADR-0003
--     ("ledger data is never deleted"). Venue deletion must fail while ledger
--     rows reference it instead of cascading the wipe. This is an explicit,
--     reviewed behavior change — see D14 in the validation decision log.
-- Deliberately EXCLUDED: ReportStatus.QUEUED has zero consumers (grep shows
-- only the schema declaration). Its feature migration must add the variant
-- when the first writer lands; a reserved value is not backfilled here.

-- ── 1. Missing enum types (guarded; CREATE TYPE has no IF NOT EXISTS) ──
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'RunStatus') THEN
    CREATE TYPE "RunStatus" AS ENUM ('RUNNING', 'METRICS_DONE', 'NARRATIVE_DONE', 'DONE', 'FAILED_RETRYABLE', 'FAILED_FINAL');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PrepItemType') THEN
    CREATE TYPE "PrepItemType" AS ENUM ('PREPARATION', 'INGREDIENT');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PrepFeedback') THEN
    CREATE TYPE "PrepFeedback" AS ENUM ('LEFTOVER', 'JUST_RIGHT', 'RAN_OUT');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'PrepTaskStatus') THEN
    CREATE TYPE "PrepTaskStatus" AS ENUM ('PENDING', 'DONE');
  END IF;
END $$;

-- ── 2. Missing tables (IF NOT EXISTS: no-op on db-push-built databases) ──
CREATE TABLE IF NOT EXISTS "IngredientPack" (
  "id" TEXT NOT NULL,
  "ingredientId" TEXT NOT NULL,
  "supplierId" TEXT,
  "packName" TEXT NOT NULL,
  "factor" DECIMAL(10,4) NOT NULL,
  "price" DECIMAL(10,4),
  "yieldPct" DECIMAL(5,2),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "IngredientPack_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RecipeSubRecipe" (
  "id" TEXT NOT NULL,
  "recipeId" TEXT NOT NULL,
  "subRecipeId" TEXT NOT NULL,
  "quantity" DECIMAL(65,30) NOT NULL DEFAULT 1,
  CONSTRAINT "RecipeSubRecipe_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ReportRun" (
  "id" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "weekStart" DATE NOT NULL,
  "triggeredBy" TEXT NOT NULL,
  "step" TEXT,
  "status" "RunStatus" NOT NULL DEFAULT 'RUNNING',
  "reportId" TEXT,
  "attempt" INTEGER NOT NULL DEFAULT 1,
  "error" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "finishedAt" TIMESTAMP(3),
  CONSTRAINT "ReportRun_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "FeatureFlag" (
  "id" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "defaultOn" BOOLEAN NOT NULL DEFAULT true,
  "category" TEXT NOT NULL DEFAULT 'detector',
  CONSTRAINT "FeatureFlag_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RestaurantFeatureFlag" (
  "id" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "flagId" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RestaurantFeatureFlag_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PrepItem" (
  "id" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" "PrepItemType" NOT NULL,
  "ingredientId" TEXT,
  "unitLabel" TEXT NOT NULL,
  "baseQty" DECIMAL(10,3) NOT NULL,
  "station" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PrepItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PrepTask" (
  "id" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "prepItemId" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "suggestedQty" DECIMAL(10,3) NOT NULL,
  "plannedQty" DECIMAL(10,3),
  "status" "PrepTaskStatus" NOT NULL DEFAULT 'PENDING',
  "feedback" "PrepFeedback",
  "feedbackQty" DECIMAL(10,3),
  "notes" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PrepTask_pkey" PRIMARY KEY ("id")
);

-- ── 3. Missing columns (IF NOT EXISTS; all nullable or defaulted) ──
ALTER TABLE "PosItem" ADD COLUMN IF NOT EXISTS "category" TEXT;
ALTER TABLE "PosItem" ADD COLUMN IF NOT EXISTS "foodCostAud" DECIMAL(10,5);
ALTER TABLE "PosItem" ADD COLUMN IF NOT EXISTS "foodCostPct" DECIMAL(8,4);
ALTER TABLE "PosItem" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "PurchaseBatch" ADD COLUMN IF NOT EXISTS "fileHash" TEXT;
ALTER TABLE "PurchaseBatch" ADD COLUMN IF NOT EXISTS "unmatchedLines" JSONB;
ALTER TABLE "Restaurant" ADD COLUMN IF NOT EXISTS "ollamaBaseUrl" TEXT;
ALTER TABLE "Restaurant" ADD COLUMN IF NOT EXISTS "ollamaVisionModel" TEXT;
ALTER TABLE "Restaurant" ADD COLUMN IF NOT EXISTS "onboardingState" JSONB;
ALTER TABLE "Restaurant" ADD COLUMN IF NOT EXISTS "parentId" TEXT;
ALTER TABLE "Restaurant" ADD COLUMN IF NOT EXISTS "scanProvider" TEXT;
ALTER TABLE "SalesBatch" ADD COLUMN IF NOT EXISTS "fileHash" TEXT;
ALTER TABLE "WeeklyReport" ADD COLUMN IF NOT EXISTS "snapshotJson" JSONB;

-- ── 4. Missing indexes (IF NOT EXISTS) ──
CREATE INDEX IF NOT EXISTS "IngredientPack_ingredientId_idx" ON "IngredientPack"("ingredientId");
CREATE INDEX IF NOT EXISTS "IngredientPack_supplierId_idx" ON "IngredientPack"("supplierId");
CREATE UNIQUE INDEX IF NOT EXISTS "IngredientPack_ingredientId_packName_key" ON "IngredientPack"("ingredientId", "packName");
CREATE INDEX IF NOT EXISTS "RecipeSubRecipe_recipeId_idx" ON "RecipeSubRecipe"("recipeId");
CREATE INDEX IF NOT EXISTS "RecipeSubRecipe_subRecipeId_idx" ON "RecipeSubRecipe"("subRecipeId");
CREATE UNIQUE INDEX IF NOT EXISTS "RecipeSubRecipe_recipeId_subRecipeId_key" ON "RecipeSubRecipe"("recipeId", "subRecipeId");
CREATE INDEX IF NOT EXISTS "ReportRun_restaurantId_weekStart_idx" ON "ReportRun"("restaurantId", "weekStart");
CREATE INDEX IF NOT EXISTS "ReportRun_status_idx" ON "ReportRun"("status");
CREATE INDEX IF NOT EXISTS "ReportRun_startedAt_idx" ON "ReportRun"("startedAt");
CREATE INDEX IF NOT EXISTS "RestaurantFeatureFlag_restaurantId_idx" ON "RestaurantFeatureFlag"("restaurantId");
CREATE UNIQUE INDEX IF NOT EXISTS "RestaurantFeatureFlag_restaurantId_flagId_key" ON "RestaurantFeatureFlag"("restaurantId", "flagId");
CREATE INDEX IF NOT EXISTS "PrepItem_restaurantId_isActive_idx" ON "PrepItem"("restaurantId", "isActive");
CREATE UNIQUE INDEX IF NOT EXISTS "PrepItem_restaurantId_name_key" ON "PrepItem"("restaurantId", "name");
CREATE INDEX IF NOT EXISTS "PrepTask_restaurantId_date_idx" ON "PrepTask"("restaurantId", "date");
CREATE UNIQUE INDEX IF NOT EXISTS "PrepTask_prepItemId_date_key" ON "PrepTask"("prepItemId", "date");
CREATE INDEX IF NOT EXISTS "DisputeLog_weeklyReportId_idx" ON "DisputeLog"("weeklyReportId");
CREATE INDEX IF NOT EXISTS "PosItemRecipe_recipeId_idx" ON "PosItemRecipe"("recipeId");
CREATE UNIQUE INDEX IF NOT EXISTS "PurchaseBatch_restaurantId_fileHash_key" ON "PurchaseBatch"("restaurantId", "fileHash");
CREATE INDEX IF NOT EXISTS "PurchaseLine_ingredientId_idx" ON "PurchaseLine"("ingredientId");
CREATE INDEX IF NOT EXISTS "RecipeIngredient_ingredientId_idx" ON "RecipeIngredient"("ingredientId");
CREATE INDEX IF NOT EXISTS "ReportFeedback_weeklyReportId_idx" ON "ReportFeedback"("weeklyReportId");
CREATE INDEX IF NOT EXISTS "Restaurant_parentId_idx" ON "Restaurant"("parentId");
CREATE UNIQUE INDEX IF NOT EXISTS "SalesBatch_restaurantId_fileHash_key" ON "SalesBatch"("restaurantId", "fileHash");
CREATE INDEX IF NOT EXISTS "SalesLineRecipe_salesLineId_idx" ON "SalesLineRecipe"("salesLineId");
CREATE INDEX IF NOT EXISTS "SalesLineRecipe_recipeId_idx" ON "SalesLineRecipe"("recipeId");

-- ── 5. Missing foreign keys (guarded by constraint name) ──
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Restaurant_parentId_fkey') THEN
    ALTER TABLE "Restaurant" ADD CONSTRAINT "Restaurant_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Restaurant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IngredientPack_ingredientId_fkey') THEN
    ALTER TABLE "IngredientPack" ADD CONSTRAINT "IngredientPack_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'IngredientPack_supplierId_fkey') THEN
    ALTER TABLE "IngredientPack" ADD CONSTRAINT "IngredientPack_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RecipeSubRecipe_recipeId_fkey') THEN
    ALTER TABLE "RecipeSubRecipe" ADD CONSTRAINT "RecipeSubRecipe_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "Recipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RecipeSubRecipe_subRecipeId_fkey') THEN
    ALTER TABLE "RecipeSubRecipe" ADD CONSTRAINT "RecipeSubRecipe_subRecipeId_fkey" FOREIGN KEY ("subRecipeId") REFERENCES "Recipe"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ReportRun_restaurantId_fkey') THEN
    ALTER TABLE "ReportRun" ADD CONSTRAINT "ReportRun_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ReportRun_reportId_fkey') THEN
    ALTER TABLE "ReportRun" ADD CONSTRAINT "ReportRun_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "WeeklyReport"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RestaurantFeatureFlag_restaurantId_fkey') THEN
    ALTER TABLE "RestaurantFeatureFlag" ADD CONSTRAINT "RestaurantFeatureFlag_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RestaurantFeatureFlag_flagId_fkey') THEN
    ALTER TABLE "RestaurantFeatureFlag" ADD CONSTRAINT "RestaurantFeatureFlag_flagId_fkey" FOREIGN KEY ("flagId") REFERENCES "FeatureFlag"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PrepItem_restaurantId_fkey') THEN
    ALTER TABLE "PrepItem" ADD CONSTRAINT "PrepItem_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PrepItem_ingredientId_fkey') THEN
    ALTER TABLE "PrepItem" ADD CONSTRAINT "PrepItem_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "Ingredient"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PrepTask_prepItemId_fkey') THEN
    ALTER TABLE "PrepTask" ADD CONSTRAINT "PrepTask_prepItemId_fkey" FOREIGN KEY ("prepItemId") REFERENCES "PrepItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- ── 6. CASCADE → RESTRICT realignment (D14; venue deletion must not wipe ledgers) ──
-- Only the CASCADE variant is replaced. A db-push-built database already has
-- RESTRICT and skips the swap; a history-built one gets the schema behavior.
DO $$
DECLARE
  fk TEXT;
BEGIN
  FOREACH fk IN ARRAY ARRAY[
    'BookingSettings_restaurantId_fkey',
    'CapacitySlot_restaurantId_fkey',
    'ChefAction_restaurantId_fkey',
    'Guest_restaurantId_fkey',
    'ModuleEntitlement_restaurantId_fkey',
    'Reservation_restaurantId_fkey',
    'ReservationEvent_restaurantId_fkey'
  ] LOOP
    IF EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = fk AND confdeltype = 'c'
    ) THEN
      EXECUTE format(
        'ALTER TABLE %I DROP CONSTRAINT %I',
        split_part(fk, '_restaurantId_fkey', 1), fk
      );
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE',
        split_part(fk, '_restaurantId_fkey', 1), fk
      );
    END IF;
  END LOOP;
END $$;
