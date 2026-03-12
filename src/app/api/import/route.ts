// src/app/api/import/route.ts
// POST /api/import — bulk import inventory items, menu items, or sub-recipes
// from POS system JSON exports. Upserts by natural key using batch operations.

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import {
  InventoryJsonSchema,
  MenuItemsJsonSchema,
  SubRecipesJsonSchema,
  SuppliersJsonSchema,
  MarketManItemJsonSchema,
  mapUnit,
  buildConversions,
} from "@/validators/importJson";
import { Unit } from "@prisma/client";

type ImportType = "inventory" | "menuitems" | "subrecipes" | "suppliers" | "mmitem";

const VALID_TYPES = new Set<ImportType>(["inventory", "menuitems", "subrecipes", "suppliers", "mmitem"]);

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const type = formData.get("type") as string | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }
    if (!type || !VALID_TYPES.has(type as ImportType)) {
      return NextResponse.json(
        { error: "Invalid type. Must be: inventory, menuitems, subrecipes, or suppliers" },
        { status: 400 }
      );
    }

    let raw: unknown;
    try {
      const text = await file.text();
      raw = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "Invalid JSON file" }, { status: 400 });
    }

    switch (type as ImportType) {
      case "inventory":
        return importInventory(raw, restaurantId);
      case "menuitems":
        return importMenuItems(raw, restaurantId);
      case "subrecipes":
        return importSubRecipes(raw, restaurantId);
      case "suppliers":
        return importSuppliers(raw, restaurantId);
      case "mmitem":
        return importMarketManItem(raw, restaurantId);
    }
  } catch (error) {
    return handleTenantError(error);
  }
}

// ── Inventory Items → Ingredient (batch) ──

async function importInventory(raw: unknown, restaurantId: string) {
  const parsed = InventoryJsonSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const lines = parsed.data.ItemData.Lines;

  // 1. Fetch all existing ingredients for this restaurant in one query
  const existing = await prisma.ingredient.findMany({
    where: { restaurantId },
    select: { id: true, name: true },
  });
  const existingMap = new Map(existing.map((i) => [i.name, i.id]));

  // 2. Separate into create vs update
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
    baseUnit: Unit;
    currentPriceAP: number;
  }> = [];
  let skipped = 0;

  for (const line of lines) {
    const name = line.Name.trim();
    if (!name) { skipped++; continue; }
    const baseUnit = mapUnit(line.ItemMeasureTypeName);
    const existingId = existingMap.get(name);

    if (existingId) {
      toUpdate.push({ id: existingId, baseUnit, currentPriceAP: line.BOMPrice });
    } else {
      toCreate.push({
        restaurantId,
        name,
        baseUnit,
        currentPriceAP: line.BOMPrice,
        defaultYieldPct: 100,
        isActive: true,
      });
    }
  }

  // 3. Bulk create new items
  if (toCreate.length > 0) {
    await prisma.ingredient.createMany({ data: toCreate, skipDuplicates: true });
  }

  // 4. Batch updates (parallel, chunked to avoid overwhelming Neon)
  const now = new Date();
  const CHUNK = 50;
  for (let i = 0; i < toUpdate.length; i += CHUNK) {
    const chunk = toUpdate.slice(i, i + CHUNK);
    await Promise.all(
      chunk.map((u) =>
        prisma.ingredient.update({
          where: { id: u.id },
          data: {
            currentPriceAP: u.currentPriceAP,
            baseUnit: u.baseUnit,
            priceUpdatedAt: now,
          },
        })
      )
    );
  }

  return NextResponse.json(
    {
      type: "inventory",
      total: lines.length,
      created: toCreate.length,
      updated: toUpdate.length,
      skipped,
    },
    { status: 201 }
  );
}

// ── Menu Items → PosItem (batch) ──

async function importMenuItems(raw: unknown, restaurantId: string) {
  const parsed = MenuItemsJsonSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  // Only import items with a POS code
  const items = parsed.data.MenuItems.filter(
    (m) => m.POSCodes && m.POSCodes.trim() !== ""
  );
  const withoutPosCode = parsed.data.MenuItems.length - items.length;

  // 1. Fetch all existing PosItems for this restaurant in one query
  const existing = await prisma.posItem.findMany({
    where: { restaurantId },
    select: { id: true, posCode: true },
  });
  const existingMap = new Map(existing.map((p) => [p.posCode, p.id]));

  // 2. Separate into create vs update
  const toCreate: Array<{
    restaurantId: string;
    posCode: string;
    name: string;
    currentPrice: number;
  }> = [];
  const toUpdate: Array<{
    id: string;
    name: string;
    currentPrice: number;
  }> = [];
  let skipped = 0;

  for (const item of items) {
    const posCode = item.POSCodes!.trim();
    const name = item.Name.trim();
    if (!name) { skipped++; continue; }
    const existingId = existingMap.get(posCode);

    if (existingId) {
      toUpdate.push({ id: existingId, name, currentPrice: item.SalePriceWithVAT });
    } else {
      toCreate.push({
        restaurantId,
        posCode,
        name,
        currentPrice: item.SalePriceWithVAT,
      });
    }
  }

  // 3. Bulk create new items
  if (toCreate.length > 0) {
    await prisma.posItem.createMany({ data: toCreate, skipDuplicates: true });
  }

  // 4. Batch updates (parallel, chunked)
  const CHUNK = 50;
  for (let i = 0; i < toUpdate.length; i += CHUNK) {
    const chunk = toUpdate.slice(i, i + CHUNK);
    await Promise.all(
      chunk.map((u) =>
        prisma.posItem.update({
          where: { id: u.id },
          data: { name: u.name, currentPrice: u.currentPrice },
        })
      )
    );
  }

  return NextResponse.json(
    {
      type: "menuitems",
      total: parsed.data.MenuItems.length,
      created: toCreate.length,
      updated: toUpdate.length,
      skipped,
      filteredNoPosCode: withoutPosCode,
    },
    { status: 201 }
  );
}

