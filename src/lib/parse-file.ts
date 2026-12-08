// src/lib/parse-file.ts
// Multi-format file parser: detects JSON/CSV/XLSX and returns rows as plain objects.
// Used by import routes to accept any tabular format.

import * as XLSX from "xlsx";

export type FileFormat = "json" | "csv" | "xlsx";

export type ImportType = "inventory" | "menuitems" | "subrecipes" | "suppliers" | "mmitem" | "menuprofit" | "sales";

/**
 * Auto-detect the import type from a parsed JSON object by examining top-level keys.
 * Returns null if the structure is unrecognizable.
 */
export function detectImportType(data: unknown): ImportType | null {
  // POS sales export { Transactions: [...] } — not a catalog import
  if (data && typeof data === "object" && !Array.isArray(data)) {
    if (Array.isArray((data as Record<string, unknown>).Transactions)) return "sales";
  }

  // Array of MarketMan item-detail objects → mmitem (batch)
  if (Array.isArray(data) && data.length > 0) {
    const first = data[0];
    if (first && typeof first === "object" && (first as Record<string, unknown>).Item) {
      return "mmitem";
    }
  }

  if (!data || typeof data !== "object") return null;
  const obj = data as Record<string, unknown>;

  // MenuItems array → menuitems
  if (Array.isArray(obj.MenuItems)) return "menuitems";

  // Item → mmitem (single MarketMan item detail — check BEFORE Vendors, since
  // MarketMan menu-item JSONs embed a Vendors array as context alongside Item)
  if (obj.Item && typeof obj.Item === "object") return "mmitem";

  // Vendors at root → suppliers (MarketMan setup JSON: { Vendors, Categories, ... })
  if (Array.isArray(obj.Vendors)) return "suppliers";

  // InitData.Vendors → suppliers (POS orders export: { InitData: { Vendors } })
  if (
    obj.InitData &&
    typeof obj.InitData === "object" &&
    Array.isArray((obj.InitData as Record<string, unknown>).Vendors)
  )
    return "suppliers";

  // Data array with DishNumber → menu profit report (MarketMan)
  if (Array.isArray(obj.Data) && obj.Data.length > 0) {
    const first = obj.Data[0];
    if (first && typeof first === "object" && "DishNumber" in first && "DishName" in first) return "menuprofit";
  }

  // ItemData.Lines → inventory or subrecipes
  if (obj.ItemData && typeof obj.ItemData === "object") {
    const lines = (obj.ItemData as Record<string, unknown>).Lines;
    if (Array.isArray(lines) && lines.length > 0) {
      const first = lines[0];
      if (!first || typeof first !== "object" || Array.isArray(first)) return null;
      // Sub-recipes have IsProduction or ProdQuantity fields
      if ("IsProduction" in first || "ProdQuantity" in first) return "subrecipes";
      return "inventory";
    }
  }

  return null;
}

export interface ParsedFile {
  format: FileFormat;
  rows: Record<string, unknown>[];
}

// ── Core parsing ──

/**
 * Detect file format from extension + content sniffing.
 */
export function detectFormat(fileName: string, buffer: ArrayBuffer): FileFormat {
  const ext = fileName.split(".").pop()?.toLowerCase();
  if (ext === "xlsx" || ext === "xls") return "xlsx";
  if (ext === "csv") return "csv";
  if (ext === "json") return "json";

  const bytes = new Uint8Array(buffer.slice(0, 4));
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return "xlsx";

  const text = new TextDecoder().decode(buffer).trimStart();
  if (text.startsWith("{") || text.startsWith("[")) return "json";

  return "csv";
}

/**
 * Parse a file buffer into an array of plain objects.
 * Supports JSON (wrapped or bare array), CSV, and XLSX.
 */
