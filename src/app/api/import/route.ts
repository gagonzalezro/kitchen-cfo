// src/app/api/import/route.ts
// POST /api/import — bulk import inventory items, menu items, sub-recipes, or suppliers.
// Supports JSON, CSV, and XLSX for all bulk types. Upserts by natural key using batch operations.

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
  convertToBaseUnit,
  standardBaseUnit,
  buildConversions,
} from "@/validators/importJson";
import {
  parseImportFile,
  mapMenuItemRows,
  mapInventoryRows,
  mapSubRecipeRows,
  mapSupplierRows,
  mapMenuProfitRows,
  detectImportType,
} from "@/lib/parse-file";
import { Unit } from "@prisma/client";

type ImportType = "inventory" | "menuitems" | "subrecipes" | "suppliers" | "mmitem" | "menuprofit";

const VALID_TYPES = new Set<ImportType>(["inventory", "menuitems", "subrecipes", "suppliers", "mmitem", "menuprofit"]);

export async function POST(request: NextRequest) {
  try {
    const { restaurantId } = await requireTenantRestaurantId();

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const pastedText = formData.get("text") as string | null;
    const type = formData.get("type") as string | null;

    if (!file && !pastedText) {
      return NextResponse.json({ error: "No file or text provided" }, { status: 400 });
    }

    // ── Pasted JSON text: auto-detect type and route ──
    if (pastedText) {
      let raw: unknown;
      try {
        raw = JSON.parse(pastedText);
      } catch {
        return NextResponse.json({ error: "Invalid JSON text" }, { status: 400 });
      }

      const detected = detectImportType(raw);
      if (!detected) {
        return NextResponse.json(
          { error: "Could not detect import type from JSON structure" },
          { status: 400 }
        );
      }

      // Buffer reused across primary + optional secondary processing
      const buffer = new TextEncoder().encode(pastedText).buffer;

      let primaryRes: NextResponse;
      if (detected === "mmitem") {
        primaryRes = await importMarketManItem(raw, restaurantId);
      } else {
        switch (detected) {
          case "inventory":
            primaryRes = await importInventory("paste.json", buffer, restaurantId);
            break;
          case "menuitems":
            primaryRes = await importMenuItems("paste.json", buffer, restaurantId);
            break;
          case "subrecipes":
            primaryRes = await importSubRecipes("paste.json", buffer, restaurantId);
            break;
          case "suppliers":
            return importSuppliers("paste.json", buffer, restaurantId);
          case "menuprofit":
            primaryRes = await importMenuProfit("paste.json", buffer, restaurantId);
            break;
          default:
            return NextResponse.json({ error: "Unexpected import type" }, { status: 400 });
        }
      }

      // Secondary extraction: if the JSON also contains a Vendors array,
      // import those suppliers alongside the primary data
      const obj = raw as Record<string, unknown>;
      if (Array.isArray(obj.Vendors) && (obj.Vendors as unknown[]).length > 0) {
        try {
          const supRes = await importSuppliers("paste.json", buffer, restaurantId);
          const [primaryData, supData] = await Promise.all([
            primaryRes.json() as Promise<Record<string, unknown>>,
            supRes.json() as Promise<Record<string, unknown>>,
          ]);
          return NextResponse.json(
            {
              ...primaryData,
              suppliersCreated: supData.created ?? 0,
              suppliersUpdated: supData.updated ?? 0,
            },
            { status: 201 }
          );
        } catch {
          return primaryRes;
        }
      }

      return primaryRes;
    }

    // ── File upload flow ──
    if (!type || !VALID_TYPES.has(type as ImportType)) {
      return NextResponse.json(
        { error: "Invalid type. Must be: inventory, menuitems, subrecipes, suppliers, or mmitem" },
        { status: 400 }
      );
    }

    // mmitem is JSON-only (complex nested structure with CountDefs/CatalogItems)
    if ((type as ImportType) === "mmitem") {
      let raw: unknown;
      try {
        const text = await file!.text();
        raw = JSON.parse(text);
      } catch {
        return NextResponse.json({ error: "Invalid JSON file" }, { status: 400 });
      }
      return importMarketManItem(raw, restaurantId);
    }

    // All other types support JSON/CSV/XLSX
    const buffer = await file!.arrayBuffer();

    switch (type as ImportType) {
      case "inventory":
        return importInventory(file!.name, buffer, restaurantId);
      case "menuitems":
        return importMenuItems(file!.name, buffer, restaurantId);
      case "subrecipes":
        return importSubRecipes(file!.name, buffer, restaurantId);
      case "suppliers":
        return importSuppliers(file!.name, buffer, restaurantId);
      case "menuprofit":
        return importMenuProfit(file!.name, buffer, restaurantId);
    }
  } catch (error) {
    return handleTenantError(error);
  }
}

