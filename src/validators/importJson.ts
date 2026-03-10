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

// ── Suppliers (POS orders JSON → InitData.Vendors) ──

const VendorLineSchema = z.object({
  ID: z.union([z.string(), z.number()]),
  Name: z.string().min(1),
  String1: z.unknown().optional(),
  String2: z.unknown().optional(),
  String3: z.unknown().optional(),
});

export const SuppliersJsonSchema = z.object({
  InitData: z.object({
    Vendors: z.array(VendorLineSchema).min(1, "No suppliers found"),
  }),
});

export type VendorLine = z.infer<typeof VendorLineSchema>;
