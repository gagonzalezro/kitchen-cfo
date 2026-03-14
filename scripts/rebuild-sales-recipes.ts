// scripts/rebuild-sales-recipes.ts
// Rebuilds SalesLineRecipe entries using current PosItemRecipe mappings.
// This is needed because the original upload created SalesLineRecipe entries
// based on seed PosItemRecipes that have since been replaced by real MarketMan ones.
// Run: npx tsx scripts/rebuild-sales-recipes.ts

import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const RESTAURANT_ID = "fonda-mexican-seed";

async function main() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  REBUILD SalesLineRecipe DECOMPOSITION");
  console.log("═══════════════════════════════════════════════════════\n");

  // 1. Count existing SalesLineRecipe entries
  const existingCount = await prisma.salesLineRecipe.count({
    where: { salesLine: { salesBatch: { restaurantId: RESTAURANT_ID } } },
  });
  console.log(`  Existing SalesLineRecipe entries: ${existingCount}`);

  // 2. Delete all existing SalesLineRecipe entries for this restaurant
  const deleted = await prisma.salesLineRecipe.deleteMany({
    where: { salesLine: { salesBatch: { restaurantId: RESTAURANT_ID } } },
  });
  console.log(`  Deleted: ${deleted.count}`);

  // 3. Load current PosItemRecipe mappings
  const posItemRecipes = await prisma.posItemRecipe.findMany({
    where: { posItem: { restaurantId: RESTAURANT_ID } },
    select: { posItemId: true, recipeId: true, recipeFactor: true },
  });

  // Build lookup: posItemId → array of {recipeId, recipeFactor}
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
  console.log(`  POS items with recipes: ${recipesByPosItem.size}`);

  // 4. Load all SalesLines for this restaurant
  const salesLines = await prisma.salesLine.findMany({
    where: { salesBatch: { restaurantId: RESTAURANT_ID } },
    select: { id: true, posItemId: true, quantity: true },
  });
  console.log(`  Total SalesLines: ${salesLines.length}`);

  // 5. Build new SalesLineRecipe entries
  const newRecipeRows: Array<{
    salesLineId: string;
    recipeId: string;
    recipeUnits: number;
  }> = [];

  let mappedLines = 0;
  for (const line of salesLines) {
    const recipes = recipesByPosItem.get(line.posItemId);
    if (!recipes || recipes.length === 0) continue;

    mappedLines++;
    for (const pir of recipes) {
      newRecipeRows.push({
        salesLineId: line.id,
        recipeId: pir.recipeId,
        recipeUnits: line.quantity * pir.recipeFactor,
      });
    }
  }

  console.log(
    `  SalesLines with recipe mapping: ${mappedLines}/${salesLines.length} (${((mappedLines / salesLines.length) * 100).toFixed(1)}%)`
  );
  console.log(`  New SalesLineRecipe entries to create: ${newRecipeRows.length}`);

  // 6. Bulk insert in chunks (Neon has query size limits)
  const CHUNK_SIZE = 500;
  let created = 0;
  for (let i = 0; i < newRecipeRows.length; i += CHUNK_SIZE) {
    const chunk = newRecipeRows.slice(i, i + CHUNK_SIZE);
    await prisma.salesLineRecipe.createMany({ data: chunk });
    created += chunk.length;
    if (i + CHUNK_SIZE < newRecipeRows.length) {
      process.stdout.write(`  Created ${created}/${newRecipeRows.length}...\r`);
    }
  }

  console.log(`  Created: ${created} SalesLineRecipe entries`);

  console.log("\n═══════════════════════════════════════════════════════");
  console.log("  REBUILD COMPLETE");
  console.log("═══════════════════════════════════════════════════════");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