// ── Inventory Items → Ingredient (batch, multi-format) ──

async function importInventory(
  fileName: string,
  buffer: ArrayBuffer,
  restaurantId: string
) {
  let result;
  try {
    result = parseImportFile(
      fileName,
      buffer,
      (raw) => {
        const z = InventoryJsonSchema.safeParse(raw);
        if (!z.success) return null;
        return z.data.ItemData.Lines.map((line) => ({
          name: line.Name.trim(),
          unit: line.ItemMeasureTypeName,
          price: line.BOMPrice,
        }));
      },
      mapInventoryRows
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not parse file" },
      { status: 400 }
    );
  }

  if (result.items.length === 0) {
    return NextResponse.json({ error: "No items found in file" }, { status: 400 });
  }

  // Fetch existing ingredients
  const existing = await prisma.ingredient.findMany({
    where: { restaurantId },
    select: { id: true, name: true },
  });
  const existingMap = new Map(existing.map((i) => [i.name, i.id]));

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

  for (const item of result.items) {
    if (!item.name) { skipped++; continue; }
    const baseUnit = mapUnit(item.unit);
    const existingId = existingMap.get(item.name);

    if (existingId) {
      toUpdate.push({ id: existingId, baseUnit, currentPriceAP: item.price });
    } else {
      toCreate.push({
        restaurantId,
        name: item.name,
        baseUnit,
        currentPriceAP: item.price,
        defaultYieldPct: 100,
        isActive: true,
      });
    }
  }

  if (toCreate.length > 0) {
    await prisma.ingredient.createMany({ data: toCreate, skipDuplicates: true });
  }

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
      format: result.format,
      total: result.total,
      created: toCreate.length,
      updated: toUpdate.length,
      skipped,
    },
    { status: 201 }
  );
}

// ── Menu Items → PosItem (batch, multi-format) ──

