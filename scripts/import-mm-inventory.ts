// scripts/import-mm-inventory.ts
// One-time import: reads MarketMan inventory (inv-items-all.json) and vendor
// price catalog (items-all.json), cross-references by ItemID, and populates
// Ingredients + IngredientPacks + Suppliers in the database.
//
// Run:  npx tsx --env-file=.env.local scripts/import-mm-inventory.ts [--dry-run]

import { PrismaClient, Unit } from "@prisma/client";
import { PrismaNeon } from "@prisma/adapter-neon";
import { readFileSync } from "fs";
import { resolve } from "path";

const adapter = new PrismaNeon({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const RESTAURANT_ID = "fonda-mexican-seed";
const DRY_RUN = process.argv.includes("--dry-run");

// Food categories (01-06)
const FOOD_CATS = new Set([
  "01. Protein",
  "02. Fruit & Veg",
  "03. Dairy",
  "04. Sauces",
  "05. Dry Goods",
  "06. Frozen",
]);

const SKIP_NAMES = new Set(["do not use"]);

// ── Types ──

interface InvItem {
  ItemID: number;
  Name: string;
  Category: string;
  BOMPrice: number;
  ItemMeasureTypeName: string;
  Ratio: number;
  Supplier: string | null;
  FirstVendorName: string | null;
  SKU: string | null;
}

interface CatalogEntry {
  ItemID: number;
  CatalogItemName: string;
  VendorName: string;
  VendorID: number;
  Price: number;
  PriceViewPerItem: number | null;
  Category: string | null;
}

// ── Helpers ──

/** Map MarketMan UOM → canonical base unit (same logic as src/validators/importJson.ts) */
function standardBaseUnit(uom: string): Unit {
  const lower = uom.toLowerCase();
  if (lower === "gr" || lower === "g" || lower === "kg") return "KG";
  if (lower === "ml" || lower === "l") return "L";
  return "EACH";
}

function shouldSkip(name: string): boolean {
  const lower = name.toLowerCase();
  return [...SKIP_NAMES].some((s) => lower.includes(s));
}

// ── Main ──

async function main() {
  console.log("═══════════════════════════════════════════════════════");
  console.log(DRY_RUN ? "  IMPORT MM INVENTORY + PACKS  [DRY RUN]" : "  IMPORT MM INVENTORY + PACKS");
  console.log("═══════════════════════════════════════════════════════\n");

  // ── Step 1: Load & filter both JSON files ──
  const dataDir = resolve(__dirname, "../../../ventas");
  const invRaw = JSON.parse(readFileSync(resolve(dataDir, "inv-items-all.json"), "utf-8"));
  const pricesRaw = JSON.parse(readFileSync(resolve(dataDir, "items-all.json"), "utf-8"));

  const allInvLines: InvItem[] = invRaw.ItemData.Lines;
  const allCatalog: CatalogEntry[] = pricesRaw.PricesData.PricesDetail;

  const foodInv = allInvLines.filter(
    (i) => FOOD_CATS.has(i.Category) && !shouldSkip(i.Name)
  );
  const foodCatalog = allCatalog.filter(
    (c) => c.Category && FOOD_CATS.has(c.Category)
  );

  // Cross-reference maps
  const invById = new Map<number, InvItem>();
  for (const item of foodInv) invById.set(item.ItemID, item);

  const catalogByItemId = new Map<number, CatalogEntry[]>();
  for (const entry of foodCatalog) {
    const list = catalogByItemId.get(entry.ItemID) ?? [];
    list.push(entry);
    catalogByItemId.set(entry.ItemID, list);
  }

  console.log(`  inv-items-all.json: ${allInvLines.length} total, ${foodInv.length} food`);
  console.log(`  items-all.json:     ${allCatalog.length} total, ${foodCatalog.length} food`);
  console.log(`  Cross-ref:          ${[...invById.keys()].filter((id) => catalogByItemId.has(id)).length} inv items with catalog entries\n`);

  // ── Step 2: Load existing DB state ──
  const existingIngredients = await prisma.ingredient.findMany({
    where: { restaurantId: RESTAURANT_ID },
    select: { id: true, name: true, baseUnit: true, currentPriceAP: true },
  });
  const ingredientMap = new Map(existingIngredients.map((i) => [i.name, i]));

  const existingSuppliers = await prisma.supplier.findMany({
    where: { restaurantId: RESTAURANT_ID },
    select: { id: true, name: true },
  });
  const supplierMap = new Map(existingSuppliers.map((s) => [s.name.toLowerCase(), s.id]));

  console.log(`  DB state: ${existingIngredients.length} ingredients, ${existingSuppliers.length} suppliers\n`);

  // ── Step 3: Upsert Suppliers ──
  const vendorNames = new Set<string>();
  for (const entry of foodCatalog) {
    if (entry.VendorName) vendorNames.add(entry.VendorName);
  }

  const newSuppliers: Array<{ restaurantId: string; name: string }> = [];
  for (const name of vendorNames) {
    if (!supplierMap.has(name.toLowerCase())) {
      newSuppliers.push({ restaurantId: RESTAURANT_ID, name });
    }
  }

  if (newSuppliers.length > 0 && !DRY_RUN) {
    for (const s of newSuppliers) {
      const created = await prisma.supplier.create({ data: s });
      supplierMap.set(created.name.toLowerCase(), created.id);
    }
  } else {
    for (const s of newSuppliers) {
      supplierMap.set(s.name.toLowerCase(), `dry-run-${s.name}`);
    }
  }

  console.log(`  Suppliers: ${newSuppliers.length} to create, ${vendorNames.size - newSuppliers.length} already exist`);
  if (DRY_RUN && newSuppliers.length > 0) {
    for (const s of newSuppliers) console.log(`    + ${s.name}`);
  }
  console.log();

  // ── Step 4: Upsert Ingredients ──
  const toCreate: Array<{
    restaurantId: string;
    name: string;
    baseUnit: Unit;
    currentPriceAP: number;
    defaultYieldPct: number;
    isActive: boolean;
  }> = [];
  const toUpdate: Array<{
    id: string;
    name: string;
    baseUnit: Unit;
    currentPriceAP: number;
  }> = [];

  for (const item of foodInv) {
    const baseUnit = standardBaseUnit(item.ItemMeasureTypeName);
    const price = item.BOMPrice ?? 0;
    const existing = ingredientMap.get(item.Name);

    if (existing) {
      if (price > 0) {
        toUpdate.push({ id: existing.id, name: item.Name, baseUnit, currentPriceAP: price });
      }
    } else {
      toCreate.push({
        restaurantId: RESTAURANT_ID,
        name: item.Name,
        baseUnit,
        currentPriceAP: price,
        defaultYieldPct: 100,
        isActive: true,
      });
    }
  }

  if (!DRY_RUN) {
    if (toCreate.length > 0) {
      await prisma.ingredient.createMany({ data: toCreate, skipDuplicates: true });
    }

    const CHUNK = 50;
    const now = new Date();
    for (let i = 0; i < toUpdate.length; i += CHUNK) {
      const chunk = toUpdate.slice(i, i + CHUNK);
      await Promise.all(
        chunk.map((u) =>
          prisma.ingredient.update({
            where: { id: u.id },
            data: { baseUnit: u.baseUnit, currentPriceAP: u.currentPriceAP, priceUpdatedAt: now },
          })
        )
      );
    }
  }

  console.log(`  Ingredients: ${toCreate.length} to create, ${toUpdate.length} to update`);
  if (DRY_RUN && toCreate.length > 0) {
    console.log("    New ingredients:");
    for (const c of toCreate) console.log(`      + ${c.name} (${c.baseUnit}, $${c.currentPriceAP.toFixed(2)})`);
  }
  console.log();

  // ── Step 5: Refresh ingredient IDs (includes newly created) ──
  const refreshedIngredients = await prisma.ingredient.findMany({
    where: { restaurantId: RESTAURANT_ID },
    select: { id: true, name: true },
  });
  const ingredientIdByName = new Map(refreshedIngredients.map((i) => [i.name, i.id]));

  // Load existing packs to avoid duplicates
  const existingPacks = await prisma.ingredientPack.findMany({
    where: { ingredient: { restaurantId: RESTAURANT_ID } },
    select: { ingredientId: true, packName: true },
  });
  const existingPackKeys = new Set(
    existingPacks.map((p) => `${p.ingredientId}::${p.packName.toLowerCase()}`)
  );

  // ── Step 6: Create IngredientPacks from vendor catalog ──
  const packsToCreate: Array<{
    ingredientId: string;
    packName: string;
    factor: number;
    supplierId: string | null;
    price: number | null;
  }> = [];
  let packsSkippedExisting = 0;
  let packsSkippedNoIngredient = 0;

  for (const entry of foodCatalog) {
    // Cross-reference: find inventory item by ItemID
    const invItem = invById.get(entry.ItemID);
    if (!invItem) {
      packsSkippedNoIngredient++;
      continue;
    }

    // Find ingredient ID by inventory name
    const ingredientId = ingredientIdByName.get(invItem.Name);
    if (!ingredientId) {
      packsSkippedNoIngredient++;
      continue;
    }

    const packName = entry.CatalogItemName.trim();
    if (!packName || packName.length < 2) continue;

    // Check if pack already exists
    const key = `${ingredientId}::${packName.toLowerCase()}`;
    if (existingPackKeys.has(key)) {
      packsSkippedExisting++;
      continue;
    }

    // Calculate factor: Price / BOMPrice = base units per pack
    let factor = 1;
    if (invItem.BOMPrice > 0 && entry.Price > 0) {
      factor = Math.round((entry.Price / invItem.BOMPrice) * 100) / 100;
    }
    // Sanity: factor must be positive
    if (factor <= 0) factor = 1;

    const supplierId = supplierMap.get(entry.VendorName.toLowerCase()) ?? null;

    // Avoid duplicate packNames for the same ingredient in this batch
    if (existingPackKeys.has(key)) continue;
    existingPackKeys.add(key);

    packsToCreate.push({
      ingredientId,
      packName,
      factor,
      supplierId,
      price: entry.Price > 0 ? entry.Price : null,
    });
  }

  if (!DRY_RUN && packsToCreate.length > 0) {
    await prisma.ingredientPack.createMany({
      data: packsToCreate.map((p) => ({
        ingredientId: p.ingredientId,
        packName: p.packName,
        factor: p.factor,
        supplierId: p.supplierId,
        price: p.price,
        yieldPct: null,
      })),
      skipDuplicates: true,
    });
  }

  console.log(`  IngredientPacks: ${packsToCreate.length} to create, ${packsSkippedExisting} already exist, ${packsSkippedNoIngredient} skipped (no ingredient)`);
  if (DRY_RUN && packsToCreate.length > 0) {
    console.log("    Sample packs:");
    for (const p of packsToCreate.slice(0, 20)) {
      const ingName = refreshedIngredients.find((i) => i.id === p.ingredientId)?.name ?? "?";
      console.log(`      ${ingName} → "${p.packName}" (factor=${p.factor}, $${p.price ?? 0})`);
    }
    if (packsToCreate.length > 20) {
      console.log(`      ... and ${packsToCreate.length - 20} more`);
    }
  }

  // ── Summary ──
  console.log("\n═══════════════════════════════════════════════════════");
  console.log(DRY_RUN ? "  COMPLETE  [DRY RUN — no changes written]" : "  COMPLETE");
  console.log("═══════════════════════════════════════════════════════");
  console.log(`  Suppliers:        ${newSuppliers.length} created, ${vendorNames.size - newSuppliers.length} existed`);
  console.log(`  Ingredients:      ${toCreate.length} created, ${toUpdate.length} updated`);
  console.log(`  IngredientPacks:  ${packsToCreate.length} created, ${packsSkippedExisting} existed`);
  console.log("═══════════════════════════════════════════════════════\n");
}

main()
  .catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
