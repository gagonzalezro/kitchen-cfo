// scripts/revert-empty-recipes.ts
// Reverts the 5 outlier swaps where real MarketMan recipes had 0 ingredients.
// Puts seed recipes back (they have actual RecipeIngredient compositions).
// Also fixes 2446 Nachos duplicate mapping.
// Run: npx tsx scripts/revert-empty-recipes.ts

import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const RESTAURANT_ID = "fonda-mexican-seed";

// Reverse of fix-outlier-mappings: remove empty real recipe, restore seed recipe
const REVERTS: Array<{
  posCode: string;
  removeRecipeName: string; // empty real recipe to remove
  restoreRecipeName: string; // seed recipe to restore
}> = [
  {
    posCode: "2326",
    removeRecipeName: "Chicken Taco Apr'25",
    restoreRecipeName: "Tacos de Res",
  },
  {
    posCode: "2327",
    removeRecipeName: "Prawn Taco Apr'25",
    restoreRecipeName: "Tacos de Res",
  },
  {
    posCode: "2383",
    removeRecipeName: "Beef Burrito Apr'25",
    restoreRecipeName: "Burrito Vegetariano",
  },
  {
    posCode: "2317",
    removeRecipeName: "Fish Burrito Apr'25",
    restoreRecipeName: "Burrito Vegetariano",
  },
  {
    posCode: "2706",
    removeRecipeName: "Pork Quesa Oct'25",
    restoreRecipeName: "Quesadilla de Pollo",
  },
];

