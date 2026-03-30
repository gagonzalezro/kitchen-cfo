// src/services/imports/preview-import.ts
// Shared preflight validation for bulk import endpoints.

import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  detectImportType,
  mapInventoryRows,
  mapMenuItemRows,
  mapMenuProfitRows,
  mapSubRecipeRows,
  mapSupplierRows,
  parseImportFile,
  type FileFormat,
  type ImportType,
} from "@/lib/parse-file";
import {
  InventoryJsonSchema,
  MarketManItemJsonSchema,
  MenuItemsJsonSchema,
  SubRecipesJsonSchema,
  SuppliersJsonSchema,
} from "@/validators/importJson";

export interface ImportPreviewResult {
  type: ImportType;
  detectedType?: ImportType;
  format: FileFormat;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  filteredNoPosCode?: number;
  archivedCount?: number;
  ingredientsLinked?: number;
  ingredientsAutoCreated?: number;
  posItemsLinked?: number;
  suppliersCreated?: number;
  suppliersUpdated?: number;
}

function parseJsonText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Invalid JSON text");
  }
}

async function previewInventoryImport(
  restaurantId: string,
  fileName: string,
  buffer: ArrayBuffer,
): Promise<ImportPreviewResult> {
  const result = parseImportFile(
    fileName,
    buffer,
    (raw) => {
      const parsed = InventoryJsonSchema.safeParse(raw);
      if (!parsed.success) return null;
      return parsed.data.ItemData.Lines.map((line) => ({
        name: line.Name.trim(),
      }));
    },
    mapInventoryRows,
  );

  if (result.items.length === 0) {
    throw new Error("No items found in file");
  }

  const existingNames = new Set(
    (
      await prisma.ingredient.findMany({
        where: { restaurantId },
        select: { name: true },
      })
    ).map((ingredient) => ingredient.name),
  );

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of result.items) {
    if (!item.name) {
      skipped++;
      continue;
    }

    if (existingNames.has(item.name)) {
      updated++;
    } else {
      existingNames.add(item.name);
      created++;
    }
  }

  return {
    type: "inventory",
    format: result.format,
    total: result.total,
    created,
    updated,
    skipped,
  };
}

async function previewMenuItemsImport(
  restaurantId: string,
  fileName: string,
  buffer: ArrayBuffer,
): Promise<ImportPreviewResult> {
  const result = parseImportFile(
    fileName,
    buffer,
    (raw) => {
      const parsed = MenuItemsJsonSchema.safeParse(raw);
      if (!parsed.success) return null;
      return parsed.data.MenuItems.filter(
        (item) => item.POSCodes && item.POSCodes.trim() !== "",
      ).map((item) => ({
        name: item.Name.trim(),
        posCode: item.POSCodes!.trim(),
      }));
    },
    mapMenuItemRows,
  );

  if (result.items.length === 0) {
    throw new Error("No items with valid POS codes found in file");
  }

  const existingCodes = new Set(
    (
      await prisma.posItem.findMany({
        where: { restaurantId },
        select: { posCode: true },
      })
    ).map((posItem) => posItem.posCode),
  );

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of result.items) {
    if (!item.name) {
      skipped++;
      continue;
    }

    if (existingCodes.has(item.posCode)) {
      updated++;
    } else {
      existingCodes.add(item.posCode);
      created++;
    }
  }

  return {
    type: "menuitems",
    format: result.format,
    total: result.total,
    created,
    updated,
    skipped,
    filteredNoPosCode: result.total - result.items.length,
  };
}