// ── Sub-Recipes → Recipe (batch) ──

async function importSubRecipes(raw: unknown, restaurantId: string) {
  const parsed = SubRecipesJsonSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const lines = parsed.data.ItemData.Lines;

  // 1. Fetch all existing recipes for this restaurant in one query
  const existing = await prisma.recipe.findMany({
    where: { restaurantId },
    select: { id: true, name: true },
  });
  const existingMap = new Map(existing.map((r) => [r.name, r.id]));

  // 2. Separate into create vs update
  const toCreate: Array<{
    restaurantId: string;
    name: string;
    yieldServings: number;
    isActive: boolean;
  }> = [];
  const toUpdate: Array<{
    id: string;
    yieldServings: number;
  }> = [];
  let skipped = 0;

  for (const line of lines) {
    const name = line.Name.trim();
    if (!name) { skipped++; continue; }
    const yieldServings = Math.max(1, Math.round(line.ProdQuantity ?? 1));
    const existingId = existingMap.get(name);

    if (existingId) {
      toUpdate.push({ id: existingId, yieldServings });
    } else {
      toCreate.push({ restaurantId, name, yieldServings, isActive: true });
    }
  }

  // 3. Bulk create new items
  if (toCreate.length > 0) {
    await prisma.recipe.createMany({ data: toCreate, skipDuplicates: true });
  }

  // 4. Batch updates (parallel, chunked)
  const CHUNK = 50;
  for (let i = 0; i < toUpdate.length; i += CHUNK) {
    const chunk = toUpdate.slice(i, i + CHUNK);
    await Promise.all(
      chunk.map((u) =>
        prisma.recipe.update({
          where: { id: u.id },
          data: { yieldServings: u.yieldServings },
        })
      )
    );
  }

  return NextResponse.json(
    {
      type: "subrecipes",
      total: lines.length,
      created: toCreate.length,
      updated: toUpdate.length,
      skipped,
    },
    { status: 201 }
  );
}

// ── Suppliers → Supplier (batch) ──

async function importSuppliers(raw: unknown, restaurantId: string) {
  const parsed = SuppliersJsonSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  // Filter out placeholder entries (empty ID = "All suppliers")
  const vendors = parsed.data.InitData.Vendors.filter(
    (v) => String(v.ID).trim() !== ""
  );

  // 1. Fetch all existing suppliers for this restaurant
  const existing = await prisma.supplier.findMany({
    where: { restaurantId },
    select: { id: true, name: true },
  });
  const existingMap = new Map(existing.map((s) => [s.name, s.id]));

  // 2. Separate into create vs skip (supplier has no updatable fields from POS)
  const toCreate: Array<{
    restaurantId: string;
    name: string;
  }> = [];
  let skipped = 0;
  let alreadyExist = 0;

  for (const vendor of vendors) {
    const name = vendor.Name.trim();
    if (!name) { skipped++; continue; }

    if (existingMap.has(name)) {
      alreadyExist++;
    } else {
      toCreate.push({ restaurantId, name });
    }
  }

  // 3. Bulk create new suppliers
  if (toCreate.length > 0) {
    await prisma.supplier.createMany({ data: toCreate, skipDuplicates: true });
  }

  return NextResponse.json(
    {
      type: "suppliers",
      total: vendors.length,
      created: toCreate.length,
      updated: alreadyExist,
      skipped,
    },
    { status: 201 }
  );
}

// ── MarketMan Item Detail → Ingredient (upsert single) ──

async function importMarketManItem(raw: unknown, restaurantId: string) {
  const parsed = MarketManItemJsonSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { Item, CountDefs } = parsed.data;
  const name = Item.Name.trim();
  const baseUnit = mapUnit(Item.ItemMeasureTypeName);
  const currentPriceAP = Item.LocalPrice ?? 0;
  const defaultYieldPct = Item.Loss != null ? Math.max(1, 100 - Item.Loss) : 100;
  const conversions = buildConversions(CountDefs);

  const existing = await prisma.ingredient.findFirst({
    where: { restaurantId, name },
    select: { id: true },
  });

  const now = new Date();
  if (existing) {
    await prisma.ingredient.update({
      where: { id: existing.id },
      data: {
        baseUnit,
        currentPriceAP,
        defaultYieldPct,
        conversions: conversions as object ?? null,
        priceUpdatedAt: now,
      },
    });
    return NextResponse.json(
      { type: "mmitem", total: 1, created: 0, updated: 1, skipped: 0 },
      { status: 201 }
    );
  }

  await prisma.ingredient.create({
    data: {
      restaurantId,
      name,
      baseUnit,
      currentPriceAP,
      defaultYieldPct,
      conversions: conversions as object ?? undefined,
      isActive: true,
    },
  });

  return NextResponse.json(
    { type: "mmitem", total: 1, created: 1, updated: 0, skipped: 0 },
    { status: 201 }
  );
}
