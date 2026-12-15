import { createHash } from "node:crypto";
import { performance } from "node:perf_hooks";
import { createIngredientMatcher, type IngredientLite } from "../../src/domain/purchases/matcher";
import { resolveIngredientMatch } from "../../src/__tests__/fixtures/legacy-purchase-matcher";

// Synthetic fixture; the prepared timing includes construction of the catalogue.
const ingredients: IngredientLite[] = Array.from({ length: 1000 }, (_, index) => ({
  id: `ingredient-${index}`, name: `Product ${index} ${["tomatoes", "chicken", "herbs", "flour"][index % 4]}`,
  baseUnit: "KG", conversions: { [`Supplier ingredient ${index} tomato`]: 1, [`Case ${index} organic herbs`]: 2 },
}));
const names = Array.from({ length: 200 }, (_, i) => `Product ${i * 4} tomatoes 2KG # supplier`);
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const baseline: number[] = [], prepared: number[] = [];
let expected = "", actual = "";
for (let run = 0; run < 5; run++) {
  let start = performance.now();
  const legacyOutput = names.map((name) => resolveIngredientMatch(name, ingredients));
  baseline.push(performance.now() - start);
  start = performance.now();
  const matcher = createIngredientMatcher(ingredients);
  const preparedOutput = names.map((name) => matcher.resolveIngredientMatch(name));
  prepared.push(performance.now() - start);
  expected = digest(legacyOutput); actual = digest(preparedOutput);
  if (expected !== actual) throw new Error("Matcher output differs from baseline");
}
const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const before = median(baseline), after = median(prepared);
process.stdout.write(JSON.stringify({ ingredients: ingredients.length, invoiceLines: names.length, runs: 5,
  baselineMedianMs: Number(before.toFixed(1)), preparedMedianMs: Number(after.toFixed(1)), speedup: Number((before / after).toFixed(1)), digest: actual }) + "\n");