async function previewSubRecipesImport(
  restaurantId: string,
  fileName: string,
  buffer: ArrayBuffer,
): Promise<ImportPreviewResult> {
  const result = parseImportFile(
    fileName,
    buffer,
    (raw) => {
      const parsed = SubRecipesJsonSchema.safeParse(raw);
      if (!parsed.success) return null;
      return parsed.data.ItemData.Lines.map((line) => ({
        name: line.Name.trim(),
      }));
    },
    mapSubRecipeRows,
  );

  if (result.items.length === 0) {
    throw new Error("No recipes found in file");
  }

  const existingNames = new Set(
    (
      await prisma.recipe.findMany({
        where: { restaurantId },
        select: { name: true },
      })
    ).map((recipe) => recipe.name),
  );

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of result.items) {
    if (!item.name) {
      skipped++;
      continue;
    }

    if (existingNames.has(item.name)) {
      updated++;
    } else {
      existingNames.add(item.name);
      created++;
    }
  }

  return {
    type: "subrecipes",
    format: result.format,
    total: result.total,
    created,
    updated,
    skipped,
  };
}

async function previewSuppliersImport(
  restaurantId: string,
  fileName: string,
  buffer: ArrayBuffer,
): Promise<ImportPreviewResult> {
  const result = parseImportFile(
    fileName,
    buffer,
    (raw) => {
      const parsed = SuppliersJsonSchema.safeParse(raw);
      if (!parsed.success) return null;
      return parsed.data.filter((supplier) => String(supplier.ID).trim() !== "").map(
        (supplier) => ({ name: supplier.Name.trim() }),
      );
    },
    mapSupplierRows,
  );

  if (result.items.length === 0) {
    throw new Error("No suppliers found in file");
  }

  const existingNames = new Set(
    (
      await prisma.supplier.findMany({
        where: { restaurantId },
        select: { name: true },
      })
    ).map((supplier) => supplier.name),
  );

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const item of result.items) {
    if (!item.name) {
      skipped++;
      continue;
    }

    if (existingNames.has(item.name)) {
      updated++;
    } else {
      existingNames.add(item.name);
      created++;
    }
  }

  return {
    type: "suppliers",
    format: result.format,
    total: result.total,
    created,
    updated,
    skipped,
  };
}

async function previewMarketManImport(
  restaurantId: string,
  raw: unknown,
): Promise<ImportPreviewResult> {
  const items = Array.isArray(raw) ? raw : [raw];
  const parsed = z.array(MarketManItemJsonSchema).safeParse(items);

  if (!parsed.success) {
    throw new Error("Validation failed");
  }

  const recipeNames = new Set(
    (
      await prisma.recipe.findMany({
        where: { restaurantId },
        select: { name: true },
      })
    ).map((recipe) => recipe.name),
  );
  const ingredientNames = new Set(
    (
      await prisma.ingredient.findMany({
        where: { restaurantId },
        select: { name: true },
      })
    ).map((ingredient) => ingredient.name),
  );

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let ingredientsLinked = 0;
  let ingredientsAutoCreated = 0;
  let posItemsLinked = 0;

  for (const itemData of parsed.data) {
    const item = itemData.Item;
    const name = item.Name.trim();

    if (!name) {
      skipped++;
      continue;
    }

    if (item.IsProduction) {
      if (recipeNames.has(name)) {
        updated++;
      } else {
        recipeNames.add(name);
        created++;
      }

      ingredientsLinked += item.SubItems.length;

      for (const subItem of item.SubItems) {
        const ingredientName = subItem.Name.trim();
        if (!ingredientName) continue;
        if (!ingredientNames.has(ingredientName)) {
          ingredientNames.add(ingredientName);
          ingredientsAutoCreated++;
        }
      }

      if (item.IsSale && item.POSCodes && !item.IsArchived) {
        const separator = item.POSSeparator ?? "|";
        posItemsLinked += item.POSCodes.split(separator)
          .map((code) => code.trim())
          .filter(Boolean).length;
      }

      continue;
    }

    if (ingredientNames.has(name)) {
      updated++;
    } else {
      ingredientNames.add(name);
      created++;
    }
  }

  return {
    type: "mmitem",
    format: "json",
    total: parsed.data.length,
    created,
    updated,
    skipped,
    ingredientsLinked,
    ingredientsAutoCreated,
    posItemsLinked,
  };
}

