import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient({
  datasources: {
    db: {
      url: "postgresql://neondb_owner:npg_0yAUrc8bRYnI@ep-fragrant-boat-a7f8phb8.ap-southeast-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
    }
  }
});

async function main() {
  console.log("🌱 Creating G2 staging synthetic data...");

  // Auth user IDs from Neon Auth
  const authUsers = {
    founder: "035885db-e563-46ff-90a9-6b876087e0f9",
    ownerA: "723ae5cd-b586-4f5c-b7dd-14ef87951cce",
    chefA: "879d458c-1e61-4964-a67a-96ba41ed62c9",
    ownerB: "258b3393-b4f8-4fd9-8b62-990cb0f20ca1",
    noMember: "687ef17b-04f9-4c61-8576-535abddb7974",
  };

  // ─── Create User records (matching neon_auth IDs) ───
  for (const [key, id] of Object.entries(authUsers)) {
    const email = key === "founder" ? "founder@kitchencfo.app" :
                  key === "ownerA" ? "owner-a@staging.kitchencfo.app" :
                  key === "chefA" ? "chef-a@staging.kitchencfo.app" :
                  key === "ownerB" ? "owner-b@staging.kitchencfo.app" :
                  "nomember@staging.kitchencfo.app";
    const name = key === "founder" ? "Founder Admin" :
                 key === "ownerA" ? "Owner A" :
                 key === "chefA" ? "Chef A" :
                 key === "ownerB" ? "Owner B" :
                 "No Member User";

    await prisma.user.upsert({
      where: { id },
      update: { email, name },
      create: { id, email, name },
    });
    console.log(`  ✓ User: ${email} (${key})`);
  }

  // ─── Create Chain (for Restaurant A with branches) ───
  const chain = await prisma.chain.upsert({
    where: { id: "chain-restaurant-a" },
    update: {},
    create: {
      id: "chain-restaurant-a",
      name: "Restaurant A Chain",
    },
  });
  console.log(`  ✓ Chain: ${chain.name}`);

  // ─── Create Restaurant A (brand/standalone) ───
  const restaurantA = await prisma.restaurant.upsert({
    where: { id: "restaurant-a" },
    update: {},
    create: {
      id: "restaurant-a",
      name: "Restaurant A",
      timezone: "Australia/Sydney",
      currency: "AUD",
      foodCostTargetPct: 29.0,
      concept: "Modern Australian",
      chainId: chain.id,
      ownerEmail: authUsers.ownerA,
      chefEmail: authUsers.chefA,
    },
  });
  console.log(`  ✓ Restaurant: ${restaurantA.name} (brand)`);

  // ─── Create Restaurant A1 (branch of A) ───
  const restaurantA1 = await prisma.restaurant.upsert({
    where: { id: "restaurant-a1" },
    update: {},
    create: {
      id: "restaurant-a1",
      name: "Restaurant A1 - Surry Hills",
      timezone: "Australia/Sydney",
      currency: "AUD",
      foodCostTargetPct: 28.5,
      concept: "Modern Australian - Branch",
      parentId: restaurantA.id,
      chainId: chain.id,
      ownerEmail: authUsers.ownerA,
      chefEmail: authUsers.chefA,
    },
  });
  console.log(`  ✓ Branch: ${restaurantA1.name}`);

  // ─── Create Restaurant A2 (branch of A) ───
  const restaurantA2 = await prisma.restaurant.upsert({
    where: { id: "restaurant-a2" },
    update: {},
    create: {
      id: "restaurant-a2",
      name: "Restaurant A2 - Bondi",
      timezone: "Australia/Sydney",
      currency: "AUD",
      foodCostTargetPct: 30.0,
      concept: "Modern Australian - Branch",
      parentId: restaurantA.id,
      chainId: chain.id,
      ownerEmail: authUsers.ownerA,
      chefEmail: authUsers.chefA,
    },
  });
  console.log(`  ✓ Branch: ${restaurantA2.name}`);

  // ─── Create Restaurant B (independent) ───
  const restaurantB = await prisma.restaurant.upsert({
    where: { id: "restaurant-b" },
    update: {},
    create: {
      id: "restaurant-b",
      name: "Restaurant B",
      timezone: "Australia/Sydney",
      currency: "AUD",
      foodCostTargetPct: 31.0,
      concept: "Italian Fine Dining",
      ownerEmail: authUsers.ownerB,
      chefEmail: authUsers.chefA, // Chef A also works at B
    },
  });
  console.log(`  ✓ Restaurant: ${restaurantB.name} (independent)`);

  // ─── Create UserRestaurant memberships ───
  
  // Founder: FOUNDER_ADMIN on all restaurants
  for (const r of [restaurantA, restaurantA1, restaurantA2, restaurantB]) {
    await prisma.userRestaurant.upsert({
      where: { userId_restaurantId: { userId: authUsers.founder, restaurantId: r.id } },
      update: { role: "FOUNDER_ADMIN" },
      create: { userId: authUsers.founder, restaurantId: r.id, role: "FOUNDER_ADMIN" },
    });
  }
  console.log(`  ✓ Founder: FOUNDER_ADMIN on all 4 restaurants`);

  // Owner A: OWNER on Restaurant A, A1, A2
  for (const r of [restaurantA, restaurantA1, restaurantA2]) {
    await prisma.userRestaurant.upsert({
      where: { userId_restaurantId: { userId: authUsers.ownerA, restaurantId: r.id } },
      update: { role: "OWNER" },
      create: { userId: authUsers.ownerA, restaurantId: r.id, role: "OWNER" },
    });
  }
  console.log(`  ✓ Owner A: OWNER on Restaurant A, A1, A2`);

  // Chef A: CHEF on Restaurant A, A1, A2, B
  for (const r of [restaurantA, restaurantA1, restaurantA2, restaurantB]) {
    await prisma.userRestaurant.upsert({
      where: { userId_restaurantId: { userId: authUsers.chefA, restaurantId: r.id } },
      update: { role: "CHEF" },
      create: { userId: authUsers.chefA, restaurantId: r.id, role: "CHEF" },
    });
  }
  console.log(`  ✓ Chef A: CHEF on all 4 restaurants`);

  // Owner B: OWNER on Restaurant B only
  await prisma.userRestaurant.upsert({
    where: { userId_restaurantId: { userId: authUsers.ownerB, restaurantId: restaurantB.id } },
    update: { role: "OWNER" },
    create: { userId: authUsers.ownerB, restaurantId: restaurantB.id, role: "OWNER" },
  });
  console.log(`  ✓ Owner B: OWNER on Restaurant B`);

  // No Member User: no memberships (intentionally empty)
  console.log(`  ✓ No Member User: no restaurant memberships`);

  // ─── Create ModuleEntitlements (grants) ───
  // Grant FINANCIAL_CORE to all restaurants (MANUAL_GRANT for pilot)
  const modules = ["FINANCIAL_CORE", "BOOKINGS", "PREP", "INTELLIGENCE"] as const;
  for (const r of [restaurantA, restaurantA1, restaurantA2, restaurantB]) {
    for (const moduleId of modules) {
      await prisma.moduleEntitlement.upsert({
        where: { restaurantId_moduleId: { restaurantId: r.id, moduleId } },
        update: {},
        create: {
          restaurantId: r.id,
          moduleId,
          origin: "MANUAL_GRANT",
          grantedBy: authUsers.founder,
          validFrom: new Date(),
        },
      });
      // Create ModuleAccessEvent for audit
      await prisma.moduleAccessEvent.create({
        data: {
          restaurantId: r.id,
          moduleId,
          kind: "ENTITLEMENT_GRANTED",
          actor: authUsers.founder,
          reason: "G2 staging setup - manual grant for pilot",
        },
      });
    }
  }
  console.log(`  ✓ ModuleEntitlements: All 4 modules granted to all 4 restaurants`);

  // ─── Create RestaurantModuleSettings (all enabled) ───
  for (const r of [restaurantA, restaurantA1, restaurantA2, restaurantB]) {
    for (const moduleId of modules) {
      await prisma.restaurantModuleSetting.upsert({
        where: { restaurantId_moduleId: { restaurantId: r.id, moduleId } },
        update: { enabled: true, updatedBy: authUsers.founder },
        create: { restaurantId: r.id, moduleId, enabled: true, updatedBy: authUsers.founder },
      });
    }
  }
  console.log(`  ✓ RestaurantModuleSettings: All modules enabled for all restaurants`);

  // ─── Create FeatureFlags (global defaults) ───
  const flags = [
    { id: "module.financialCore", description: "Financial Core module", defaultOn: true, category: "module" },
    { id: "module.bookings", description: "Bookings module", defaultOn: true, category: "module" },
    { id: "module.prep", description: "Prep module", defaultOn: true, category: "module" },
    { id: "module.intelligence", description: "Intelligence module", defaultOn: true, category: "module" },
    { id: "engine.snapshotPrices", description: "Use price snapshots on re-generation", defaultOn: true, category: "engine" },
    { id: "narrative.ollama", description: "Use Ollama for narratives", defaultOn: false, category: "narrative" },
    { id: "narrative.claude", description: "Use Claude for narratives", defaultOn: false, category: "narrative" },
    { id: "narrative.chefFocus", description: "Generate chef-focused narrative", defaultOn: true, category: "narrative" },
    { id: "detector.priceVariance", description: "Price variance detector", defaultOn: true, category: "detector" },
    { id: "detector.usageDrift", description: "Usage drift detector", defaultOn: true, category: "detector" },
    { id: "detector.purchaseAnomaly", description: "Purchase anomaly detector", defaultOn: true, category: "detector" },
    { id: "detector.recipeDrift", description: "Recipe drift detector", defaultOn: true, category: "detector" },
    { id: "detector.prepLoss", description: "Prep loss detector", defaultOn: true, category: "detector" },
    { id: "detector.supplierPriceVolatility", description: "Supplier price volatility detector", defaultOn: true, category: "detector" },
    { id: "detector.recurringIngredientLeakage", description: "Recurring ingredient leakage detector", defaultOn: true, category: "detector" },
    { id: "detector.recurrentWaste", description: "Recurrent waste detector", defaultOn: true, category: "detector" },
    { id: "detector.purchaseSurge", description: "Purchase surge detector", defaultOn: true, category: "detector" },
    { id: "detector.branchVariance", description: "Branch variance detector", defaultOn: true, category: "detector" },
  ];

  for (const flag of flags) {
    await prisma.featureFlag.upsert({
      where: { id: flag.id },
      update: {},
      create: flag,
    });
  }
  console.log(`  ✓ FeatureFlags: ${flags.length} global flags created`);

  console.log("\n✅ G2 staging synthetic data created successfully!");
  console.log("\nSummary:");
  console.log("  - 5 Auth users (Neon Auth)");
  console.log("  - 5 User records (Prisma, matching auth IDs)");
  console.log("  - 1 Chain (Restaurant A)");
  console.log("  - 4 Restaurants (A brand, A1 branch, A2 branch, B independent)");
  console.log("  - UserRestaurant memberships:");
  console.log("      * Founder: FOUNDER_ADMIN on all");
  console.log("      * Owner A: OWNER on A, A1, A2");
  console.log("      * Chef A: CHEF on all");
  console.log("      * Owner B: OWNER on B");
  console.log("      * No Member: none");
  console.log("  - ModuleEntitlements: All 4 modules granted to all restaurants");
  console.log("  - RestaurantModuleSettings: All modules enabled");
  console.log("  - FeatureFlags: 18 global flags");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
