-- Kitchen CFO — Comprehensive FL/FLT Recipe Sub-Recipe Fix
-- Apply via Neon Console SQL Editor (or psql with DIRECT_URL)
-- SUPERSEDES: fix-fl-beef-recipes.sql (do NOT apply that file to Neon — use this one)
--
-- Problem: All FL/FLT Fonda Lunch variants referenced their base prep recipes and
-- sides as EACH ingredients (e.g. "Chicken Burrito Apr'25 EACH", "Side Chipotle Chips EACH").
-- The engine's expandRecipeIngredients() only traces through RecipeSubRecipe links,
-- NOT through EACH-unit RecipeIngredient rows — so all proteins, chips, and tortilla
-- crisps were completely invisible to the engine.
--
-- Signals this fixes (Week 2: Mar 2-8):
--   Braised Beef - HOT      +117%  → traced via Beef Burrito Apr'25 sub-recipe (0.10 kg/serving)
--   Lamb - HOT              +146%  → traced via Lamb Burrito/Quesadilla sub-recipes
--   Chicken - Hot           hidden → traced via Chicken Burrito/Quesa sub-recipes
--   Pork Shoulder - HOT     hidden → traced via Pork Burrito/Quesa sub-recipes
--   Fable Mushrooms         hidden → traced via Shiitake Burrito/Quesa sub-recipes
--   Sweet Potato            hidden → traced via Sweet Pot Burrito/Quesa sub-recipes
--   Potato Chips            +136%  → traced via Side Chipotle Chips sub-recipe (0.210 kg/serving)
--   Totopos - White         +1242% → traced via FL Tortilla Crisps sub-recipe (0.040 kg/serving)
--
-- Approach: Convert all EACH-unit RecipeIngredient rows in FL/FLT recipes where the
-- ingredient name matches a Recipe name → replace with RecipeSubRecipe link (qty=1).
-- Affects 48 ingredient rows → 48 sub-recipe links across 26 FL/FLT menu recipes.

BEGIN;

-- Step 1: Insert RecipeSubRecipe links FIRST (before deleting ingredient refs)
-- For every FL/FLT recipe that references an EACH ingredient whose name matches a Recipe,
-- create a sub-recipe link with quantity=1.
INSERT INTO "RecipeSubRecipe" (id, "recipeId", "subRecipeId", quantity)
SELECT
  gen_random_uuid()::text,
  fl_r.id,
  base_r.id,
  1.0
FROM "RecipeIngredient" ri
JOIN "Recipe" fl_r ON fl_r.id = ri."recipeId"
JOIN "Ingredient" i ON i.id = ri."ingredientId"
JOIN "Recipe" base_r
  ON base_r.name = i.name
  AND base_r."restaurantId" = fl_r."restaurantId"
WHERE fl_r."restaurantId" = 'fonda-mexican-seed'
  AND (fl_r.name LIKE 'FL %' OR fl_r.name LIKE 'FLT %')
  AND i."baseUnit" = 'EACH'
ON CONFLICT ("recipeId", "subRecipeId") DO NOTHING;

-- Step 2: Delete the now-redundant EACH ingredient refs
DELETE FROM "RecipeIngredient"
WHERE id IN (
  SELECT ri.id
  FROM "RecipeIngredient" ri
  JOIN "Recipe" fl_r ON fl_r.id = ri."recipeId"
  JOIN "Ingredient" i ON i.id = ri."ingredientId"
  JOIN "Recipe" base_r
    ON base_r.name = i.name
    AND base_r."restaurantId" = fl_r."restaurantId"
  WHERE fl_r."restaurantId" = 'fonda-mexican-seed'
    AND (fl_r.name LIKE 'FL %' OR fl_r.name LIKE 'FLT %')
    AND i."baseUnit" = 'EACH'
);

COMMIT;

-- Verify: Check sub-recipe links for a sample of FL/FLT recipes
SELECT
  fl_r.name AS fl_recipe,
  base_r.name AS sub_recipe,
  rsr.quantity
FROM "RecipeSubRecipe" rsr
JOIN "Recipe" fl_r ON fl_r.id = rsr."recipeId"
JOIN "Recipe" base_r ON base_r.id = rsr."subRecipeId"
WHERE fl_r."restaurantId" = 'fonda-mexican-seed'
  AND (fl_r.name LIKE 'FL %' OR fl_r.name LIKE 'FLT %')
ORDER BY fl_r.name, base_r.name;

-- Verify: Remaining EACH ingredients in FL/FLT recipes (should be zero)
SELECT fl_r.name, i.name AS remaining_each_ingredient
FROM "RecipeIngredient" ri
JOIN "Recipe" fl_r ON fl_r.id = ri."recipeId"
JOIN "Ingredient" i ON i.id = ri."ingredientId"
WHERE fl_r."restaurantId" = 'fonda-mexican-seed'
  AND (fl_r.name LIKE 'FL %' OR fl_r.name LIKE 'FLT %')
  AND i."baseUnit" = 'EACH';