async function main() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  REVERT EMPTY RECIPE MAPPINGS");
  console.log("═══════════════════════════════════════════════════════\n");

  for (const rev of REVERTS) {
    const posItem = await prisma.posItem.findFirst({
      where: { restaurantId: RESTAURANT_ID, posCode: rev.posCode },
    });
    if (!posItem) {
      console.log(`  ${rev.posCode}: POS item not found`);
      continue;
    }

    const emptyRecipe = await prisma.recipe.findFirst({
      where: { restaurantId: RESTAURANT_ID, name: rev.removeRecipeName },
    });
    const seedRecipe = await prisma.recipe.findFirst({
      where: { restaurantId: RESTAURANT_ID, name: rev.restoreRecipeName },
    });

    if (!seedRecipe) {
      console.log(
        `  ${rev.posCode}: seed recipe "${rev.restoreRecipeName}" not found`
      );
      continue;
    }

    // Remove empty real recipe mapping
    if (emptyRecipe) {
      const deleted = await prisma.posItemRecipe.deleteMany({
        where: { posItemId: posItem.id, recipeId: emptyRecipe.id },
      });
      if (deleted.count > 0) {
        console.log(
          `  ${rev.posCode}: removed empty "${rev.removeRecipeName}"`
        );
      }
    }

    // Restore seed recipe mapping
    const existing = await prisma.posItemRecipe.findFirst({
      where: { posItemId: posItem.id, recipeId: seedRecipe.id },
    });
    if (!existing) {
      await prisma.posItemRecipe.create({
        data: {
          posItemId: posItem.id,
          recipeId: seedRecipe.id,
          recipeFactor: 1.0,
        },
      });
      console.log(`  ${rev.posCode}: restored "${rev.restoreRecipeName}"`);
    } else {
      console.log(
        `  ${rev.posCode}: "${rev.restoreRecipeName}" already mapped`
      );
    }
  }

  // Fix 2446 Nachos duplicate
  console.log("\n─── Fix 2446 Nachos duplicate ───");
  const nachos2446 = await prisma.posItem.findFirst({
    where: { restaurantId: RESTAURANT_ID, posCode: "2446" },
    include: {
      recipes: {
        include: { recipe: { select: { id: true, name: true } } },
      },
    },
  });
  if (nachos2446) {
    const nachoRecipes = nachos2446.recipes.filter(
      (r) => r.recipe.name === "Nachos"
    );
    if (nachoRecipes.length > 1) {
      for (let i = 1; i < nachoRecipes.length; i++) {
        await prisma.posItemRecipe.delete({
          where: { id: nachoRecipes[i].id },
        });
        console.log(`  Removed duplicate Nachos mapping from 2446`);
      }
    } else {
      console.log(`  2446: no duplicates (${nachoRecipes.length} Nachos mapping)`);
    }
  }

  // Also check other Nachos codes (704, 1722) for duplicates
  for (const code of ["704", "1722"]) {
    const posItem = await prisma.posItem.findFirst({
      where: { restaurantId: RESTAURANT_ID, posCode: code },
      include: {
        recipes: {
          include: { recipe: { select: { id: true, name: true } } },
        },
      },
    });
    if (!posItem) continue;
    const nachoRecipes = posItem.recipes.filter(
      (r) => r.recipe.name === "Nachos"
    );
    if (nachoRecipes.length > 1) {
      for (let i = 1; i < nachoRecipes.length; i++) {
        await prisma.posItemRecipe.delete({
          where: { id: nachoRecipes[i].id },
        });
        console.log(`  Removed duplicate Nachos mapping from ${code}`);
      }
    }
  }

  // Rebuild SalesLineRecipe using shared logic from rebuild-sales-recipes.ts
  console.log("\n─── Rebuilding SalesLineRecipe ───");
  const existingCount = await prisma.salesLineRecipe.count({
    where: { salesLine: { salesBatch: { restaurantId: RESTAURANT_ID } } },
  });
  await prisma.salesLineRecipe.deleteMany({
    where: { salesLine: { salesBatch: { restaurantId: RESTAURANT_ID } } },
  });
  console.log(`  Deleted ${existingCount} old entries`);

  const posItemRecipes = await prisma.posItemRecipe.findMany({
    where: { posItem: { restaurantId: RESTAURANT_ID } },
    select: { posItemId: true, recipeId: true, recipeFactor: true },
  });

  const recipesByPosItem = new Map<
    string,
    Array<{ recipeId: string; recipeFactor: number }>
  >();
  for (const pir of posItemRecipes) {
    const arr = recipesByPosItem.get(pir.posItemId) ?? [];
    arr.push({
      recipeId: pir.recipeId,
      recipeFactor: Number(pir.recipeFactor),
    });
    recipesByPosItem.set(pir.posItemId, arr);
  }

  const salesLines = await prisma.salesLine.findMany({
    where: { salesBatch: { restaurantId: RESTAURANT_ID } },
    select: { id: true, posItemId: true, quantity: true },
  });

  const newRows: Array<{
    salesLineId: string;
    recipeId: string;
    recipeUnits: number;
  }> = [];

  for (const line of salesLines) {
    const recipes = recipesByPosItem.get(line.posItemId);
    if (!recipes) continue;
    for (const pir of recipes) {
      newRows.push({
        salesLineId: line.id,
        recipeId: pir.recipeId,
        recipeUnits: line.quantity * pir.recipeFactor,
      });
    }
  }

  const CHUNK_SIZE = 500;
  for (let i = 0; i < newRows.length; i += CHUNK_SIZE) {
    await prisma.salesLineRecipe.createMany({
      data: newRows.slice(i, i + CHUNK_SIZE),
    });
  }
  console.log(`  Created ${newRows.length} new entries`);

  // Verify final state for affected items
  console.log("\n─── Final State ───");
  const checkCodes = ["2326", "2327", "2383", "2317", "2706", "2446", "704", "1722"];
  for (const code of checkCodes) {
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
    console.log(
      `  ${code.padEnd(6)} ${posItem.name.padEnd(35)} → ${recipes || "(none)"}`
    );
  }

  console.log("\n═══════════════════════════════════════════════════════");
  console.log("  REVERT COMPLETE");
  console.log("═══════════════════════════════════════════════════════");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
