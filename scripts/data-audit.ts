// scripts/data-audit.ts
// Read-only diagnostic script — queries Neon and prints current state.
// Run: npx tsx scripts/data-audit.ts

import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";

const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const RESTAURANT_ID = "fonda-mexican-seed";

async function main() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  DATA AUDIT — Kitchen CFO / Fonda Mexican");
  console.log("═══════════════════════════════════════════════════════\n");

  // ─── 1. Ingredient Counts ───
  const [totalIngredients, activeIngredients, withRecipes, withPurchases] =
    await Promise.all([
      prisma.ingredient.count({ where: { restaurantId: RESTAURANT_ID } }),
      prisma.ingredient.count({
        where: { restaurantId: RESTAURANT_ID, isActive: true },
      }),
      prisma.ingredient.count({
        where: {
          restaurantId: RESTAURANT_ID,
          recipeLines: { some: {} },
        },
      }),
      prisma.ingredient.count({
        where: {
          restaurantId: RESTAURANT_ID,
          purchaseLines: { some: {} },
        },
      }),
    ]);

  console.log("─── 1. INGREDIENTS ───");
  console.log(`  Total:              ${totalIngredients}`);
  console.log(`  Active (isActive):  ${activeIngredients}`);
  console.log(`  With recipes:       ${withRecipes}`);
  console.log(`  With purchases:     ${withPurchases}`);
  console.log();

  // ─── 2. Recipe Ingredients Detail ───
  const recipeIngredients = await prisma.ingredient.findMany({
    where: {
      restaurantId: RESTAURANT_ID,
      recipeLines: { some: {} },
    },
    include: {
      recipeLines: { select: { recipeId: true } },
      purchaseLines: { select: { id: true } },
    },
    orderBy: { name: "asc" },
  });

  console.log("─── 2. RECIPE INGREDIENTS (currentPriceAP + purchase status) ───");
  console.log(
    `${"Name".padEnd(30)} ${"PriceAP".padStart(10)} ${"Unit".padEnd(6)} ${"Recipes".padStart(7)} ${"PurchLines".padStart(10)} ${"Active".padStart(7)}`
  );
  for (const ing of recipeIngredients) {
    console.log(
      `${ing.name.padEnd(30)} ${("$" + Number(ing.currentPriceAP).toFixed(2)).padStart(10)} ${ing.baseUnit.padEnd(6)} ${String(ing.recipeLines.length).padStart(7)} ${String(ing.purchaseLines.length).padStart(10)} ${String(ing.isActive).padStart(7)}`
    );
  }
  console.log();

  // ─── 3. Sales Batches ───
  const salesBatches = await prisma.salesBatch.findMany({
    where: { restaurantId: RESTAURANT_ID },
    include: { _count: { select: { lines: true } } },
    orderBy: { weekStart: "asc" },
  });

  console.log("─── 3. SALES BATCHES ───");
  for (const sb of salesBatches) {
    console.log(
      `  ID: ${sb.id.slice(0, 12)}...  weekStart: ${sb.weekStart.toISOString().split("T")[0]}  weekEnd: ${sb.weekEnd.toISOString().split("T")[0]}  lines: ${sb._count.lines}  imported: ${sb.importedAt.toISOString().split("T")[0]}`
    );
  }
  console.log(`  Total batches: ${salesBatches.length}`);
  console.log();

  // ─── 4. Sales Lines — distinct dates and revenue ───
  const salesLines = await prisma.salesLine.findMany({
    where: { salesBatch: { restaurantId: RESTAURANT_ID } },
    select: { date: true, revenue: true },
  });

  const revenueByDate = new Map<string, number>();
  for (const sl of salesLines) {
    const d = sl.date.toISOString().split("T")[0];
    revenueByDate.set(d, (revenueByDate.get(d) ?? 0) + Number(sl.revenue));
  }
  const sortedDates = [...revenueByDate.entries()].sort((a, b) =>
    a[0].localeCompare(b[0])
  );

  console.log("─── 4. SALES BY DATE ───");
  let totalRevenue = 0;
  for (const [date, rev] of sortedDates) {
    console.log(`  ${date}  $${rev.toFixed(2).padStart(12)}`);
    totalRevenue += rev;
  }
  console.log(`  ${"TOTAL".padEnd(10)}  $${totalRevenue.toFixed(2).padStart(12)}`);
  console.log(`  Distinct days: ${sortedDates.length}`);
  console.log();

  // ─── 5. Purchase Batches ───
  const purchaseBatches = await prisma.purchaseBatch.findMany({
    where: { restaurantId: RESTAURANT_ID },
    include: {
      supplier: { select: { name: true } },
      _count: { select: { lines: true } },
    },
    orderBy: { invoiceDate: "asc" },
  });

  console.log("─── 5. PURCHASE BATCHES ───");
  for (const pb of purchaseBatches) {
    console.log(
      `  ID: ${pb.id.slice(0, 12)}...  date: ${pb.invoiceDate.toISOString().split("T")[0]}  supplier: ${pb.supplier.name.padEnd(25)}  lines: ${pb._count.lines}  ref: ${pb.invoiceRef ?? "—"}`
    );
  }
  console.log(`  Total batches: ${purchaseBatches.length}`);
  console.log();

  // ─── 6. POS Items — mapped vs orphan ───
  const posItems = await prisma.posItem.findMany({
    where: { restaurantId: RESTAURANT_ID },
    include: {
      recipes: { select: { recipeId: true } },
      _count: { select: { salesLines: true } },
    },
    orderBy: { posCode: "asc" },
  });

  const mapped = posItems.filter((p) => p.recipes.length > 0);
  const orphan = posItems.filter((p) => p.recipes.length === 0);

  console.log("─── 6. POS ITEMS ───");
  console.log(`  Total: ${posItems.length}  |  Mapped (has recipe): ${mapped.length}  |  Orphan: ${orphan.length}`);
  console.log();
  console.log("  Mapped items:");
  for (const p of mapped) {
    console.log(
      `    ${p.posCode.padEnd(8)} ${p.name.padEnd(35)} sales lines: ${String(p._count.salesLines).padStart(5)}`
    );
  }
  if (orphan.length > 0 && orphan.length <= 30) {
    console.log("  Orphan items (no recipe):");
    for (const p of orphan) {
      console.log(
        `    ${p.posCode.padEnd(8)} ${p.name.padEnd(35)} sales lines: ${String(p._count.salesLines).padStart(5)}`
      );
    }
  } else if (orphan.length > 30) {
    console.log(`  Orphan items: ${orphan.length} (too many to list)`);
  }
  console.log();

  // ─── 7. DCI Preview ───
  const activeIngs = await prisma.ingredient.count({
    where: { restaurantId: RESTAURANT_ID, isActive: true },
  });
  const ingsWithPurchases = await prisma.ingredient.count({
    where: {
      restaurantId: RESTAURANT_ID,
      isActive: true,
      purchaseLines: { some: {} },
    },
  });
  const purchaseCoverage =
    activeIngs > 0 ? ((ingsWithPurchases / activeIngs) * 100).toFixed(1) : "0";

  console.log("─── 7. DCI PREVIEW ───");
  console.log(`  Active ingredients (denominator): ${activeIngs}`);
  console.log(`  With purchases (numerator):       ${ingsWithPurchases}`);
  console.log(`  Purchase coverage:                ${purchaseCoverage}%`);
  console.log(`  Sales days:                       ${sortedDates.length}/7`);
  console.log();

  console.log("═══════════════════════════════════════════════════════");
  console.log("  AUDIT COMPLETE — No data was modified.");
  console.log("═══════════════════════════════════════════════════════");
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
