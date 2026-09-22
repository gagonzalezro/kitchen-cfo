-- Repair migration (G2 consolidation): converge the purchaseLine FK on
-- databases where 20260922205356 ran as a no-op (fresh `migrate deploy`
-- reaches that file before 20260924000000 creates the table).
-- Guarded + idempotent: no-op when the table is absent (nothing to repair
-- yet — impossible at this point in history order, but harmless) or when
-- the constraint already exists (E03-upgraded databases where the early
-- migration added it). No data change, additive only.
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