export function parseFile(fileName: string, buffer: ArrayBuffer): ParsedFile {
  const format = detectFormat(fileName, buffer);

  switch (format) {
    case "json":
      return { format, rows: parseJson(new TextDecoder().decode(buffer)) };
    case "csv":
      return { format, rows: parseCsv(new TextDecoder().decode(buffer)) };
    case "xlsx":
      return { format, rows: parseXlsx(buffer) };
  }
}

function parseJson(text: string): Record<string, unknown>[] {
  const data = JSON.parse(text);

  if (data === null || typeof data !== "object") throw new Error("JSON must contain an object or array of objects");

  if (data.MenuItems && Array.isArray(data.MenuItems)) return data.MenuItems;
  if (data.Data && Array.isArray(data.Data)) return data.Data;
  if (data.ItemData?.Lines && Array.isArray(data.ItemData.Lines))
    return data.ItemData.Lines;
  if (Array.isArray(data.Vendors)) return data.Vendors;
  if (data.InitData?.Vendors && Array.isArray(data.InitData.Vendors))
    return data.InitData.Vendors;

  if (Array.isArray(data)) return data;
  return [data];
}

export function splitCsvRecords(text: string): string[] {
  const lines: string[] = [];
  let start = 0;
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') {
      if (inQuotes && text[i + 1] === '"') i++;
      else inQuotes = !inQuotes;
    } else if ((text[i] === "\n" || text[i] === "\r") && !inQuotes) {
      const line = text.slice(start, i);
      if (line.trim()) lines.push(line);
      if (text[i] === "\r" && text[i + 1] === "\n") i++;
      start = i + 1;
    }
  }
  if (inQuotes) throw new Error("Invalid CSV: unclosed quoted field");
  if (text.slice(start).trim()) lines.push(text.slice(start));
  return lines;
}

function parseCsv(text: string): Record<string, unknown>[] {
  const lines = splitCsvRecords(text);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = splitCsvLine(line);
    const row: Record<string, unknown> = {};
    headers.forEach((h, i) => {
      const val = values[i] ?? "";
      const num = Number(val);
      // Treat imported headers as data, including names such as `__proto__`.
      Object.defineProperty(row, h, {
        value: val !== "" && !isNaN(num) ? num : val,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    });
    return row;
  });
}

export function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  let fieldWasQuoted = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
        if (inQuotes && current.trim() === "") {
          current = "";
          fieldWasQuoted = true;
        }
      }
    } else if (ch === "," && !inQuotes) {
      result.push(fieldWasQuoted ? current : current.trim());
      current = "";
      fieldWasQuoted = false;
    } else {
      current += ch;
    }
  }
  result.push(fieldWasQuoted ? current : current.trim());
  return result;
}

