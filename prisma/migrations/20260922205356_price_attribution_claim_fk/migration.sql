-- AddForeignKey (G2 consolidation fix): guarded so the migration is a safe
-- no-op when the table does not exist yet. History order runs this file
-- BEFORE 20260924000000_price_attribution creates "PriceAttributionClaim"
-- (empty-database `migrate deploy` failed here with 42P01). On databases
-- where E03 is already applied the table exists and the FK is added.
-- The companion repair migration 20260925000000_* converges fresh databases
-- (early no-op + late add). Both files are idempotent via pg_constraint.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'PriceAttributionClaim'
  ) AND NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'PriceAttributionClaim_purchaseLineId_fkey'
  ) THEN
    ALTER TABLE "PriceAttributionClaim"
      ADD CONSTRAINT "PriceAttributionClaim_purchaseLineId_fkey"
      FOREIGN KEY ("purchaseLineId") REFERENCES "PurchaseLine"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
