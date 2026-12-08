import { describe, expect, it } from "vitest";
import * as salesCsv from "@/validators/salesCsv";
import * as salesJson from "@/validators/salesJson";
import * as manualSales from "@/validators/manualSales";
import * as purchaseJson from "@/validators/purchaseInvoiceJson";
import * as imports from "@/validators/importJson";
import * as modules from "@/validators/module-settings";
import * as price from "@/validators/price-change-assessment";
import * as ingredients from "@/domain/schemas/ingredients";
import * as purchases from "@/domain/schemas/purchases";
import * as recipes from "@/domain/schemas/recipes";
import * as reports from "@/domain/schemas/reports";
import * as suppliers from "@/domain/schemas/suppliers";
import * as whatIf from "@/domain/schemas/what-if";

const modulesToTest = { salesCsv, salesJson, manualSales, purchaseJson, imports, modules, price, ingredients, purchases, recipes, reports, suppliers, whatIf };
const schemas = Object.entries(modulesToTest).flatMap(([moduleName, exports]) =>
  Object.entries(exports).filter(([, value]) => value && typeof value === "object" && "safeParse" in value)
    .map(([name, value]) => [`${moduleName}.${name}`, value as { safeParse: (input: unknown) => unknown }] as const),
);

// Fixed PRNG seed and JSON-only values ensure the same corpus on every run.
function corpus(): unknown[] {
  let state = 0x19f00d;
  const next = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state; };
  const atoms: unknown[] = [null, true, false, 0, -1, 1e100, "", " ", "2026-02-30", "123", [], {}];
  const keys = ["date", "weekStart", "entries", "revenue", "quantity", "Transactions", "Data", "ItemData", "Lines", "type", "name", "id"];
  const value = (depth: number): unknown => {
    if (!depth || next() % 3 === 0) return atoms[next() % atoms.length];
    if (next() % 2) return Array.from({ length: next() % 4 }, () => value(depth - 1));
    return Object.fromEntries(Array.from({ length: next() % 5 }, () => [keys[next() % keys.length], value(depth - 1)]));
  };
  return Array.from({ length: 1000 }, () => value(3));
}
const samples = corpus();

describe("schema robustness against deterministic JSON fuzz corpus", () => {
  it.each(schemas)("%s never throws on 1,000 arbitrary JSON inputs", (_name, schema) => {
    for (const sample of samples) expect(() => schema.safeParse(sample)).not.toThrow();
  });
});
