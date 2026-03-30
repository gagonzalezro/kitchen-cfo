-- Kitchen CFO — Fix FL/FLT Beef recipe ingredients
-- Apply via Neon Console SQL Editor (or psql with DIRECT_URL)
--
-- Problem: FL/FLT Beef Burrito/Quesa recipes referenced "Beef Burrito Apr'25 EACH"
-- and "Beef Quesa Apr'25 EACH" as ingredients. The engine couldn't trace these
-- EACH items back to "Braised Beef - HOT KG", causing a false +40% over-order alarm.
--
-- Fix: Remove EACH refs, add Braised Beef - HOT (0.1 kg) directly to all 4 recipes.
--
-- Impact: Expected Braised Beef - HOT consumption goes from 28.9 kg → 34.1 kg
-- (actual: ~40 kg, gap shrinks from 38% to 17% — within normal variance range)

BEGIN;

-- Step 1: Remove EACH beef ingredient refs from FL/FLT recipes
DELETE FROM "RecipeIngredient" ri
USING "Recipe" r, "Ingredient" i
WHERE ri."recipeId" = r.id
  AND ri."ingredientId" = i.id
  AND r."restaurantId" = 'fonda-mexican-seed'
  AND r.name IN (
    'FL Beef Burrito May''25',
    'FLT Beef Burrito May''25',
    'FL Beef Quesa May''25',
    'FLT Beef Quesa May''25'
  )
  AND i.name IN ('Beef Burrito Apr''25', 'Beef Quesa Apr''25');

-- Step 2: Add Braised Beef - HOT (0.1 kg) to each FL/FLT recipe
INSERT INTO "RecipeIngredient" (id, "recipeId", "ingredientId", "quantityEP", "yieldPctOverride")
SELECT
  gen_random_uuid()::text,
  r.id,
  i.id,
  0.100,
  NULL
FROM "Recipe" r
CROSS JOIN "Ingredient" i
WHERE r."restaurantId" = 'fonda-mexican-seed'
  AND r.name IN (
    'FL Beef Burrito May''25',
    'FLT Beef Burrito May''25',
    'FL Beef Quesa May''25',
    'FLT Beef Quesa May''25'
  )
  AND i.name = 'Braised Beef - HOT'
ON CONFLICT ("recipeId", "ingredientId") DO UPDATE SET "quantityEP" = 0.100;

COMMIT;

-- Verify
SELECT r.name, i.name as ingredient, ri."quantityEP"
FROM "RecipeIngredient" ri
JOIN "Recipe" r ON r.id = ri."recipeId"
JOIN "Ingredient" i ON i.id = ri."ingredientId"
WHERE r."restaurantId" = 'fonda-mexican-seed'
  AND r.name IN (
    'FL Beef Burrito May''25', 'FLT Beef Burrito May''25',
    'FL Beef Quesa May''25', 'FLT Beef Quesa May''25'
  )
ORDER BY r.name, i.name;