function parseXlsx(buffer: ArrayBuffer): Record<string, unknown>[] {
  const workbook = XLSX.read(buffer, { type: "array", cellFormula: false, cellHTML: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return [];
  const sheet = workbook.Sheets[sheetName];
  return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
}

// ── Column auto-detection helpers ──

/** Find the original key that matches one of the aliases (case-insensitive). */
function findColumn(keys: string[], aliases: string[]): string | null {
  for (const key of keys) {
    if (aliases.includes(key.toLowerCase().trim())) return key;
  }
  return null;
}

/** Find a required column or throw with a helpful error. */
function requireColumn(
  keys: string[],
  aliases: string[],
  label: string
): string {
  const col = findColumn(keys, aliases);
  if (!col)
    throw new Error(
      `Could not find a "${label}" column. Found: ${keys.join(", ")}`
    );
  return col;
}

/** Read a numeric value from a row, defaulting to fallback. */
function numVal(
  row: Record<string, unknown>,
  col: string | null,
  fallback = 0
): number {
  if (!col) return fallback;
  const v = Number(row[col]);
  return isNaN(v) ? fallback : v;
}

/** Read a string value from a row. */
function strVal(row: Record<string, unknown>, col: string): string {
  return String(row[col] ?? "").trim();
}

// ── Generic import file helper ──

/**
 * Parse a file and map its rows to typed items.
 * For JSON: tries Zod strict validation first, falls back to column auto-detection.
 * For CSV/XLSX: uses column auto-detection directly.
 *
 * @param tryZod - Given the raw JSON object, return items if Zod succeeds, or null to fall back.
 * @param mapRows - Given parsed rows, return mapped items via column auto-detection.
 */
export function parseImportFile<T>(
  fileName: string,
  buffer: ArrayBuffer,
  tryZod: (raw: unknown) => T[] | null,
  mapRows: (rows: Record<string, unknown>[]) => T[]
): { format: FileFormat; items: T[]; total: number } {
  const { format, rows } = parseFile(fileName, buffer);
  if (rows.length === 0) throw new Error("File contains no data rows");

  if (format === "json") {
    const raw = JSON.parse(new TextDecoder().decode(buffer));
    const zodItems = tryZod(raw);
    if (zodItems) return { format, items: zodItems, total: zodItems.length };
  }

  const items = mapRows(rows);
  return { format, items, total: rows.length };
}

// ── Mapper: Menu Items → PosItem ──

const NAME_ALIASES = [
  "name",
  "dishname",
  "item",
  "menuitem",
  "itemname",
  "dish",
  "ingredient",
  "ingredientname",
  "recipe",
  "recipename",
  "preparation",
  "supplier",
  "suppliername",
  "vendor",
  "vendorname",
  "company",
  "companyname",
];

const POS_CODE_ALIASES = [
  "poscodes",
  "poscode",
  "pos code",
  "pos_code",
  "dishnumber",
  "code",
  "sku",
];

const PRICE_ALIASES = [
  "salepricewithvat",
  "retail price excluding tax",
  "retailprice",
  "price",
  "dishprice",
  "saleprice",
  "currentprice",
  "sellingprice",
];

const CATEGORY_ALIASES = [
  "category",
  "group",
  "menugroup",
  "section",
  "dishcategory",
];

const FOOD_COST_ALIASES = [
  "bomprice",
  "dishcost",
  "foodcost",
  "costperserving",
];

const FOOD_COST_PCT_ALIASES = [
  "bompricefc",
  "dishcostpercentage",
  "foodcostpct",
  "costpercentage",
];

const ARCHIVED_ALIASES = [
  "ismenuitemarchived",
  "isarchived",
  "archived",
];

export interface MenuItemRow {
  name: string;
  posCode: string;
  currentPrice: number;
  category?: string;
  foodCostAud?: number;
  foodCostPct?: number;
  isActive?: boolean;
}

export function mapMenuItemRows(
  rows: Record<string, unknown>[]
): MenuItemRow[] {
  if (rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  const nameCol = requireColumn(keys, NAME_ALIASES, "Name");
  const posCodeCol = requireColumn(keys, POS_CODE_ALIASES, "POS code");
  const priceCol = findColumn(keys, PRICE_ALIASES);
  const categoryCol = findColumn(keys, CATEGORY_ALIASES);
  const foodCostCol = findColumn(keys, FOOD_COST_ALIASES);
  const foodCostPctCol = findColumn(keys, FOOD_COST_PCT_ALIASES);
  const archivedCol = findColumn(keys, ARCHIVED_ALIASES);

  const items: MenuItemRow[] = [];
  for (const row of rows) {
    const name = strVal(row, nameCol);
    const posCode = strVal(row, posCodeCol);
    if (!posCode || !name) continue;
    items.push({
      name,
      posCode,
      currentPrice: numVal(row, priceCol),
      category: categoryCol ? strVal(row, categoryCol) || undefined : undefined,
      foodCostAud: foodCostCol ? numVal(row, foodCostCol) || undefined : undefined,
      foodCostPct: foodCostPctCol ? numVal(row, foodCostPctCol) || undefined : undefined,
      isActive: archivedCol ? !(row[archivedCol] === true || row[archivedCol] === "true") : undefined,
    });
  }
  return items;
}

// ── Mapper: Inventory → Ingredient ──

const UNIT_ALIASES = [
  "itemmeasuretypename",
  "unit",
  "baseunit",
  "base unit",
  "measure",
  "uom",
  "measureunit",
  "measure unit",
];

const COST_ALIASES = [
  "bomprice",
  "cost",
  "price",
  "unitcost",
  "unit cost",
  "costprice",
  "cost price",
  "currentpriceap",
];

export interface InventoryRow {
  name: string;
  unit: string; // raw string — caller applies mapUnit()
  price: number;
}

export function mapInventoryRows(
  rows: Record<string, unknown>[]
): InventoryRow[] {
  if (rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  const nameCol = requireColumn(keys, NAME_ALIASES, "Name");
  const unitCol = findColumn(keys, UNIT_ALIASES);
  const costCol = findColumn(keys, COST_ALIASES);

  const items: InventoryRow[] = [];
  for (const row of rows) {
    const name = strVal(row, nameCol);
    if (!name) continue;
    items.push({
      name,
      unit: unitCol ? strVal(row, unitCol) || "EA" : "EA",
      price: numVal(row, costCol),
    });
  }
  return items;
}

// ── Mapper: Sub-Recipes → Recipe ──

const YIELD_ALIASES = [
  "prodquantity",
  "yield",
  "yieldservings",
  "yield servings",
  "servings",
  "quantity",
  "portions",
];

export interface SubRecipeRow {
  name: string;
  yieldServings: number;
}

export function mapSubRecipeRows(
  rows: Record<string, unknown>[]
): SubRecipeRow[] {
  if (rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  const nameCol = requireColumn(keys, NAME_ALIASES, "Name");
  const yieldCol = findColumn(keys, YIELD_ALIASES);

  const items: SubRecipeRow[] = [];
  for (const row of rows) {
    const name = strVal(row, nameCol);
    if (!name) continue;
    const raw = numVal(row, yieldCol, 1);
    items.push({ name, yieldServings: Math.max(1, Math.round(raw)) });
  }
  return items;
}

// ── Mapper: Suppliers ──

export interface SupplierRow {
  name: string;
}

export function mapSupplierRows(
  rows: Record<string, unknown>[]
): SupplierRow[] {
  if (rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  const nameCol = requireColumn(keys, NAME_ALIASES, "Name");

  const items: SupplierRow[] = [];
  for (const row of rows) {
    const name = strVal(row, nameCol);
    if (!name) continue;
    items.push({ name });
  }
  return items;
}

// ── Mapper: Menu Profit Report → PosItem (MarketMan menu-profit.json) ──
// DishNumber may contain pipe-separated codes e.g. "2313 | 2349".
// Each dish is returned as one row; the route handler expands the codes.

export interface MenuProfitRow {
  name: string;
  dishNumber: string; // raw — may be pipe-separated
  currentPrice: number;
  isArchived: boolean;
  category?: string;
  foodCostAud?: number;
  foodCostPct?: number;
}

export function mapMenuProfitRows(
  rows: Record<string, unknown>[]
): MenuProfitRow[] {
  const items: MenuProfitRow[] = [];
  for (const row of rows) {
    const name = String(row.DishName ?? "").trim();
    const dishNumber = String(row.DishNumber ?? "").trim();
    if (!name || !dishNumber) continue;
    items.push({
      name,
      dishNumber,
      currentPrice: Number(row.DishPrice ?? 0),
      isArchived: Boolean(row.IsArchived),
      category: row.Group ? String(row.Group).trim() || undefined : undefined,
      foodCostAud: Number(row.DishCost ?? 0) || undefined,
      foodCostPct: Number(row.DishCostPercentage ?? 0) || undefined,
    });
  }
  return items;
}
