import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const restaurant = await prisma.restaurant.findFirst();
  if (!restaurant) { console.log("No restaurant"); return; }
  const rid = restaurant.id;

  const totalRecipes = await prisma.recipe.count({ where: { restaurantId: rid } });
  const recipesWithIngredients = await prisma.recipe.count({
    where: { restaurantId: rid, ingredients: { some: {} } },
  });
  const posItemRecipeCount = await prisma.posItemRecipe.count();

  // Get all sales lines for the week Mar 2-8
  const salesLines = await prisma.salesLine.findMany({
    where: {
      salesBatch: { restaurantId: rid },
      date: { gte: new Date("2026-03-02"), lte: new Date("2026-03-08") },
    },
    select: { posItemId: true, revenue: true },
  });

  const mappedPosIds = new Set(
    (await prisma.posItemRecipe.findMany({ select: { posItemId: true } })).map(p => p.posItemId)
  );

  // Aggregate revenue by posItemId
  const revenueByPosItem = new Map<string, number>();
  for (const s of salesLines) {
    const rev = Number(s.revenue);
    revenueByPosItem.set(s.posItemId, (revenueByPosItem.get(s.posItemId) || 0) + rev);
  }

  let mappedRevenue = 0;
  let totalRevenue = 0;
  const unmapped: Array<{ posItemId: string; revenue: number }> = [];

  for (const [posItemId, rev] of revenueByPosItem) {
    totalRevenue += rev;
    if (mappedPosIds.has(posItemId)) {
      mappedRevenue += rev;
    } else {
      unmapped.push({ posItemId, revenue: rev });
    }
  }

  unmapped.sort((a, b) => b.revenue - a.revenue);
  const top20 = unmapped.slice(0, 20);
  const posItems = await prisma.posItem.findMany({
    where: { id: { in: top20.map(u => u.posItemId) } },
    select: { id: true, posCode: true, name: true },
  });
  const posMap = new Map(posItems.map(p => [p.id, p]));

  console.log(JSON.stringify({
    totalRecipes,
    recipesWithIngredients,
    shells: totalRecipes - recipesWithIngredients,
    posItemRecipeLinks: posItemRecipeCount,
    uniquePosItemsInSales: revenueByPosItem.size,
    mappedPosItems: [...revenueByPosItem.keys()].filter(id => mappedPosIds.has(id)).length,
    unmappedPosItems: unmapped.length,
    totalRevenue: "$" + totalRevenue.toFixed(2),
    mappedRevenue: "$" + mappedRevenue.toFixed(2),
    unmappedRevenue: "$" + (totalRevenue - mappedRevenue).toFixed(2),
    coveragePct: ((mappedRevenue / totalRevenue) * 100).toFixed(1) + "%",
    top20UnmappedByRevenue: top20.map(u => ({
      posCode: posMap.get(u.posItemId)?.posCode || "?",
      name: posMap.get(u.posItemId)?.name || "unknown",
      revenue: "$" + u.revenue.toFixed(2),
    })),
  }, null, 2));
}

main().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
