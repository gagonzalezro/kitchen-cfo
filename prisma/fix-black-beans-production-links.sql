-- Kitchen CFO — Black Beans Production Recipe Sub-Recipe Fix
-- Apply via psql (local) and Neon Console SQL Editor
--
-- Problem: Menu recipes reference "Black Beans - HOT" and "Adobo Black Beans - Hot (March '23)"
-- as direct KG ingredients. The engine traces those purchases as unattributed ($264/$211 signal).
-- The production recipes for both exist but are orphaned — not linked as sub-recipes.
--
-- Production recipe math:
--   "Black Beans - HOT" (id: cmmk3886n00u1yy8hw3xex971)
--     → yieldServings=1.2, uses 1.5 kg raw "Black Beans" per batch
--     → A menu recipe using 0.08 kg cooked → sub-recipe qty=0.08 → (0.08/1.2)*1.5 = 0.10 kg raw
--   "Adobo Black Beans - Hot (March '23)" (id: cmmk387ju00tfyy8hu5vpedwa)
--     → yieldServings=1.2, uses 1.5 kg raw "Black Beans" per batch
--
-- Affected menu recipes (Black Beans - HOT):
--   Beef Burrito Apr'25 (0.080), Chicken Burrito Apr'25 (0.040), Fish Burrito Apr'25 (0.080),
--   Burrito Bowl Apr'25 (0.080), Fonda Black Bean Taquito (0.035), Mini Prawn Burrito (0.045),
--   Mini Zucchini Burrito (0.045), Pork Burrito Apr'25 (0.080), Shiitake Burrito Apr'25 (0.080),
--   Sweet Pot Burrito Oct'25 (0.080)
--
-- Affected menu recipes (Adobo Black Beans):
--   Add Beans - TA Nachos (0.100), BB - Beans (0.070), Mini Chk Burrito (0.045),
--   New Mex Bim Bap Jan'25 (0.080)

BEGIN;

-- Step 1: Insert RecipeSubRecipe links for "Black Beans - HOT" ingredient refs
-- quantity = original quantityEP (kg cooked); engine divides by yieldServings=1.2 to get raw trace
INSERT INTO "RecipeSubRecipe" (id, "recipeId", "subRecipeId", quantity)
SELECT
  gen_random_uuid()::text,
  ri."recipeId",
  'cmmk3886n00u1yy8hw3xex971',
  ri."quantityEP"
FROM "RecipeIngredient" ri
JOIN "Ingredient" i ON i.id = ri."ingredientId"
JOIN "Recipe" parent_r ON parent_r.id = ri."recipeId"
WHERE i.name = 'Black Beans - HOT'
  AND i."restaurantId" = 'fonda-mexican-seed'
  AND parent_r.id != 'cmmk3886n00u1yy8hw3xex971'  -- exclude self-reference
ON CONFLICT ("recipeId", "subRecipeId") DO NOTHING;

-- Step 2: Insert RecipeSubRecipe links for "Adobo Black Beans - Hot (March '23)" ingredient refs
INSERT INTO "RecipeSubRecipe" (id, "recipeId", "subRecipeId", quantity)
SELECT
  gen_random_uuid()::text,
  ri."recipeId",
  'cmmk387ju00tfyy8hu5vpedwa',
  ri."quantityEP"
FROM "RecipeIngredient" ri
JOIN "Ingredient" i ON i.id = ri."ingredientId"
JOIN "Recipe" parent_r ON parent_r.id = ri."recipeId"
WHERE i.name = 'Adobo Black Beans - Hot (March ''23)'
  AND i."restaurantId" = 'fonda-mexican-seed'
  AND parent_r.id != 'cmmk387ju00tfyy8hu5vpedwa'  -- exclude self-reference
ON CONFLICT ("recipeId", "subRecipeId") DO NOTHING;

-- Step 3: Delete redundant "Black Beans - HOT" KG ingredient refs (now covered by sub-recipe links)
DELETE FROM "RecipeIngredient"
WHERE id IN (
  SELECT ri.id
  FROM "RecipeIngredient" ri
  JOIN "Ingredient" i ON i.id = ri."ingredientId"
  JOIN "Recipe" parent_r ON parent_r.id = ri."recipeId"
  WHERE i.name = 'Black Beans - HOT'
    AND i."restaurantId" = 'fonda-mexican-seed'
    AND parent_r.id != 'cmmk3886n00u1yy8hw3xex971'
);

-- Step 4: Delete redundant "Adobo Black Beans - Hot (March '23)" KG ingredient refs
DELETE FROM "RecipeIngredient"
WHERE id IN (
  SELECT ri.id
  FROM "RecipeIngredient" ri
  JOIN "Ingredient" i ON i.id = ri."ingredientId"
  JOIN "Recipe" parent_r ON parent_r.id = ri."recipeId"
  WHERE i.name = 'Adobo Black Beans - Hot (March ''23)'
    AND i."restaurantId" = 'fonda-mexican-seed'
    AND parent_r.id != 'cmmk387ju00tfyy8hu5vpedwa'
);

COMMIT;

-- Verify: New sub-recipe links created
SELECT
  r.name AS menu_recipe,
  sr.name AS production_recipe,
  rsr.quantity AS qty_cooked_kg
FROM "RecipeSubRecipe" rsr
JOIN "Recipe" r ON r.id = rsr."recipeId"
JOIN "Recipe" sr ON sr.id = rsr."subRecipeId"
WHERE sr.id IN (
  'cmmk3886n00u1yy8hw3xex971',
  'cmmk387ju00tfyy8hu5vpedwa'
)
ORDER BY sr.name, r.name;

-- Verify: Remaining direct ingredient refs for these two (should be zero)
SELECT r.name, i.name AS ingredient, ri."quantityEP"
FROM "RecipeIngredient" ri
JOIN "Recipe" r ON r.id = ri."recipeId"
JOIN "Ingredient" i ON i.id = ri."ingredientId"
WHERE i.name IN ('Black Beans - HOT', 'Adobo Black Beans - Hot (March ''23)')
  AND r."restaurantId" = 'fonda-mexican-seed'
  AND r.id NOT IN ('cmmk3886n00u1yy8hw3xex971', 'cmmk387ju00tfyy8hu5vpedwa');