async function previewMenuProfitImport(
  restaurantId: string,
  fileName: string,
  buffer: ArrayBuffer,
): Promise<ImportPreviewResult> {
  const result = parseImportFile(fileName, buffer, () => null, mapMenuProfitRows);

  if (result.items.length === 0) {
    throw new Error("No menu items found in file");
  }

  const existingCodes = new Set(
    (
      await prisma.posItem.findMany({
        where: { restaurantId },
        select: { posCode: true },
      })
    ).map((posItem) => posItem.posCode),
  );

  let created = 0;
  let updated = 0;
  let archivedCount = 0;

  for (const item of result.items) {
    if (item.isArchived) archivedCount++;

    const codes = item.dishNumber
      .split("|")
      .map((code) => code.trim())
      .filter(Boolean);

    for (const code of codes) {
      if (existingCodes.has(code)) {
        updated++;
      } else {
        existingCodes.add(code);
        created++;
      }
    }
  }

  if (created + updated === 0) {
    throw new Error("No items with POS codes found");
  }

  return {
    type: "menuprofit",
    format: result.format,
    total: result.total,
    created,
    updated,
    skipped: 0,
    archivedCount,
  };
}

export async function previewImport(params: {
  brandId: string;
  type?: ImportType | null;
  fileName?: string;
  buffer?: ArrayBuffer;
  text?: string;
}): Promise<ImportPreviewResult> {
  const { brandId, type, fileName, buffer, text } = params;

  if (text) {
    const raw = parseJsonText(text);
    const detectedType = detectImportType(raw);

    if (!detectedType) {
      throw new Error("Could not detect import type from JSON structure");
    }

    if (detectedType === "sales") {
      throw new Error("Este archivo contiene datos de ventas del POS. Usa la sección Sales para importar ventas.");
    }

    const jsonBuffer = new TextEncoder().encode(text).buffer as ArrayBuffer;
    const preview =
      detectedType === "mmitem"
        ? await previewMarketManImport(brandId, raw)
        : detectedType === "inventory"
          ? await previewInventoryImport(brandId, "paste.json", jsonBuffer)
          : detectedType === "menuitems"
            ? await previewMenuItemsImport(brandId, "paste.json", jsonBuffer)
            : detectedType === "subrecipes"
              ? await previewSubRecipesImport(brandId, "paste.json", jsonBuffer)
              : detectedType === "suppliers"
                ? await previewSuppliersImport(brandId, "paste.json", jsonBuffer)
                : await previewMenuProfitImport(brandId, "paste.json", jsonBuffer);

    const obj = raw as Record<string, unknown>;
    if (
      detectedType !== "suppliers" &&
      obj &&
      typeof obj === "object" &&
      Array.isArray(obj.Vendors) &&
      obj.Vendors.length > 0
    ) {
      const supplierPreview = await previewSuppliersImport(
        brandId,
        "paste.json",
        jsonBuffer,
      );
      preview.suppliersCreated = supplierPreview.created;
      preview.suppliersUpdated = supplierPreview.updated;
    }

    return { ...preview, detectedType };
  }

  if (!type || !fileName || !buffer) {
    throw new Error("A file and import type are required");
  }

  switch (type) {
    case "inventory":
      return previewInventoryImport(brandId, fileName, buffer);
    case "menuitems":
      return previewMenuItemsImport(brandId, fileName, buffer);
    case "subrecipes":
      return previewSubRecipesImport(brandId, fileName, buffer);
    case "suppliers":
      return previewSuppliersImport(brandId, fileName, buffer);
    case "mmitem":
      return previewMarketManImport(brandId, parseJsonText(new TextDecoder().decode(buffer)));
    case "menuprofit":
      return previewMenuProfitImport(brandId, fileName, buffer);
    case "sales":
      throw new Error("Este archivo contiene datos de ventas del POS. Usa la sección Sales para importar ventas.");
  }
}
