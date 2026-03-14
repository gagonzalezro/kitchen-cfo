// scripts/fix-outlier-mappings.ts
// Replace seed recipe mappings with real MarketMan recipes for outlier POS items.
// Also fixes duplicate Nachos mapping on 1570.
// Run: npx tsx scripts/fix-outlier-mappings.ts

import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const RESTAURANT_ID = "fonda-mexican-seed";

// POS code → { remove seed recipe name, replace with real recipe name }
const FIXES: Array<{
  posCode: string;
  removeRecipeName: string;
  addRecipeName: string;
}> = [
  {
    posCode: "2326",
    removeRecipeName: "Tacos de Res",
    addRecipeName: "Chicken Taco Apr'25",
  },
  {
    posCode: "2327",
    removeRecipeName: "Tacos de Res",
    addRecipeName: "Prawn Taco Apr'25",
  },
  {
    posCode: "2383",
    removeRecipeName: "Burrito Vegetariano",
    addRecipeName: "Beef Burrito Apr'25",
  },
  {
    posCode: "2317",
    removeRecipeName: "Burrito Vegetariano",
    addRecipeName: "Fish Burrito Apr'25",
  },
  {
    posCode: "2706",
    removeRecipeName: "Quesadilla de Pollo",
    addRecipeName: "Pork Quesa Oct'25",
  },
];

async function main() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  FIX OUTLIER RECIPE MAPPINGS");
  console.log("═══════════════════════════════════════════════════════\n");

  for (const fix of FIXES) {
    const posItem = await prisma.posItem.findFirst({
      where: { restaurantId: RESTAURANT_ID, posCode: fix.posCode },
    });
    if (!posItem) {
      console.log(`  ${fix.posCode}: POS item not found`);
      continue;
    }

    // Find the seed recipe to remove
    const seedRecipe = await prisma.recipe.findFirst({
      where: { restaurantId: RESTAURANT_ID, name: fix.removeRecipeName },
    });

    // Find the real recipe to add
    const realRecipe = await prisma.recipe.findFirst({
      where: { restaurantId: RESTAURANT_ID, name: fix.addRecipeName },
    });

    if (!realRecipe) {
      console.log(
        `  ${fix.posCode}: real recipe "${fix.addRecipeName}" not found`
      );
      continue;
    }

    // Remove seed mapping if exists
    if (seedRecipe) {
      const deleted = await prisma.posItemRecipe.deleteMany({
        where: { posItemId: posItem.id, recipeId: seedRecipe.id },
      });
      if (deleted.count > 0) {
        console.log(`  ${fix.posCode}: removed "${fix.removeRecipeName}"`);
      }
    }

    // Add real mapping (upsert to avoid duplicates)
    const existing = await prisma.posItemRecipe.findFirst({
      where: { posItemId: posItem.id, recipeId: realRecipe.id },
    });
    if (!existing) {
      await prisma.posItemRecipe.create({
        data: {
          posItemId: posItem.id,
          recipeId: realRecipe.id,
          recipeFactor: 1.0,
        },
      });
      console.log(`  ${fix.posCode}: added "${fix.addRecipeName}"`);
    } else {
      console.log(`  ${fix.posCode}: "${fix.addRecipeName}" already mapped`);
    }
  }

  // Fix 1570 Nachos duplicate
  console.log("\n─── Fix 1570 Nachos duplicate ───");
  const nachosPosItem = await prisma.posItem.findFirst({
    where: { restaurantId: RESTAURANT_ID, posCode: "1570" },
    include: {
      recipes: {
        include: { recipe: { select: { id: true, name: true } } },
      },
    },
  });
  if (nachosPosItem) {
    const nachoRecipes = nachosPosItem.recipes.filter(
      (r) => r.recipe.name === "Nachos"
    );
    if (nachoRecipes.length > 1) {
      // Keep first, delete rest
      for (let i = 1; i < nachoRecipes.length; i++) {
        await prisma.posItemRecipe.delete({
          where: { id: nachoRecipes[i].id },
        });
        console.log(`  Removed duplicate Nachos mapping (pirId: ${nachoRecipes[i].id.slice(0, 12)})`);
      }
    }
    // Verify
    const remaining = await prisma.posItemRecipe.findMany({
      where: { posItemId: nachosPosItem.id },
      include: { recipe: { select: { name: true } } },
    });
    console.log(
      `  1570 now has: ${remaining.map((r) => r.recipe.name).join(" + ")}`
    );
  }

  // Now rebuild SalesLineRecipe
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
    const existing = recipesByPosItem.get(pir.posItemId) ?? [];
    existing.push({
      recipeId: pir.recipeId,
      recipeFactor: Number(pir.recipeFactor),
    });
    recipesByPosItem.set(pir.posItemId, existing);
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

  console.log("\n═══════════════════════════════════════════════════════");
  console.log("  OUTLIER FIX COMPLETE");
  console.log("═══════════════════════════════════════════════════════");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
