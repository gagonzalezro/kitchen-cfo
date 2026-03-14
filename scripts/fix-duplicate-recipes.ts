// scripts/fix-duplicate-recipes.ts
// Remove seed PosItemRecipe mappings from real POS codes that also have MarketMan recipes.
// This fixes the double-counting issue where e.g. Fish Taco 2325 was mapped to both
// "Tacos de Res" (seed) and "Fish Taco Apr'25" (real), doubling its theoretical cost.
// Run: npx tsx scripts/fix-duplicate-recipes.ts

import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const RESTAURANT_ID = "fonda-mexican-seed";

// Seed recipe names from prisma/seed.ts
const SEED_RECIPE_NAMES = [
  "Quesadilla de Pollo",
  "Bowl Arroz Chipotle",
  "Burrito Vegetariano",
  "Nachos Loaded",
  "Tacos de Res",
  "Guac & Chips",
  "Pollo Pibil",
  "Churros con Chocolate",
];

// Real POS codes from seed-pos-codes.sql that may have dual mappings
const REAL_POS_CODES = [
  "2579", "2707", "2706", // Quesadillas
  "2334", "2278", "2274", // Bowls
  "2313", "2580", "2318", "2317", "2383", // Burritos
  "1571", "1570", // Nachos
  "2325", "2327", "2326", // Tacos
  "46", // Chips
];

async function main() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  FIX DUPLICATE RECIPE MAPPINGS");
  console.log("═══════════════════════════════════════════════════════\n");

  // Get seed recipe IDs
  const seedRecipes = await prisma.recipe.findMany({
    where: {
      restaurantId: RESTAURANT_ID,
      name: { in: SEED_RECIPE_NAMES },
    },
    select: { id: true, name: true },
  });
  const seedRecipeIds = new Set(seedRecipes.map((r) => r.id));
  console.log(
    `  Found ${seedRecipes.length} seed recipes: ${seedRecipes.map((r) => r.name).join(", ")}`
  );

  // For each real POS code, check if it has both seed and real recipe mappings
  let totalRemoved = 0;

  for (const code of REAL_POS_CODES) {
    const posItem = await prisma.posItem.findFirst({
      where: { restaurantId: RESTAURANT_ID, posCode: code },
      include: {
        recipes: {
          include: { recipe: { select: { id: true, name: true } } },
        },
      },
    });
    if (!posItem) continue;

    const seedMappings = posItem.recipes.filter((pir) =>
      seedRecipeIds.has(pir.recipeId)
    );
    const realMappings = posItem.recipes.filter(
      (pir) => !seedRecipeIds.has(pir.recipeId)
    );

    if (seedMappings.length > 0 && realMappings.length > 0) {
      // Has both seed and real — remove seed mappings
      console.log(
        `  ${code} ${posItem.name}: removing ${seedMappings.length} seed mapping(s), keeping ${realMappings.length} real`
      );
      for (const sm of seedMappings) {
        console.log(`    ✕ ${sm.recipe.name} (seed)`);
        await prisma.posItemRecipe.delete({ where: { id: sm.id } });
        totalRemoved++;
      }
      for (const rm of realMappings) {
        console.log(`    ✓ ${rm.recipe.name} (keep)`);
      }
    } else if (seedMappings.length > 0 && realMappings.length === 0) {
      // Only has seed mapping — keep it (no real alternative)
      console.log(
        `  ${code} ${posItem.name}: only seed recipe "${seedMappings[0].recipe.name}" — keeping (no real alternative)`
      );
    } else if (realMappings.length > 0) {
      // Only has real — no action needed
      console.log(
        `  ${code} ${posItem.name}: already correct (${realMappings.length} real mapping(s))`
      );
    }
  }

  console.log(`\n  Total seed mappings removed: ${totalRemoved}`);

  // Also check for 1570 Nachos which had 3 recipes (Nachos Loaded + Nachos + Nachos)
  console.log("\n─── Checking for duplicate real mappings ───");
  for (const code of REAL_POS_CODES) {
    const posItem = await prisma.posItem.findFirst({
      where: { restaurantId: RESTAURANT_ID, posCode: code },
      include: {
        recipes: {
          include: { recipe: { select: { id: true, name: true } } },
        },
      },
    });
    if (!posItem) continue;

    // Check for duplicate recipe names (same recipe mapped twice)
    const recipeNames = posItem.recipes.map((r) => r.recipe.name);
    const uniqueNames = new Set(recipeNames);
    if (recipeNames.length > uniqueNames.size) {
      console.log(
        `  ${code} ${posItem.name}: has duplicate recipe names — ${recipeNames.join(", ")}`
      );
      // Keep only first of each duplicate
      const seen = new Set<string>();
      for (const pir of posItem.recipes) {
        if (seen.has(pir.recipeId)) {
          console.log(`    ✕ removing duplicate: ${pir.recipe.name}`);
          await prisma.posItemRecipe.delete({ where: { id: pir.id } });
          totalRemoved++;
        }
        seen.add(pir.recipeId);
      }
    }
  }

  console.log(`\n  Final total removed: ${totalRemoved}`);

  // Verify final state
  console.log("\n─── Final State ───");
  for (const code of REAL_POS_CODES) {
    const posItem = await prisma.posItem.findFirst({
      where: { restaurantId: RESTAURANT_ID, posCode: code },
      include: {
        recipes: {
          include: { recipe: { select: { name: true } } },
        },
      },
    });
    if (!posItem) continue;
    const recipes = posItem.recipes.map((r) => r.recipe.name).join(" + ");
    console.log(`  ${code.padEnd(6)} ${posItem.name.padEnd(35)} → ${recipes || "(none)"}`);
  }

  console.log("\n═══════════════════════════════════════════════════════");
  console.log("  DUPLICATE FIX COMPLETE");
  console.log("═══════════════════════════════════════════════════════");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