async function importMenuItems(
  fileName: string,
  buffer: ArrayBuffer,
  restaurantId: string
) {
  let result;
  try {
    result = parseImportFile(
      fileName,
      buffer,
      (raw) => {
        const z = MenuItemsJsonSchema.safeParse(raw);
        if (!z.success) return null;
        return z.data.MenuItems.filter(
          (m) => m.POSCodes && m.POSCodes.trim() !== ""
        ).map((m) => ({
          name: m.Name.trim(),
          posCode: m.POSCodes!.trim(),
          currentPrice: m.SalePriceWithVAT,
          category: m.Category ?? undefined,
          foodCostAud: m.BOMPrice || undefined,
          foodCostPct: m.BOMPriceFC || undefined,
          isActive: m.IsMenuItemArchived != null ? !m.IsMenuItemArchived : undefined,
        }));
      },
      mapMenuItemRows
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not parse file" },
      { status: 400 }
    );
  }

  if (result.items.length === 0) {
    return NextResponse.json(
      { error: "No items with valid POS codes found in file" },
      { status: 400 }
    );
  }

  const filteredNoPosCode = result.total - result.items.length;

  // Fetch existing PosItems
  const existing = await prisma.posItem.findMany({
    where: { restaurantId },
    select: { id: true, posCode: true },
  });
  const existingMap = new Map(existing.map((p) => [p.posCode, p.id]));

  const toCreate: Array<{
    restaurantId: string;
    posCode: string;
    name: string;
    currentPrice: number;
    category: string | null;
    foodCostAud: number | null;
    foodCostPct: number | null;
    isActive: boolean;
  }> = [];
  const toUpdate: Array<{
    id: string;
    name: string;
    currentPrice: number;
    category: string | null;
    foodCostAud: number | null;
    foodCostPct: number | null;
    isActive: boolean;
  }> = [];
  let skipped = 0;

  for (const item of result.items) {
    if (!item.name) { skipped++; continue; }
    const existingId = existingMap.get(item.posCode);
    const category = item.category ?? null;
    const foodCostAud = item.foodCostAud ?? null;
    const foodCostPct = item.foodCostPct ?? null;
    const isActive = item.isActive ?? true;

    if (existingId) {
      toUpdate.push({ id: existingId, name: item.name, currentPrice: item.currentPrice, category, foodCostAud, foodCostPct, isActive });
    } else {
      toCreate.push({
        restaurantId,
        posCode: item.posCode,
        name: item.name,
        currentPrice: item.currentPrice,
        category,
        foodCostAud,
        foodCostPct,
        isActive,
      });
    }
  }

  if (toCreate.length > 0) {
    await prisma.posItem.createMany({ data: toCreate, skipDuplicates: true });
  }

  const CHUNK = 50;
  for (let i = 0; i < toUpdate.length; i += CHUNK) {
    const chunk = toUpdate.slice(i, i + CHUNK);
    await Promise.all(
      chunk.map((u) =>
        prisma.posItem.update({
          where: { id: u.id },
          data: { name: u.name, currentPrice: u.currentPrice, category: u.category, foodCostAud: u.foodCostAud, foodCostPct: u.foodCostPct, isActive: u.isActive },
        })
      )
    );
  }

  return NextResponse.json(
    {
      type: "menuitems",
      format: result.format,
      total: result.total,
      created: toCreate.length,
      updated: toUpdate.length,
      skipped,
      filteredNoPosCode,
    },
    { status: 201 }
  );
}

// ── Sub-Recipes → Recipe (batch, multi-format) ──

async function importSubRecipes(
  fileName: string,
  buffer: ArrayBuffer,
  restaurantId: string
) {
  let result;
  try {
    result = parseImportFile(
      fileName,
      buffer,
      (raw) => {
        const z = SubRecipesJsonSchema.safeParse(raw);
        if (!z.success) return null;
        return z.data.ItemData.Lines.map((line) => ({
          name: line.Name.trim(),
          yieldServings: Math.max(0.01, line.ProdQuantity ?? 1),
        }));
      },
      mapSubRecipeRows
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not parse file" },
      { status: 400 }
    );
  }

  if (result.items.length === 0) {
    return NextResponse.json({ error: "No recipes found in file" }, { status: 400 });
  }

  // Fetch existing recipes
  const existing = await prisma.recipe.findMany({
    where: { restaurantId },
    select: { id: true, name: true },
  });
  const existingMap = new Map(existing.map((r) => [r.name, r.id]));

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

  for (const item of result.items) {
    if (!item.name) { skipped++; continue; }
    const existingId = existingMap.get(item.name);

    if (existingId) {
      toUpdate.push({ id: existingId, yieldServings: item.yieldServings });
    } else {
      toCreate.push({
        restaurantId,
        name: item.name,
        yieldServings: item.yieldServings,
        isActive: true,
      });
    }
  }

  if (toCreate.length > 0) {
    await prisma.recipe.createMany({ data: toCreate, skipDuplicates: true });
  }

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
      format: result.format,
      total: result.total,
      created: toCreate.length,
      updated: toUpdate.length,
      skipped,
    },
    { status: 201 }
  );
}

