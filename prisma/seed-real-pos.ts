// prisma/seed-real-pos.ts
// ProfitLens — Real POS Code Seeder (Option B: DishCost as composite ingredient)
// Reads ventas/menu-profit.json, resets all POS/sales/purchase data for Fonda,
// and creates synthetic Ingredient+Recipe+PosItem records from real POS costs.
//
// Run: npx dotenv -e .env.local tsx prisma/seed-real-pos.ts

import { PrismaClient } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import * as fs from "fs";
import * as path from "path";

const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

interface MenuProfitItem {
  DishNumber: string;
  DishName: string;
  SoldQuantity: number;
  DishPrice: number;
  TotalDishSales: number;
  DishCost: number;
  MenuItemTypeID: number;
  IsArchived: boolean;
}

async function main() {
  // ─── Load menu-profit.json ───
  const menuProfitPath = path.resolve(__dirname, "../../../ventas/menu-profit.json");
  const raw = JSON.parse(fs.readFileSync(menuProfitPath, "utf-8")) as { Data: MenuProfitItem[] };

  // Top 40 items: sold this week, with real cost data, not archived
  const topItems = raw.Data
    .filter((d) => d.SoldQuantity > 0 && d.DishCost > 0 && !d.IsArchived)
    .sort((a, b) => b.TotalDishSales - a.TotalDishSales)
    .slice(0, 40);

  console.log(`Found ${topItems.length} items with cost data to seed`);

  // ─── Find Fonda restaurant ───
  const restaurant = await prisma.restaurant.findFirst({
    where: { name: { contains: "Fonda" } },
  });
  if (!restaurant) throw new Error("Fonda restaurant not found — run prisma db seed first");
  const restaurantId = restaurant.id;
  console.log(`Restaurant: ${restaurant.name} (${restaurantId})`);

  // ─── Clear old data (cascade order) ───
  console.log("Clearing old sales, reports, POS, purchases, recipes, ingredients...");

  // SalesBatch → SalesLine → SalesLineRecipe (cascade)
  await prisma.salesBatch.deleteMany({ where: { restaurantId } });

  // WeeklyReport (also references restaurantId)
  await prisma.weeklyReport.deleteMany({ where: { restaurantId } });

  // PosItemRecipe → then PosItem
  await prisma.posItemRecipe.deleteMany({
    where: { posItem: { restaurantId } },
  });
  await prisma.posItem.deleteMany({ where: { restaurantId } });

  // Recipe → RecipeIngredient (cascade)
  await prisma.recipe.deleteMany({ where: { restaurantId } });

  // PurchaseBatch → PurchaseLine (cascade)
  await prisma.purchaseBatch.deleteMany({ where: { restaurantId } });

  // Ingredients (after recipes so FK constraints are cleared)
  await prisma.ingredient.deleteMany({ where: { restaurantId } });

  console.log("Old data cleared.");

  // ─── Seed new POS data ───
  let ingredientsCreated = 0;
  let recipesCreated = 0;
  let posItemsCreated = 0;
  let posItemsSkipped = 0;

  for (const item of topItems) {
    const codes = item.DishNumber.split(" | ").map((c) => c.trim()).filter(Boolean);

    // 1. Synthetic composite ingredient: 1 EACH = DishCost AUD
    const ingredient = await prisma.ingredient.create({
      data: {
        restaurantId,
        name: `${item.DishName} [Cost]`,
        baseUnit: "EACH",
        currentPriceAP: item.DishCost,
        defaultYieldPct: 100.0,
        isActive: true,
      },
    });
    ingredientsCreated++;

    // 2. Recipe: 1 unit of the composite ingredient per serving
    const recipe = await prisma.recipe.create({
      data: {
        restaurantId,
        name: item.DishName,
        yieldServings: 1,
        isActive: true,
        ingredients: {
          create: {
            ingredientId: ingredient.id,
            quantityEP: 1.0,
            yieldPctOverride: 100.0,
          },
        },
      },
    });
    recipesCreated++;

    // 3. One PosItem per code, all linked to the same recipe
    for (const code of codes) {
      try {
        await prisma.posItem.create({
          data: {
            restaurantId,
            posCode: code,
            name: item.DishName,
            currentPrice: item.DishPrice,
            recipes: {
              create: {
                recipeId: recipe.id,
                recipeFactor: 1.0,
              },
            },
          },
        });
        posItemsCreated++;
      } catch (err: unknown) {
        // Duplicate posCode across items (same code on two menu entries) — skip
        if ((err as { code?: string }).code === "P2002") {
          console.warn(`  Duplicate posCode ${code} for "${item.DishName}" — skipped`);
          posItemsSkipped++;
        } else {
          throw err;
        }
      }
    }
  }

  console.log(`\nSeeding complete:`);
  console.log(`  Composite ingredients: ${ingredientsCreated}`);
  console.log(`  Recipes:               ${recipesCreated}`);
  console.log(`  PosItem records:       ${posItemsCreated} created, ${posItemsSkipped} skipped (duplicates)`);
  console.log(`\nNext steps:`);
  console.log(`  1. Upload 7 daily sales files via /admin/sales`);
  console.log(`  2. Generate report for week 2026-03-02 to 2026-03-08`);
  console.log(`  3. Compare engine FC% vs menu-profit.json baseline (26.2%)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
