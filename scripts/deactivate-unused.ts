// scripts/deactivate-unused.ts
// Bulk deactivate ingredients that have NO recipes AND NO purchases.
// Keeps: all ingredients with RecipeIngredient rows OR PurchaseLine rows.
// Run: npx tsx scripts/deactivate-unused.ts

import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const RESTAURANT_ID = "fonda-mexican-seed";

async function main() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  BULK DEACTIVATE — Unused Ingredients");
  console.log("═══════════════════════════════════════════════════════\n");

  // Find IDs to keep: ingredients with recipes OR purchases
  const [withRecipes, withPurchases] = await Promise.all([
    prisma.recipeIngredient.findMany({
      where: { recipe: { restaurantId: RESTAURANT_ID } },
      select: { ingredientId: true },
      distinct: ["ingredientId"],
    }),
    prisma.purchaseLine.findMany({
      where: { ingredient: { restaurantId: RESTAURANT_ID } },
      select: { ingredientId: true },
      distinct: ["ingredientId"],
    }),
  ]);

  const keepIds = new Set<string>();
  for (const r of withRecipes) keepIds.add(r.ingredientId);
  for (const p of withPurchases) keepIds.add(p.ingredientId);

  console.log(`  Ingredients with recipes:   ${withRecipes.length}`);
  console.log(`  Ingredients with purchases: ${withPurchases.length}`);
  console.log(`  Unique IDs to keep active:  ${keepIds.size}`);

  // Count currently active that will be deactivated
  const activeToDeactivate = await prisma.ingredient.count({
    where: {
      restaurantId: RESTAURANT_ID,
      isActive: true,
      id: { notIn: [...keepIds] },
    },
  });

  console.log(`  Currently active to deactivate: ${activeToDeactivate}\n`);

  if (activeToDeactivate === 0) {
    console.log("  Nothing to deactivate. Done.");
    return;
  }

  // Deactivate
  const result = await prisma.ingredient.updateMany({
    where: {
      restaurantId: RESTAURANT_ID,
      isActive: true,
      id: { notIn: [...keepIds] },
    },
    data: { isActive: false },
  });

  console.log(`  Deactivated: ${result.count} ingredients`);

  // Verify new state
  const [newActive, newWithPurchases] = await Promise.all([
    prisma.ingredient.count({
      where: { restaurantId: RESTAURANT_ID, isActive: true },
    }),
    prisma.ingredient.count({
      where: {
        restaurantId: RESTAURANT_ID,
        isActive: true,
        purchaseLines: { some: {} },
      },
    }),
  ]);

  const newCoverage =
    newActive > 0 ? ((newWithPurchases / newActive) * 100).toFixed(1) : "0";

  console.log(`\n  New active count:      ${newActive}`);
  console.log(`  With purchases:        ${newWithPurchases}`);
  console.log(`  New purchase coverage: ${newCoverage}%`);
  console.log(
    `  Expected DCI impact:   ${Number(newCoverage) >= 70 ? "MEDIUM+" : Number(newCoverage) >= 50 ? "borderline MEDIUM" : "still LOW"}`
  );

  console.log("\n═══════════════════════════════════════════════════════");
  console.log("  DEACTIVATION COMPLETE");
  console.log("═══════════════════════════════════════════════════════");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
