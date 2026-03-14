// src/validators/importJson.ts
// Zod schemas for bulk-importing inventory items, menu items, and sub-recipes
// from POS system JSON exports.

import { z } from "zod";

// ── Unit mapping (POS export → Prisma Unit enum) ──

const UNIT_MAP: Record<string, string> = {
  kg: "KG",
  g: "G",
  gr: "G",
  l: "L",
  ml: "ML",
  ea: "EACH",
};

export function mapUnit(raw: string): "KG" | "G" | "L" | "ML" | "EACH" {
  const mapped = UNIT_MAP[raw.toLowerCase()] as "KG" | "G" | "L" | "ML" | "EACH" | undefined;
  return mapped ?? "EACH";
}

/**
 * Convert a quantity from a MarketMan UOM (gr, Kg, ml, L, EA) to a Prisma Unit (KG, G, L, ML, EACH).
 * Returns the converted quantity. Falls back to raw quantity if units are incompatible.
 */
// Conversion factors: [fromUOM-lowercase][toUnit] → multiply by this factor
const UOM_FACTORS: Record<string, Record<string, number>> = {
  gr:   { KG: 0.001, G: 1 },
  g:    { KG: 0.001, G: 1 },
  kg:   { KG: 1, G: 1000 },
  ml:   { L: 0.001, ML: 1 },
  l:    { L: 1, ML: 1000 },
  ea:   { EACH: 1 },
};

/** Map UOM to standard base unit for auto-creating ingredients (weight→KG, volume→L, count→EACH). */
export function standardBaseUnit(uom: string): "KG" | "G" | "L" | "ML" | "EACH" {
  const lower = uom.toLowerCase();
  if (lower === "gr" || lower === "g" || lower === "kg") return "KG";
  if (lower === "ml" || lower === "l") return "L";
  return "EACH";
}

export function convertToBaseUnit(
  quantity: number,
  fromUOM: string,
  toUnit: "KG" | "G" | "L" | "ML" | "EACH"
): number {
  const factors = UOM_FACTORS[fromUOM.toLowerCase()];
  if (!factors) return quantity;
  const factor = factors[toUnit];
  if (factor == null) return quantity;
  return quantity * factor;
}

// Nullable number → defaults to 0 (POS exports have null for missing prices/quantities)
const numOrZero = z.number().nullable().optional().transform((v) => v ?? 0);

// ── Inventory Items (inv.json) ──

const InventoryLineSchema = z.object({
  ItemID: z.number(),
  Name: z.string().min(1),
  Category: z.string().nullable().optional(),
  BOMPrice: numOrZero,
  ItemMeasureTypeName: z.string().default("EA"),
  Supplier: z.string().nullable().optional(),
  FirstVendorName: z.string().nullable().optional(),
  IsForOrdering: z.boolean().optional(),
});

export const InventoryJsonSchema = z.object({
  ItemData: z.object({
    Lines: z.array(InventoryLineSchema).min(1, "No inventory items found"),
  }),
});

export type InventoryLine = z.infer<typeof InventoryLineSchema>;

// ── Menu Items (menitems-mod.json) ──

const MenuItemLineSchema = z.object({
  ItemID: z.number(),
  Name: z.string().min(1),
  POSCodes: z.string().nullable().optional(),
  BOMPrice: numOrZero,
  BOMPriceFC: numOrZero,
  SalePriceWithVAT: numOrZero,
  Category: z.string().nullable().optional(),
  IsSale: z.boolean().nullable().optional(),
  IsMenuItemArchived: z.boolean().nullable().optional(),
});

export const MenuItemsJsonSchema = z.object({
  MenuItems: z.array(MenuItemLineSchema).min(1, "No menu items found"),
});

export type MenuItemLine = z.infer<typeof MenuItemLineSchema>;

// ── Sub-Recipes (subrec.json) ──

const SubRecipeLineSchema = z.object({
  ItemID: z.number(),
  ParentID: z.number().nullable().optional(),
  Name: z.string().min(1),
  Category: z.string().nullable().optional(),
  BOMPrice: numOrZero,
  ItemMeasureTypeName: z.string().default("EA"),
  Type: z.string().nullable().optional(),
  ProdQuantity: z.number().nullable().optional(),
  IsProduction: z.boolean().nullable().optional(),
  IsVisible: z.boolean().nullable().optional(),
});

export const SubRecipesJsonSchema = z.object({
  ItemData: z.object({
    Lines: z.array(SubRecipeLineSchema).min(1, "No sub-recipes found"),
  }),
});

export type SubRecipeLine = z.infer<typeof SubRecipeLineSchema>;

// ── Suppliers (two formats supported) ──
// Format A: { InitData: { Vendors: [...] } }  — POS orders export
// Format B: { Vendors: [...], Categories: [...], ... } — MarketMan setup/init JSON

const VendorLineSchema = z.looseObject({
  ID: z.union([z.string(), z.number()]),
  Name: z.string().min(1),
});

