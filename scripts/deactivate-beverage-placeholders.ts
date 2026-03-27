/**
 * scripts/deactivate-beverage-placeholders.ts
 * 
 * Deactivates EACH ingredients with $0 price and no purchase lines.
 * These were created as 1:1 beverage placeholders and dilute purchase coverage.
 * 
 * Usage:
 *   npx tsx scripts/deactivate-beverage-placeholders.ts          # dry run
 *   npx tsx scripts/deactivate-beverage-placeholders.ts --apply   # apply
 */

import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();
const DRY_RUN = !process.argv.includes("--apply");

async function main() {
  const restaurant = await prisma.restaurant.findFirst();
  if (!restaurant) { console.log("No restaurant"); return; }

  const targets = await prisma.ingredient.findMany({
    where: {
      restaurantId: restaurant.id,
      isActive: true,
      baseUnit: "EACH",
      currentPriceAP: 0,
      purchaseLines: { none: {} },
    },
    select: { id: true, name: true },
  });

  console.log(`Mode: ${DRY_RUN ? "DRY RUN" : "APPLYING"}`);
  console.log(`Found ${targets.length} EACH ingredients with $0 price and no purchases\n`);

  for (const t of targets.slice(0, 15)) {
    console.log(`  ${t.name}`);
  }
  if (targets.length > 15) console.log(`  ... and ${targets.length - 15} more`);

  if (!DRY_RUN && targets.length > 0) {
    const result = await prisma.ingredient.updateMany({
      where: { id: { in: targets.map(t => t.id) } },
      data: { isActive: false },
    });
    console.log(`\nDeactivated ${result.count} ingredients`);
  }

  // Show what purchase coverage looks like after
  const activeCount = await prisma.ingredient.count({
    where: { restaurantId: restaurant.id, isActive: true },
  }) - (DRY_RUN ? 0 : targets.length);
  
  const withPurchases = await prisma.ingredient.count({
    where: {
      restaurantId: restaurant.id,
      isActive: true,
      purchaseLines: { some: {} },
    },
  });

  const projectedActive = DRY_RUN 
    ? activeCount - targets.length 
    : activeCount;
  
  console.log(`\nProjected active ingredients: ${projectedActive}`);
  console.log(`With purchases: ${withPurchases}`);
  console.log(`Projected purchase coverage: ${((withPurchases / projectedActive) * 100).toFixed(1)}%`);
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
