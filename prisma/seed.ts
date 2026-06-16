// prisma/seed.ts
// Kitchen CFO AI-v2 — Fonda Mexican Seed Data
// Run: npx prisma db seed

import { PrismaClient } from "@prisma/client";

// Seed runs from CLI (npx prisma db seed) — always TCP, no Neon adapter needed.
// Works with both local PostgreSQL and Neon via DIRECT_URL.
const prisma = new PrismaClient();

async function main() {
  console.log("🌱 Seeding Fonda Mexican pilot data...");

  // ─── Restaurant ───
  const restaurant = await prisma.restaurant.upsert({
    where: { id: "fonda-mexican-seed" },
    update: {},
    create: {
      id: "fonda-mexican-seed",
      name: "Fonda Mexican",
      timezone: "Australia/Sydney",
      currency: "AUD",
      foodCostTargetPct: 29.0,
      concept: "Mexican casual",
      ownerEmail: "owner@fondamexican.com.au",
      chefEmail: "chef@fondamexican.com.au",
    },
  });
  console.log(`  Restaurant: ${restaurant.name}`);

  // ─── Founder User (identity bridge with Neon Auth) ───
  // NOTE: userId must match the neon_auth.user.id after auth setup
  const user = await prisma.user.upsert({
    where: { email: "founder@kitchencfo.app" },
    update: {},
    create: {
      email: "founder@kitchencfo.app",
      name: "Kitchen CFO Founder",
    },
  });

  await prisma.userRestaurant.upsert({
    where: { userId_restaurantId: { userId: user.id, restaurantId: restaurant.id } },
    update: {},
    create: {
      userId: user.id,
      restaurantId: restaurant.id,
      role: "FOUNDER_ADMIN",
    },
  });
  console.log(`  User: ${user.email} (FOUNDER_ADMIN)`);

  // ─── Suppliers (6) ───
  const supplierData = [
    { name: "PFD Food Services",    email: "orders@pfd.com.au",         leadTimeDays: 2 },
    { name: "Bidvest (Bidfood)",    email: "sales@bidfood.com.au",       leadTimeDays: 2 },
    { name: "Costa Group",          email: "supply@costa.com.au",        leadTimeDays: 1 },
    { name: "La Mexicana Imports",  email: "info@lamexicana.com.au",     leadTimeDays: 3 },
    { name: "Riviana Foods",        email: "orders@riviana.com.au",      leadTimeDays: 2 },
    { name: "Local Butcher Direct", email: "orders@localbutcher.au",     leadTimeDays: 1 },
  ];

  const suppliers: Record<string, string> = {};
  for (const s of supplierData) {
    const supplier = await prisma.supplier.upsert({
      where: { id: `seed-supplier-${s.name.toLowerCase().replace(/\s+/g, "-")}` },
      update: {},
      create: {
        id: `seed-supplier-${s.name.toLowerCase().replace(/\s+/g, "-")}`,
        restaurantId: restaurant.id,
        ...s,
      },
    });
    suppliers[s.name] = supplier.id;
  }
  console.log(`  Suppliers: ${Object.keys(suppliers).length} created`);

  // ─── Ingredients (Top 10 + Tomatoes) ───
  const ingredientData = [
    { name: "Chicken Thigh (bone-in)", baseUnit: "KG" as const,   defaultYieldPct: 75,  currentPriceAP: 8.50  },
    { name: "Beef Chuck",              baseUnit: "KG" as const,   defaultYieldPct: 82,  currentPriceAP: 16.00 },
    { name: "Avocado (Hass)",          baseUnit: "KG" as const,   defaultYieldPct: 68,  currentPriceAP: 11.00 },
    { name: "Corn Tortilla (15cm)",    baseUnit: "EACH" as const, defaultYieldPct: 100, currentPriceAP: 0.18  },
    { name: "Flour Tortilla (30cm)",   baseUnit: "EACH" as const, defaultYieldPct: 100, currentPriceAP: 0.35  },
    { name: "Pinto Beans (dried)",     baseUnit: "KG" as const,   defaultYieldPct: 100, currentPriceAP: 4.20  },
    { name: "Jasmine Rice",            baseUnit: "KG" as const,   defaultYieldPct: 100, currentPriceAP: 2.80  },
    { name: "Chipotle in Adobo",       baseUnit: "KG" as const,   defaultYieldPct: 95,  currentPriceAP: 14.50 },
    { name: "Mozzarella Cheese",       baseUnit: "KG" as const,   defaultYieldPct: 100, currentPriceAP: 12.00 },
    { name: "Chocolate (cooking)",     baseUnit: "KG" as const,   defaultYieldPct: 100, currentPriceAP: 9.50  },
    { name: "Tomatoes",                baseUnit: "KG" as const,   defaultYieldPct: 100, currentPriceAP: 4.33 },
  ];

  const ingredients: Record<string, string> = {};
  for (const ing of ingredientData) {
    const ingredient = await prisma.ingredient.upsert({
      where: { restaurantId_name: { restaurantId: restaurant.id, name: ing.name } },
      update: {},
      create: {
        restaurantId: restaurant.id,
        ...ing,
      },
    });
    ingredients[ing.name] = ingredient.id;
  }
  console.log(`  Ingredients: ${Object.keys(ingredients).length} created`);

  // ─── Recipes (8) ───

  // Helper to create recipe with ingredients
  async function createRecipe(
    name: string,
    recipeIngredients: Array<{ name: string; quantityEP: number; yieldPctOverride?: number }>
  ) {
    const existing = await prisma.recipe.findFirst({
      where: { restaurantId: restaurant.id, name },
    });
    if (existing) return existing;

    return prisma.recipe.create({
      data: {
        restaurantId: restaurant.id,
        name,
        yieldServings: 1,
        ingredients: {
          create: recipeIngredients.map((ri) => ({
            ingredientId: ingredients[ri.name],
            quantityEP: ri.quantityEP,
            yieldPctOverride: ri.yieldPctOverride ?? null,
          })),
        },
      },
    });
  }

  const recipePolloPibil = await createRecipe("Pollo Pibil", [
    { name: "Chicken Thigh (bone-in)", quantityEP: 0.200 },
    { name: "Corn Tortilla (15cm)",    quantityEP: 3 },
    { name: "Avocado (Hass)",          quantityEP: 0.060 },
  ]);

  const recipeTacosRes = await createRecipe("Tacos de Res", [
    { name: "Beef Chuck",           quantityEP: 0.180 },
    { name: "Corn Tortilla (15cm)", quantityEP: 3 },
    { name: "Avocado (Hass)",       quantityEP: 0.040 },
  ]);

  const recipeGuacChips = await createRecipe("Guac & Chips", [
    { name: "Avocado (Hass)",       quantityEP: 0.150 },
    { name: "Corn Tortilla (15cm)", quantityEP: 6 },
  ]);

  const recipeBurritoVeg = await createRecipe("Burrito Vegetariano", [
    { name: "Flour Tortilla (30cm)", quantityEP: 1 },
    { name: "Pinto Beans (dried)",   quantityEP: 0.080 },
    { name: "Jasmine Rice",          quantityEP: 0.100 },
    { name: "Mozzarella Cheese",     quantityEP: 0.040 },
    { name: "Avocado (Hass)",        quantityEP: 0.050 },
  ]);

  const recipeChurros = await createRecipe("Churros con Chocolate", [
    { name: "Chocolate (cooking)", quantityEP: 0.030 },
  ]);

  const recipeQuesadilla = await createRecipe("Quesadilla de Pollo", [
    { name: "Chicken Thigh (bone-in)", quantityEP: 0.100 },
    { name: "Flour Tortilla (30cm)",   quantityEP: 2 },
    { name: "Mozzarella Cheese",       quantityEP: 0.060 },
  ]);

  const recipeBowl = await createRecipe("Bowl Arroz Chipotle", [
    { name: "Jasmine Rice",            quantityEP: 0.150 },
    { name: "Chipotle in Adobo",       quantityEP: 0.020 },
    { name: "Chicken Thigh (bone-in)", quantityEP: 0.120 },
    { name: "Avocado (Hass)",          quantityEP: 0.040 },
  ]);

  const recipeNachos = await createRecipe("Nachos Loaded", [
    { name: "Corn Tortilla (15cm)", quantityEP: 12 },
    { name: "Avocado (Hass)",       quantityEP: 0.080 },
    { name: "Mozzarella Cheese",    quantityEP: 0.080 },
    { name: "Pinto Beans (dried)",  quantityEP: 0.060 },
  ]);

  console.log("  Recipes: 8 created");

  // ─── POS Items + Recipe Mappings ───
  const posItemData = [
    { posCode: "POLLO-PIB",   name: "Pollo Pibil",       currentPrice: 23.00, recipe: recipePolloPibil },
    { posCode: "TACOS-BEEF",  name: "Tacos de Res",       currentPrice: 16.00, recipe: recipeTacosRes },
    { posCode: "GUAC-CHIPS",  name: "Guac & Chips",       currentPrice: 15.00, recipe: recipeGuacChips },
    { posCode: "BURRITO-VEG", name: "Burrito Veg",        currentPrice: 17.00, recipe: recipeBurritoVeg },
    { posCode: "CHURROS",     name: "Churros Choc",       currentPrice: 9.00,  recipe: recipeChurros },
    { posCode: "QUESA-POLLO", name: "Quesadilla Pollo",   currentPrice: 14.00, recipe: recipeQuesadilla },
    { posCode: "BOWL-CHIP",   name: "Bowl Chipotle",      currentPrice: 18.00, recipe: recipeBowl },
    { posCode: "NACHOS-LOAD", name: "Nachos Loaded",      currentPrice: 22.00, recipe: recipeNachos },
  ];

  for (const item of posItemData) {
    const posItem = await prisma.posItem.upsert({
      where: { restaurantId_posCode: { restaurantId: restaurant.id, posCode: item.posCode } },
      update: {},
      create: {
        restaurantId: restaurant.id,
        posCode: item.posCode,
        name: item.name,
        currentPrice: item.currentPrice,
      },
    });

    await prisma.posItemRecipe.upsert({
      where: { posItemId_recipeId: { posItemId: posItem.id, recipeId: item.recipe.id } },
      update: {},
      create: {
        posItemId: posItem.id,
        recipeId: item.recipe.id,
        recipeFactor: 1.0,
      },
    });
  }
  console.log("  POS Items: 8 created with recipe mappings");

  // ─── Prep Items (6) ───

  const prepItems: Array<{
    name: string;
    type: "PREPARATION" | "INGREDIENT";
    ingredientName?: string;
    unitLabel: string;
    baseQty: number;
    station: string;
    sortOrder: number;
  }> = [
    { name: "Salsa verde", type: "PREPARATION", unitLabel: "L", baseQty: 3, station: "Salsas", sortOrder: 10 },
    { name: "Pollo marinado", type: "INGREDIENT", ingredientName: "Chicken Thigh (bone-in)", unitLabel: "kg", baseQty: 5, station: "Proteínas", sortOrder: 20 },
    { name: "Arroz", type: "PREPARATION", unitLabel: "kg", baseQty: 2, station: "Guarniciones", sortOrder: 30 },
    { name: "Guacamole", type: "PREPARATION", unitLabel: "L", baseQty: 2, station: "Salsas", sortOrder: 40 },
    { name: "Pico de gallo", type: "PREPARATION", unitLabel: "L", baseQty: 1.5, station: "Salsas", sortOrder: 50 },
    { name: "Totopos", type: "PREPARATION", unitLabel: "kg", baseQty: 3, station: "Frituras", sortOrder: 60 },
  ];

  for (const item of prepItems) {
    const { ingredientName, ...data } = item;
    await prisma.prepItem.upsert({
      where: { restaurantId_name: { restaurantId: restaurant.id, name: item.name } },
      update: {
        ...data,
        ingredientId: ingredientName ? (ingredients[ingredientName] ?? null) : null,
      },
      create: {
        restaurantId: restaurant.id,
        ...data,
        ingredientId: ingredientName ? (ingredients[ingredientName] ?? null) : null,
      },
    });
  }
  console.log(`  Prep Items: ${prepItems.length} created`);

  console.log("✅ Seed complete.");
  console.log("\n⚠️  IMPORTANT: After setting up Neon Auth, run this SQL to");
  console.log("   link the founder's auth user ID to the seed User record:");
  console.log(`   UPDATE "User" SET id = '<neon_auth_user_id>' WHERE email = 'founder@kitchencfo.app';`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
