-- Kitchen CFO — Real POS Code Mapping
-- Run this in Neon Console (SQL Editor) after prisma db seed
-- Maps real POS codes from sales-detail-day.json to seed recipes

-- Step 1: Insert real PosItem records
-- NOTE: PosItem has no createdAt/updatedAt in schema
INSERT INTO "PosItem" (id, "restaurantId", "posCode", name, "currentPrice")
VALUES
  -- Quesadillas
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2579', 'Fonda Quesa Lunch Sep''25',  22.00),
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2707', 'Chicken Quesa Oct''25',      20.00),
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2706', 'Pork Quesa Oct''25',         20.00),
  -- Bowls
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2334', 'Burrito Bowl Apr''25',       18.00),
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2278', 'New Mex Bim Bap Jan''25',    18.00),
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2274', 'Santa Fe',                   17.00),
  -- Burritos
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2313', 'Chicken Burrito Apr''25',    21.00),
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2580', 'Fonda Burrito Lunch Sep''25',21.00),
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2318', 'Pork Burrito Apr''25',       20.00),
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2317', 'Fish Burrito Apr''25',       22.00),
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2383', 'Beef Burrito Apr''25',       21.00),
  -- Nachos
  (gen_random_uuid()::text, 'fonda-mexican-seed', '1571', 'Loaded Nachos',              24.00),
  (gen_random_uuid()::text, 'fonda-mexican-seed', '1570', 'Nachos',                     18.00),
  -- Tacos
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2325', 'Fish Taco Apr''25',          16.00),
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2327', 'Prawn Taco Apr''25',         17.00),
  (gen_random_uuid()::text, 'fonda-mexican-seed', '2326', 'Chicken Taco Apr''25',       16.00),
  -- Chips/sides
  (gen_random_uuid()::text, 'fonda-mexican-seed', '46',   'Tortilla Crisps',             8.00)
ON CONFLICT ("restaurantId", "posCode") DO NOTHING;


-- Step 2: Link PosItems to recipes via PosItemRecipe
-- Quesadillas → "Quesadilla de Pollo"
INSERT INTO "PosItemRecipe" (id, "posItemId", "recipeId", "recipeFactor")
SELECT gen_random_uuid()::text, pi.id, r.id, 1.0
FROM "PosItem" pi
CROSS JOIN "Recipe" r
WHERE pi."restaurantId" = 'fonda-mexican-seed'
  AND r."restaurantId"  = 'fonda-mexican-seed'
  AND pi."posCode" IN ('2579', '2707', '2706')
  AND r.name = 'Quesadilla de Pollo'
ON CONFLICT ("posItemId", "recipeId") DO NOTHING;

-- Bowls → "Bowl Arroz Chipotle"
INSERT INTO "PosItemRecipe" (id, "posItemId", "recipeId", "recipeFactor")
SELECT gen_random_uuid()::text, pi.id, r.id, 1.0
FROM "PosItem" pi
CROSS JOIN "Recipe" r
WHERE pi."restaurantId" = 'fonda-mexican-seed'
  AND r."restaurantId"  = 'fonda-mexican-seed'
  AND pi."posCode" IN ('2334', '2278', '2274')
  AND r.name = 'Bowl Arroz Chipotle'
ON CONFLICT ("posItemId", "recipeId") DO NOTHING;

-- Burritos → "Burrito Vegetariano"
INSERT INTO "PosItemRecipe" (id, "posItemId", "recipeId", "recipeFactor")
SELECT gen_random_uuid()::text, pi.id, r.id, 1.0
FROM "PosItem" pi
CROSS JOIN "Recipe" r
WHERE pi."restaurantId" = 'fonda-mexican-seed'
  AND r."restaurantId"  = 'fonda-mexican-seed'
  AND pi."posCode" IN ('2313', '2580', '2318', '2317', '2383')
  AND r.name = 'Burrito Vegetariano'
ON CONFLICT ("posItemId", "recipeId") DO NOTHING;

-- Nachos → "Nachos Loaded"
INSERT INTO "PosItemRecipe" (id, "posItemId", "recipeId", "recipeFactor")
SELECT gen_random_uuid()::text, pi.id, r.id, 1.0
FROM "PosItem" pi
CROSS JOIN "Recipe" r
WHERE pi."restaurantId" = 'fonda-mexican-seed'
  AND r."restaurantId"  = 'fonda-mexican-seed'
  AND pi."posCode" IN ('1571', '1570')
  AND r.name = 'Nachos Loaded'
ON CONFLICT ("posItemId", "recipeId") DO NOTHING;

-- Tacos → "Tacos de Res"
INSERT INTO "PosItemRecipe" (id, "posItemId", "recipeId", "recipeFactor")
SELECT gen_random_uuid()::text, pi.id, r.id, 1.0
FROM "PosItem" pi
CROSS JOIN "Recipe" r
WHERE pi."restaurantId" = 'fonda-mexican-seed'
  AND r."restaurantId"  = 'fonda-mexican-seed'
  AND pi."posCode" IN ('2325', '2327', '2326')
  AND r.name = 'Tacos de Res'
ON CONFLICT ("posItemId", "recipeId") DO NOTHING;

-- Chips/sides → "Guac & Chips"
INSERT INTO "PosItemRecipe" (id, "posItemId", "recipeId", "recipeFactor")
SELECT gen_random_uuid()::text, pi.id, r.id, 1.0
FROM "PosItem" pi
CROSS JOIN "Recipe" r
WHERE pi."restaurantId" = 'fonda-mexican-seed'
  AND r."restaurantId"  = 'fonda-mexican-seed'
  AND pi."posCode" IN ('46')
  AND r.name = 'Guac & Chips'
ON CONFLICT ("posItemId", "recipeId") DO NOTHING;


-- Verify counts
SELECT 'PosItem total' AS label, COUNT(*) FROM "PosItem" WHERE "restaurantId" = 'fonda-mexican-seed'
UNION ALL
SELECT 'PosItemRecipe total', COUNT(*) FROM "PosItemRecipe" pir
  JOIN "PosItem" pi ON pi.id = pir."posItemId"
  WHERE pi."restaurantId" = 'fonda-mexican-seed';