// ── Suppliers → Supplier (batch, multi-format) ──

async function importSuppliers(
  fileName: string,
  buffer: ArrayBuffer,
  restaurantId: string
) {
  let result;
  try {
    result = parseImportFile(
      fileName,
      buffer,
      (raw) => {
        const z = SuppliersJsonSchema.safeParse(raw);
        if (!z.success) return null;
        // z.data is VendorLine[] after the union transform
        return z.data.filter(
          (v) => String(v.ID).trim() !== ""
        ).map((v) => ({ name: v.Name.trim() }));
      },
      mapSupplierRows
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not parse file" },
      { status: 400 }
    );
  }

  if (result.items.length === 0) {
    return NextResponse.json({ error: "No suppliers found in file" }, { status: 400 });
  }

  // Fetch existing suppliers
  const existing = await prisma.supplier.findMany({
    where: { restaurantId },
    select: { id: true, name: true },
  });
  const existingMap = new Map(existing.map((s) => [s.name, s.id]));

  const toCreate: Array<{
    restaurantId: string;
    name: string;
  }> = [];
  let skipped = 0;
  let alreadyExist = 0;

  for (const item of result.items) {
    if (!item.name) { skipped++; continue; }

    if (existingMap.has(item.name)) {
      alreadyExist++;
    } else {
      toCreate.push({ restaurantId, name: item.name });
    }
  }

  if (toCreate.length > 0) {
    await prisma.supplier.createMany({ data: toCreate, skipDuplicates: true });
  }

  return NextResponse.json(
    {
      type: "suppliers",
      format: result.format,
      total: result.total,
      created: toCreate.length,
      updated: alreadyExist,
      skipped,
    },
    { status: 201 }
  );
}

// ── MarketMan Item Detail → Ingredient OR Recipe (upsert single, JSON-only) ──

