// src/domain/purchases/normalize.ts
// Kitchen CFO AI-v2 — Purchase Normalization
// Converts invoice units (box, case, tray) to base units (kg, L, each).
// Pure functions. No I/O. No LLM.

import { Decimal } from "decimal.js";

const UNIT_NORMALIZATION: Record<string, { baseUnit: string; factor: number }> =
  {
    G: { baseUnit: "KG", factor: 0.001 },
    ML: { baseUnit: "L", factor: 0.001 },
  };

/**
 * Converts IngredientPack rows (from DB) into the Record<string, number> format
 * expected by normalizeToBaseQuantity() and the matcher's Tier 1.5 conversion keys.
 * Keys are lowercased so invoice unit matching is case-insensitive.
 */
export function packsToConversions(
  packs: Array<{ packName: string; factor: number | { toNumber: () => number } }>
): Record<string, number> | null {
  if (!packs || packs.length === 0) return null;
  const result: Record<string, number> = {};
  for (const p of packs) {
    const factor = Number(p.factor);
    if (factor > 0) {
      result[p.packName.toLowerCase()] = factor;
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

export function mergeConversions(
  explicitConversions?: Record<string, number> | null,
  packConversions?: Record<string, number> | null,
): Record<string, number> | null {
  const normalizedEntries = [
    ...Object.entries(packConversions ?? {}),
    ...Object.entries(explicitConversions ?? {}),
  ]
    .filter(([, factor]) => Number.isFinite(factor) && factor > 0)
    .map(([key, factor]) => [key.toLowerCase(), factor] as const);

  if (normalizedEntries.length === 0) {
    return null;
  }

  return Object.fromEntries(normalizedEntries);
}

export interface NormalizationInput {
  quantityAP: number;
  unit: string;                  // KG, G, L, ML, EACH, or custom
  totalCost: number;             // AUD
  invoiceUnit?: string;          // "box", "case", "tray", "kg"
  ingredientConversions?: Record<string, number> | null;
  ingredientBaseUnit: string;    // KG | L | EACH
}

export interface NormalizationResult {
  baseQuantity: Decimal;
  baseUnitCost: Decimal;
  normalized: boolean;
  conversionNote?: string;
}

/**
 * Normalizes a purchase line to the ingredient's base unit.
 *
 * Priority:
 * 1. invoiceUnit matches key in ingredient.conversions → apply factor
 * 2. unit is a sub-unit (G→KG, ML→L) → standard conversion
 * 3. unit matches ingredientBaseUnit → pass through
 * 4. No path found → throw NormalizationError
 */
export function normalizeToBaseQuantity(
  input: NormalizationInput
): NormalizationResult {
  const { quantityAP, unit, totalCost, invoiceUnit, ingredientConversions, ingredientBaseUnit } =
    input;

  if (!Number.isFinite(quantityAP) || quantityAP < 0 || !Number.isFinite(totalCost) || totalCost < 0) {
    throw new NormalizationError("Quantity and total cost must be finite and nonnegative");
  }

  const qty = new Decimal(quantityAP);
  const cost = new Decimal(totalCost);

  // 1. Custom conversions (box, case, tray)
  if (invoiceUnit && ingredientConversions) {
    const key = invoiceUnit.toLowerCase();
    const factor = ingredientConversions[key];
    if (factor !== undefined && (!Number.isFinite(factor) || factor <= 0)) {
      throw new NormalizationError("Conversion factor must be finite and positive");
    }
    if (factor !== undefined) {
      const baseQty = qty.mul(factor);
      return {
        baseQuantity: baseQty,
        baseUnitCost: computeBaseUnitCost(cost, baseQty),
        normalized: true,
        conversionNote: `${invoiceUnit} × ${factor} → ${ingredientBaseUnit}`,
      };
    }
  }

  // 1b. Unit-name as conversion key (cross-unit: e.g. KG→EACH stored as conversions["kg"])
  if (ingredientConversions) {
    const key = unit.toLowerCase();
    const factor = ingredientConversions[key];
    if (factor !== undefined && (!Number.isFinite(factor) || factor <= 0)) {
      throw new NormalizationError("Conversion factor must be finite and positive");
    }
    if (factor !== undefined) {
      const baseQty = qty.mul(factor);
      return {
        baseQuantity: baseQty,
        baseUnitCost: computeBaseUnitCost(cost, baseQty),
        normalized: true,
        conversionNote: `${unit} × ${factor} → ${ingredientBaseUnit}`,
      };
    }
  }

  // 2. Standard sub-unit (G→KG, ML→L)
  const normRule = UNIT_NORMALIZATION[unit.toUpperCase()];
  if (normRule && normRule.baseUnit === ingredientBaseUnit) {
    const baseQty = qty.mul(normRule.factor);
    return {
      baseQuantity: baseQty,
      baseUnitCost: computeBaseUnitCost(cost, baseQty),
      normalized: true,
      conversionNote: `${unit} → ${ingredientBaseUnit} (× ${normRule.factor})`,
    };
  }

  // 3. Direct match
  if (unit.toUpperCase() === ingredientBaseUnit.toUpperCase()) {
    return {
      baseQuantity: qty,
      baseUnitCost: computeBaseUnitCost(cost, qty),
      normalized: false,
    };
  }

  // 4. No path
  throw new NormalizationError(
    `Cannot convert unit "${unit}" (invoice: "${invoiceUnit ?? "none"}") ` +
      `to base unit "${ingredientBaseUnit}". ` +
      `Add a conversion to the ingredient's packs.`
  );
}

export function computeBaseUnitCost(
  totalCost: Decimal,
  baseQuantity: Decimal
): Decimal {
  if (baseQuantity.isZero()) {
    return new Decimal(0);
  }
  return totalCost
    .div(baseQuantity)
    .toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
}

export class NormalizationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NormalizationError";
  }
}

// ---------------------------------------------------------------------------
// Normalization fallback — try alternative scored candidates when top fails
// ---------------------------------------------------------------------------

export interface FallbackCandidate {
  ingredient: { id: string; name: string; baseUnit: string; conversions: Record<string, number> | null };
  score: number;
  method: string;
}

/**
 * When the top-scored ingredient match fails normalization (e.g. KG→L impossible),
 * iterate through alternative candidates sorted by score and try each one.
 * Returns the first candidate that normalizes successfully, or null.
 */
export function tryNormalizeFallback(params: {
  candidates: FallbackCandidate[];
  failedIngredientId: string;
  quantityAP: number;
  unit: string;
  totalCost: number;
  invoiceUnit?: string;
  minScore?: number;
}): {
  ingredientId: string;
  ingredientName: string;
  normResult: NormalizationResult;
  score: number;
  method: string;
} | null {
  const { candidates, failedIngredientId, minScore = 180 } = params;

  for (const candidate of candidates) {
    if (candidate.ingredient.id === failedIngredientId) continue;
    if (candidate.score < minScore) break; // sorted descending

    try {
      const normResult = normalizeToBaseQuantity({
        quantityAP: params.quantityAP,
        unit: params.unit,
        totalCost: params.totalCost,
        invoiceUnit: params.invoiceUnit,
        ingredientConversions: candidate.ingredient.conversions,
        ingredientBaseUnit: candidate.ingredient.baseUnit,
      });
      return {
        ingredientId: candidate.ingredient.id,
        ingredientName: candidate.ingredient.name,
        normResult,
        score: candidate.score,
        method: candidate.method,
      };
    } catch {
      continue;
    }
  }

  return null;
}
