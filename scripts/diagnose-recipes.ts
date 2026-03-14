// scripts/diagnose-recipes.ts
// Diagnose recipe coverage gap and per-item cost mismatches
// Run: npx tsx scripts/diagnose-recipes.ts

import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const RESTAURANT_ID = "fonda-mexican-seed";

async function main() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  RECIPE DIAGNOSIS");
  console.log("═══════════════════════════════════════════════════════\n");

  // Compare primary vs variant POS codes
  const codes = [
    "2325", "2371", // Fish Taco primary vs variant
    "1571", "1522", // Loaded Nachos primary vs variant
    "2313", "2349", // Chicken Burrito primary vs variant
    "46", "1323",   // Tortilla Crisps primary vs variant
    "1570", "1722", // Nachos primary vs variant
  ];

  console.log("─── POS CODE → RECIPE MAPPING ───\n");

  for (const code of codes) {
    const pi = await prisma.posItem.findFirst({
      where: { restaurantId: RESTAURANT_ID, posCode: code },
      include: {
        recipes: {
          include: {
            recipe: {
              select: { id: true, name: true, yieldServings: true },
            },
          },
        },
        _count: { select: { salesLines: true } },
      },
    });
    if (!pi) {
      console.log(`${code}: NOT FOUND`);
      continue;
    }
    console.log(
      `${code.padEnd(8)} ${pi.name.padEnd(35)} sales: ${pi._count.salesLines}`
    );
    for (const pir of pi.recipes) {
      console.log(
        `         → ${pir.recipe.name} (factor: ${pir.recipeFactor}, yield: ${pir.recipe.yieldServings})`
      );
    }
    console.log();
  }

  // Recipe coverage breakdown
  console.log("─── RECIPE COVERAGE BREAKDOWN ───\n");

  const salesLines = await prisma.salesLine.findMany({
    where: {
      salesBatch: { restaurantId: RESTAURANT_ID },
      date: {
        gte: new Date("2026-03-02"),
        lte: new Date("2026-03-08"),
      },
    },
    include: {
      posItem: {
        include: {
          recipes: { select: { recipeId: true } },
        },
      },
      recipes: true,
    },
  });

  let mappedRevenue = 0;
  let unmappedRevenue = 0;
  let mappedLines = 0;
  let unmappedLines = 0;
  const unmappedItems = new Map<
    string,
    { name: string; revenue: number; count: number }
  >();

  for (const sl of salesLines) {
    const revenue = Number(sl.revenue);
    const hasRecipe = sl.recipes.length > 0;

    if (hasRecipe) {
      mappedRevenue += revenue;
      mappedLines++;
    } else {
      unmappedRevenue += revenue;
      unmappedLines++;
      const key = sl.posItemId;
      const existing = unmappedItems.get(key) ?? {
        name: sl.posItem.name ?? sl.posItem.posCode,
        revenue: 0,
        count: 0,
      };
      existing.revenue += revenue;
      existing.count++;
      unmappedItems.set(key, existing);
    }
  }

  const totalRevenue = mappedRevenue + unmappedRevenue;
  console.log(
    `  Mapped:   ${mappedLines} lines, $${mappedRevenue.toFixed(2)} (${((mappedRevenue / totalRevenue) * 100).toFixed(1)}%)`
  );
  console.log(
    `  Unmapped: ${unmappedLines} lines, $${unmappedRevenue.toFixed(2)} (${((unmappedRevenue / totalRevenue) * 100).toFixed(1)}%)`
  );
  console.log(`  Total:    ${salesLines.length} lines, $${totalRevenue.toFixed(2)}`);

  // Top unmapped items by revenue
  const sortedUnmapped = [...unmappedItems.entries()]
    .sort((a, b) => b[1].revenue - a[1].revenue)
    .slice(0, 20);

  console.log("\n  Top unmapped items by revenue:");
  for (const [, info] of sortedUnmapped) {
    console.log(
      `    ${info.name.padEnd(40)} $${info.revenue.toFixed(2).padStart(10)} (${info.count} lines)`
    );
  }

  // Total recipes count
  const recipeCount = await prisma.recipe.count({
    where: { restaurantId: RESTAURANT_ID },
  });
  const posItemCount = await prisma.posItem.count({
    where: { restaurantId: RESTAURANT_ID },
  });
  const mappedPosItems = await prisma.posItem.count({
    where: {
      restaurantId: RESTAURANT_ID,
      recipes: { some: {} },
    },
  });

  console.log(`\n  Total recipes:     ${recipeCount}`);
  console.log(`  Total POS items:   ${posItemCount}`);
  console.log(`  Mapped POS items:  ${mappedPosItems}`);
  console.log(`  Unmapped POS items: ${posItemCount - mappedPosItems}`);

  console.log("\n═══════════════════════════════════════════════════════");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
