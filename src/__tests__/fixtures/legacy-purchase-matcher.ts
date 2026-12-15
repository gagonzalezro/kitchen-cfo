// src/domain/purchases/matcher.ts
// Pure ingredient matcher for MarketMan invoice items.
// No I/O, no Prisma, no LLM — fully testable.

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface IngredientLite {
  id: string;
  name: string;
  baseUnit: string;
  conversions: Record<string, number> | null;
}

export type MatchConfidence = "HIGH" | "MEDIUM";

export type MatchMethod =
  | "exact"
  | "conversion_key"
  | "compact"
  | "ingredient_contains_item"
  | "item_contains_ingredient"
  | "stem_prefix"
  | "word_overlap";

export interface IngredientCandidate {
  ingredientId: string;
  ingredientName: string;
  score: number;
  method: MatchMethod;
}

export type MatchResult =
  | {
      kind: "matched";
      ingredientId: string;
      ingredientName: string;
      score: number;
      method: MatchMethod;
      confidence: MatchConfidence;
      secondBestScore: number;
      cleanedInvoiceName: string;
    }
  | {
      kind: "ambiguous";
      candidates: IngredientCandidate[];
      cleanedInvoiceName: string;
      reason: string;
    }
  | {
      kind: "unmatched";
      cleanedInvoiceName: string;
    };

// ---------------------------------------------------------------------------
// Text helpers (moved from upload/route.ts — logic unchanged)
// ---------------------------------------------------------------------------

/**
 * Naive English plural stemmer for restaurant ingredient names.
 *   "chillies"  → "chilli"   (ies → i)
 *   "tomatoes"  → "tomato"   (oes → o, remove "es")
 *   "limes"     → "lime"     (trailing s, stem ends in vowel)
 *   "jalapenos" → "jalapeno" (trailing s)
 *   "beans"     → "bean"     (trailing s)
 *   "glass"     → "glass"    (ss guard, no change)
 */
function stemWord(w: string): string {
  if (w.endsWith("ies") && w.length > 4) return w.slice(0, -3) + "i";
  if (w.endsWith("oes") && w.length > 3) return w.slice(0, -2);
  if (w.endsWith("s") && !w.endsWith("ss") && w.length > 3)
    return w.slice(0, -1);
  return w;
}