async function importMarketManItem(raw: unknown, restaurantId: string) {
  const parsed = MarketManItemJsonSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { Item, CountDefs } = parsed.data;

  // Sub-recipe or Menu Item with production → create/update Recipe + RecipeIngredient lines
  if (Item.IsProduction) {
    return importMarketManSubRecipe(Item, restaurantId);
  }

  // Inventory item → create/update Ingredient
  const name = Item.Name.trim();
  const baseUnit = mapUnit(Item.ItemMeasureTypeName);
  const currentPriceAP = Item.LocalPrice ?? 0;
  const defaultYieldPct = Item.Loss != null ? Math.max(1, 100 - Item.Loss) : 100;
  const conversions = buildConversions(CountDefs, Item.CatalogItems);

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

// ── MarketMan Sub-Recipe Detail → Recipe + RecipeIngredient ──

async function importMarketManSubRecipe(
  item: {
    Name: string;
    ProdQuantity?: number | null;
    IsSale?: boolean | null;
    IsArchived?: boolean | null;
    POSCodes?: string | null;
    POSSeparator?: string | null;
    SalePriceWithoutVAT?: number | null;
    SubItems: Array<{ Name: string; UsageNet: number; Loss?: number | null; UOM: string; Price?: number | null }>;
  },
  restaurantId: string
) {
  const name = item.Name.trim();
  const yieldServings = Math.max(0.01, item.ProdQuantity ?? 1);

  // Upsert Recipe
  const existingRecipe = await prisma.recipe.findFirst({
    where: { restaurantId, name },
    select: { id: true },
  });

  let recipeId: string;
  let recipeCreated: boolean;

  if (existingRecipe) {
    await prisma.recipe.update({
      where: { id: existingRecipe.id },
      data: { yieldServings },
    });
    recipeId = existingRecipe.id;
    recipeCreated = false;
  } else {
    const recipe = await prisma.recipe.create({
      data: { restaurantId, name, yieldServings, isActive: true },
    });
    recipeId = recipe.id;
    recipeCreated = true;
  }

  let linkedCount = 0;
  let autoCreatedCount = 0;

  if (item.SubItems.length > 0) {
    const subItemNames = item.SubItems.map((s) => s.Name.trim());

    // Find existing ingredients
    const ingredients = await prisma.ingredient.findMany({
      where: { restaurantId, name: { in: subItemNames } },
      select: { id: true, name: true, baseUnit: true },
    });
    const ingredientMap = new Map(
      ingredients.map((i) => [i.name, { id: i.id, baseUnit: i.baseUnit as Unit }])
    );

    // Auto-create missing ingredients from SubItem data
    const missing = item.SubItems.filter((s) => !ingredientMap.has(s.Name.trim()));
    if (missing.length > 0) {
      const toCreate = missing.map((s) => ({
        restaurantId,
        name: s.Name.trim(),
        baseUnit: standardBaseUnit(s.UOM),
        currentPriceAP: s.Price ?? 0,
        defaultYieldPct: s.Loss != null ? Math.max(1, 100 - s.Loss) : 100,
        isActive: true,
      }));
      await prisma.ingredient.createMany({ data: toCreate, skipDuplicates: true });
      autoCreatedCount = toCreate.length;

      // Re-fetch to get IDs of newly created ingredients
      const newIngredients = await prisma.ingredient.findMany({
        where: { restaurantId, name: { in: missing.map((s) => s.Name.trim()) } },
        select: { id: true, name: true, baseUnit: true },
      });
      for (const i of newIngredients) {
        ingredientMap.set(i.name, { id: i.id, baseUnit: i.baseUnit as Unit });
      }
    }

    // Replace recipe ingredient lines
    await prisma.recipeIngredient.deleteMany({ where: { recipeId } });

    const lines: Array<{
      recipeId: string;
      ingredientId: string;
      quantityEP: number;
      yieldPctOverride: number | null;
    }> = [];

    for (const sub of item.SubItems) {
      const ingredient = ingredientMap.get(sub.Name.trim());
      if (!ingredient) continue;
      const quantityEP = convertToBaseUnit(sub.UsageNet, sub.UOM, ingredient.baseUnit);
      const yieldPctOverride = sub.Loss != null ? Math.max(1, 100 - sub.Loss) : null;
      lines.push({ recipeId, ingredientId: ingredient.id, quantityEP, yieldPctOverride });
      linkedCount++;
    }

    if (lines.length > 0) {
      await prisma.recipeIngredient.createMany({ data: lines, skipDuplicates: true });
    }
  }

  // If this is a saleable menu item with POS codes, upsert PosItem(s) and link to Recipe
  let posItemsLinked = 0;
  if (item.IsSale && item.POSCodes && !item.IsArchived) {
    const separator = item.POSSeparator ?? "|";
    const codes = item.POSCodes.split(separator).map((c) => c.trim()).filter(Boolean);
    const price = item.SalePriceWithoutVAT ?? 0;
    const recipeName = item.Name.trim();

    for (const code of codes) {
      const posItem = await prisma.posItem.upsert({
        where: { restaurantId_posCode: { restaurantId, posCode: code } },
        create: { restaurantId, posCode: code, name: recipeName, currentPrice: price },
        update: { name: recipeName, currentPrice: price },
      });

      await prisma.posItemRecipe.upsert({
        where: { posItemId_recipeId: { posItemId: posItem.id, recipeId } },
        create: { posItemId: posItem.id, recipeId, recipeFactor: 1.0 },
        update: {},
      });

      posItemsLinked++;
    }
  }

  return NextResponse.json(
    {
      type: "mmitem",
      subtype: item.IsSale ? "menu-item" : "sub-recipe",
      total: 1,
      created: recipeCreated ? 1 : 0,
      updated: recipeCreated ? 0 : 1,
      skipped: 0,
      ingredientsLinked: linkedCount,
      ingredientsAutoCreated: autoCreatedCount,
      posItemsLinked,
    },
    { status: 201 }
  );
}

// ── Menu Profit Report → PosItem (MarketMan menu-profit.json) ──
// Expands pipe-separated DishNumbers into individual PosItem rows.
// One PosItem per code — all codes for the same dish share the name and price.

async function importMenuProfit(
  fileName: string,
  buffer: ArrayBuffer,
  restaurantId: string
) {
  let result;
  try {
    result = parseImportFile(
      fileName,
      buffer,
      () => null, // no Zod strict path — fall through to column mapper
      mapMenuProfitRows
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not parse file" },
      { status: 400 }
    );
  }

  if (result.items.length === 0) {
    return NextResponse.json(
      { error: "No menu items found in file" },
      { status: 400 }
    );
  }

  // Expand pipe-separated codes: "2313 | 2349" → ["2313", "2349"]
  const expanded: Array<{ posCode: string; name: string; currentPrice: number; category: string | null; foodCostAud: number | null; foodCostPct: number | null; isActive: boolean }> = [];
  let archivedCount = 0;

  for (const item of result.items) {
    if (item.isArchived) archivedCount++;
    const codes = item.dishNumber
      .split("|")
      .map((c) => c.trim())
      .filter(Boolean);
    for (const code of codes) {
      expanded.push({
        posCode: code,
        name: item.name,
        currentPrice: item.currentPrice,
        category: item.category ?? null,
        foodCostAud: item.foodCostAud ?? null,
        foodCostPct: item.foodCostPct ?? null,
        isActive: !item.isArchived,
      });
    }
  }

  if (expanded.length === 0) {
    return NextResponse.json(
      { error: "No items with POS codes found" },
      { status: 400 }
    );
  }

  // Fetch existing PosItems to split create vs update
  const existing = await prisma.posItem.findMany({
    where: { restaurantId },
    select: { id: true, posCode: true },
  });
  const existingMap = new Map(existing.map((p) => [p.posCode, p.id]));

  const toCreate: Array<{
    restaurantId: string;
    posCode: string;
    name: string;
    currentPrice: number;
    category: string | null;
    foodCostAud: number | null;
    foodCostPct: number | null;
    isActive: boolean;
  }> = [];
  const toUpdate: Array<{ id: string; name: string; currentPrice: number; category: string | null; foodCostAud: number | null; foodCostPct: number | null; isActive: boolean }> = [];

  for (const item of expanded) {
    const existingId = existingMap.get(item.posCode);
    if (existingId) {
      toUpdate.push({ id: existingId, name: item.name, currentPrice: item.currentPrice, category: item.category, foodCostAud: item.foodCostAud, foodCostPct: item.foodCostPct, isActive: item.isActive });
    } else {
      toCreate.push({ restaurantId, posCode: item.posCode, name: item.name, currentPrice: item.currentPrice, category: item.category, foodCostAud: item.foodCostAud, foodCostPct: item.foodCostPct, isActive: item.isActive });
    }
  }

  if (toCreate.length > 0) {
    await prisma.posItem.createMany({ data: toCreate, skipDuplicates: true });
  }

  const CHUNK = 50;
  for (let i = 0; i < toUpdate.length; i += CHUNK) {
    const chunk = toUpdate.slice(i, i + CHUNK);
    await Promise.all(
      chunk.map((u) =>
        prisma.posItem.update({
          where: { id: u.id },
          data: { name: u.name, currentPrice: u.currentPrice, category: u.category, foodCostAud: u.foodCostAud, foodCostPct: u.foodCostPct, isActive: u.isActive },
        })
      )
    );
  }

  return NextResponse.json(
    {
      type: "menuprofit",
      format: result.format,
      total: result.total,
      created: toCreate.length,
      updated: toUpdate.length,
      skipped: 0,
      archivedCount,
    },
    { status: 201 }
  );
}
