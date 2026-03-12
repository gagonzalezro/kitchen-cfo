-- Adds "Tomatoes" ingredient to the seed restaurant if it doesn't exist.
-- Run once in Neon SQL editor (or via psql).
-- Safe: ON CONFLICT does nothing if already present.
-- conversions: box=9 means 1 box = 9 KG (matches Scicluna's "Tomato Box" 9 Kg)

INSERT INTO "Ingredient" (
  id,
  "restaurantId",
  name,
  "baseUnit",
  "defaultYieldPct",
  "currentPriceAP",
  "priceUpdatedAt",
  "isActive",
  conversions,
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  id,
  'Tomatoes',
  'KG'::"Unit",
  100.0,
  4.33,
  now(),
  true,
  '{"box":9}'::jsonb,
  now(),
  now()
FROM "Restaurant"
WHERE id = 'fonda-mexican-seed'
ON CONFLICT ("restaurantId", name) DO NOTHING;