/** Strip diacritics: ñ→n, é→e, ü→u etc. */
function stripDiacritics(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Lowercase + diacritics-stripped for comparison. */
function normalizeForMatch(s: string): string {
  return stripDiacritics(s).toLowerCase();
}

/** Alpha-only (no spaces, digits, punctuation) for spaceless contains checks. */
function alphaOnly(s: string): string {
  return normalizeForMatch(s).replace(/[^a-z]/g, "");
}

/**
 * Pre-clean MarketMan invoice item names before matching.
 * Strips supplier codes, packaging info, and measurements.
 */
export function cleanInvoiceName(name: string): string {
  return name
    .replace(/#.*$/i, "")
    .replace(/\([^)]*\)/g, "")
    .replace(
      /\b\d+(\.\d+)?\s*[-–]\s*\d+\s*(?:kg|g|gm|l|lt|ml|ea|mm|cm)\b/gi,
      "",
    )
    .replace(/\b\d+(\.\d+)?\s*(?:kg|g|gm|l|lt|ml|ea|mm|cm)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Word-overlap score — returns match count (0 = no match).
 * Proportional scoring: more matched tokens = higher score.
 */
function wordOverlapScore(ingName: string, itemName: string): number {
  const tokenize = (s: string): string[] =>
    normalizeForMatch(s)
      .split(/[^a-z]+/)
      .filter((w) => w.length >= 4)
      .map(stemWord);

  const ingTokens = new Set(tokenize(ingName));
  if (ingTokens.size === 0) return 0;

  const threshold = Math.max(1, Math.ceil(ingTokens.size * 0.6));
  let matches = 0;
  for (const w of tokenize(itemName)) {
    if (ingTokens.has(w)) matches++;
  }
  return matches >= threshold ? matches : 0;
}

// ---------------------------------------------------------------------------
// Scoring (single candidate)
// ---------------------------------------------------------------------------

function scoreCandidate(
  ingName: string,
  cleanedName: string,
  conversions?: Record<string, number> | null,
): { score: number; method: MatchMethod } {
  const itemNorm = normalizeForMatch(cleanedName);
  const itemAlpha = alphaOnly(cleanedName);
  const ingNorm = normalizeForMatch(ingName);
  const ingAlpha = alphaOnly(ingName);

  // Tier 1: exact match (post-normalization)
  if (ingNorm === itemNorm) {
    return { score: 1000, method: "exact" };
  }

  // Tier 1.5: conversion key as alias — user-defined name mappings.
  // Users add the full MarketMan item name as a conversion key (e.g.
  // "chicken cooked southern style tenders 60-80gm": 5). We clean and
  // compare the key against the cleaned invoice name.
  if (conversions) {
    for (const rawKey of Object.keys(conversions)) {
      const keyClean = cleanInvoiceName(rawKey);
      const keyNorm = normalizeForMatch(keyClean);
      if (keyNorm.length < 5) continue; // skip short keys like "pack", "case"
      if (keyNorm === itemNorm) {
        return { score: 900, method: "conversion_key" };
      }
      if (keyNorm.length >= 6 && itemNorm.includes(keyNorm)) {
        return { score: 800 + keyNorm.length, method: "conversion_key" };
      }
      if (itemNorm.length >= 6 && keyNorm.includes(itemNorm)) {
        return { score: 800 + itemNorm.length, method: "conversion_key" };
      }
    }
  }

  // Tier 2: ingredient name contains the cleaned item
  if (ingNorm.includes(itemNorm)) {
    return { score: 500 + itemNorm.length, method: "ingredient_contains_item" };
  }

  // Tier 3: cleaned item contains the ingredient name
  if (itemNorm.includes(ingNorm)) {
    return { score: 200 + ingNorm.length, method: "item_contains_ingredient" };
  }

  // Tier 3b: spaceless contains — "chickpeas" vs "chick peas"
  if (ingAlpha.length >= 4 && itemAlpha.includes(ingAlpha)) {
    return { score: 150 + ingAlpha.length, method: "compact" };
  }

  // Tier 4: stem prefix
  const ingStem = ingNorm.replace(/e?s$/, "");
  if (ingStem.length >= 4 && itemNorm.startsWith(ingStem)) {
    return { score: 100 + ingStem.length, method: "stem_prefix" };
  }

  // Tier 5: word overlap
  const overlapCount = wordOverlapScore(ingName, cleanedName);
  if (overlapCount > 0) {
    return { score: 40 + overlapCount * 10, method: "word_overlap" };
  }

  return { score: 0, method: "exact" }; // method irrelevant at score 0
}

// ---------------------------------------------------------------------------
// Confidence classification (gap-based)
// ---------------------------------------------------------------------------

const MAX_AMBIGUOUS_CANDIDATES = 3;

function classifyConfidence(
  bestScore: number,
  secondBestScore: number,
): MatchConfidence | null {
  const gap = bestScore - secondBestScore;

  // HIGH: near-exact, or strong score with wide gap
  if (bestScore >= 900) return "HIGH";
  if (bestScore >= 260 && gap >= 80) return "HIGH";

  // MEDIUM: decent score with reasonable gap
  if (bestScore >= 180 && gap >= 50) return "MEDIUM";

  // Single candidate (no competition) — any real match tier is MEDIUM.
  // When secondBest is 0, the gap is infinite. A score >= 50 means at
  // least one matching tier fired with no competing ingredient.
  if (secondBestScore === 0 && bestScore >= 50) return "MEDIUM";

  // Below thresholds → null means ambiguous
  return null;
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export interface ScoredCandidate {
  ingredient: IngredientLite;
  score: number;
  method: MatchMethod;
}

/**
 * Returns all matching candidates sorted by score (descending).
 * Used by upload/reprocess routes for normalization fallback:
 * when the top match fails normalization, try the next candidate.
 */
export function scoreAllCandidates(
  invoiceName: string,
  ingredients: IngredientLite[],
): { candidates: ScoredCandidate[]; cleanedInvoiceName: string } {
  const cleaned = cleanInvoiceName(invoiceName);
  const candidates: ScoredCandidate[] = [];

  for (const ing of ingredients) {
    const { score, method } = scoreCandidate(ing.name, cleaned, ing.conversions);
    if (score > 0) {
      candidates.push({ ingredient: ing, score, method });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return { candidates, cleanedInvoiceName: cleaned };
}

export function resolveIngredientMatch(
  invoiceName: string,
  ingredients: IngredientLite[],
): MatchResult {
  const { candidates: scored, cleanedInvoiceName: cleaned } =
    scoreAllCandidates(invoiceName, ingredients);

  // No candidates at all
  if (scored.length === 0) {
    return { kind: "unmatched", cleanedInvoiceName: cleaned };
  }

  const best = scored[0];
  const secondBestScore = scored.length > 1 ? scored[1].score : 0;

  const confidence = classifyConfidence(best.score, secondBestScore);

  if (confidence) {
    return {
      kind: "matched",
      ingredientId: best.ingredient.id,
      ingredientName: best.ingredient.name,
      score: best.score,
      method: best.method,
      confidence,
      secondBestScore,
      cleanedInvoiceName: cleaned,
    };
  }

  // Ambiguous — return top 3 candidates
  const candidates: IngredientCandidate[] = scored
    .slice(0, MAX_AMBIGUOUS_CANDIDATES)
    .map((s) => ({
      ingredientId: s.ingredient.id,
      ingredientName: s.ingredient.name,
      score: s.score,
      method: s.method,
    }));

  return {
    kind: "ambiguous",
    candidates,
    cleanedInvoiceName: cleaned,
    reason: `Top candidates too close (best: ${best.score}, gap: ${best.score - secondBestScore})`,
  };
}
