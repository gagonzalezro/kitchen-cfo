/**
 * scripts/merge-ingredient-purchases.ts
 *
 * Redirects purchase lines from "raw" ingredients to their "prepared" counterparts
 * that recipes actually use. This fixes coverage gap false positives where the engine
 * can't link purchases → recipes because they reference different ingredient IDs.
 *
 * Usage:
 *   npx tsx scripts/merge-ingredient-purchases.ts          # dry run
 *   npx tsx scripts/merge-ingredient-purchases.ts --apply   # apply changes
 */

import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

const DRY_RUN = !process.argv.includes("--apply");

// Merge map: [raw ingredient name, prepared ingredient name]
const MERGE_PAIRS: [string, string][] = [
  ["Braised Beef", "Braised Beef - HOT"],
  ["Pork Shoulder", "Pork Shoulder - HOT"],
  ["Fonda Chicken", "Chicken - Hot (April '24)"],
  ["Lamb Shoulder", "Lamb - HOT"],
  ["Tomatoes", "Pico De Gallo"],
];

async function main() {
  const restaurant = await prisma.restaurant.findFirst();
  if (!restaurant) {
    console.log("No restaurant found");
    return;
  }
  const rid = restaurant.id;

  console.log(`Restaurant: ${restaurant.name}`);
  console.log(`Mode: ${DRY_RUN ? "DRY RUN (pass --apply to write)" : "APPLYING CHANGES"}\n`);

  let totalMoved = 0;

  for (const [rawName, preparedName] of MERGE_PAIRS) {
    const rawIng = await prisma.ingredient.findFirst({
      where: { restaurantId: rid, name: rawName },
      select: { id: true, name: true },
    });
    const prepIng = await prisma.ingredient.findFirst({
      where: { restaurantId: rid, name: preparedName },
      select: { id: true, name: true },
    });

    if (!rawIng || !prepIng) {
      console.log(`SKIP: ${rawName} → ${preparedName} (ingredient not found)`);
      continue;
    }

    const purchaseCount = await prisma.purchaseLine.count({
      where: { ingredientId: rawIng.id },
    });

    if (purchaseCount === 0) {
      console.log(`SKIP: ${rawName} → ${preparedName} (no purchase lines to move)`);
      continue;
    }

    console.log(`${rawName} → ${preparedName}: ${purchaseCount} purchase lines`);

    if (!DRY_RUN) {
      await prisma.purchaseLine.updateMany({
        where: { ingredientId: rawIng.id },
        data: { ingredientId: prepIng.id },
      });
      console.log(`  → Redirected`);
    } else {
      console.log(`  → Would redirect`);
    }

    totalMoved += purchaseCount;
  }

  console.log(`\nTotal: ${totalMoved} purchase lines ${DRY_RUN ? "would be" : ""} redirected`);
  if (DRY_RUN) {
    console.log("\nThis was a DRY RUN. Run with --apply to write changes.");
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