const VendorsArraySchema = z.array(VendorLineSchema).min(1, "No suppliers found");

export const SuppliersJsonSchema = z.union([
  z.object({ InitData: z.object({ Vendors: VendorsArraySchema }) })
    .transform((d) => d.InitData.Vendors),
  z.looseObject({ Vendors: VendorsArraySchema })
    .transform((d) => d.Vendors),
]);

export type VendorLine = z.infer<typeof VendorLineSchema>;

// ── MarketMan Item Detail (single item JSON export — ingredient OR sub-recipe) ──

const MMCountDefSchema = z.object({
  Text: z.string(),
  Units: z.number(),
  PackNickname: z.string().nullable().optional(),
  UOMOnHandConversionRatio: z.number().nullable().optional(),
}).strip();

const MMCatalogItemSchema = z.object({
  Name: z.string(),
  ItemUnits: z.number().default(1),
  IsDeleted: z.boolean().default(false),
}).strip();

const MMSubItemSchema = z.object({
  Name: z.string().min(1),
  UsageNet: z.number(),
  Loss: z.number().nullable().optional(),
  UOM: z.string().default("Ea"),
  Price: z.number().nullable().optional(),
}).strip();

export const MarketManItemJsonSchema = z.object({
  Item: z.object({
    ID: z.number(),
    Name: z.string().min(1),
    ItemMeasureTypeName: z.string().default("Ea"),
    LocalPrice: z.number().nullable().optional(),
    Loss: z.number().nullable().optional(),
    IsProduction: z.boolean().nullable().optional(),
    IsSale: z.boolean().nullable().optional(),
    IsArchived: z.boolean().nullable().optional(),
    ProdQuantity: z.number().nullable().optional(),
    POSCodes: z.string().nullable().optional(),
    POSSeparator: z.string().nullable().optional(),
    SalePriceWithoutVAT: z.number().nullable().optional(),
    SubItems: z.array(MMSubItemSchema).default([]),
    CatalogItems: z.array(MMCatalogItemSchema).default([]),
  }).strip(),
  CountDefs: z.array(MMCountDefSchema).default([]),
}).strip();

export type MarketManItemJson = z.infer<typeof MarketManItemJsonSchema>;

/**
 * Build Ingredient.conversions from MarketMan CountDefs.
 *
 * Two kinds of conversions are extracted:
 * 1. Pack conversions (Units > 1): 1 pack = Units base units.
 *    Key = PackNickname ?? first word of Text (e.g. "box" → 9 KG).
 * 2. Cross-unit conversions (Units ≤ 1, UOMOnHandConversionRatio ≠ 1):
 *    1 invoice-unit = ratio base units (e.g. "kg" → 0.666 EACH for pineapples).
 *    Key = first word of Text, value = UOMOnHandConversionRatio.
 *
 * Returns null if no conversions found.
 */
export function buildConversions(
  countDefs: Array<{ Text: string; Units: number; PackNickname?: string | null; UOMOnHandConversionRatio?: number | null }>,
  catalogItems?: Array<{ Name: string; ItemUnits: number; IsDeleted?: boolean }>,
): Record<string, number> | null {
  const result: Record<string, number> = {};

  // 1. CountDefs → pack/cross-unit conversions
  for (const def of countDefs) {
    if (def.Units > 1) {
      // Pack conversion: use UOMOnHandConversionRatio (true base-unit total) if available.
      // e.g. "Case (6 × 2 L)" has Units=2 but UOMOnHandConversionRatio=12 (6×2).
      const raw = def.PackNickname?.trim() || def.Text.split(" ")[0];
      const key = raw?.toLowerCase();
      if (key) result[key] = def.UOMOnHandConversionRatio ?? def.Units;
    } else if (
      def.UOMOnHandConversionRatio != null &&
      def.UOMOnHandConversionRatio > 0 &&
      def.UOMOnHandConversionRatio !== 1.0
    ) {
      // Cross-unit conversion: 1 invoice-unit = ratio base units (e.g. 1 KG = 0.666 EACH)
      const key = def.Text.split(" ")[0].toLowerCase();
      if (key) result[key] = def.UOMOnHandConversionRatio;
    }
  }

  // 2. CatalogItems → vendor product names as conversion keys (for matcher Tier 1.5).
  // When an invoice says "Lime Bulk", the matcher finds ingredient "Limes" via this key.
  if (catalogItems) {
    for (const item of catalogItems) {
      if (item.IsDeleted) continue;
      const name = item.Name?.trim();
      if (!name || name.length < 3) continue;
      const key = name.toLowerCase();
      // Don't overwrite CountDefs conversions (they have precise pack/unit factors)
      if (!(key in result)) {
        result[key] = item.ItemUnits > 0 ? item.ItemUnits : 1;
      }
    }
  }

  return Object.keys(result).length > 0 ? result : null;
}
