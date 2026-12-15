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
  return createIngredientMatcher(ingredients).scoreAllCandidates(invoiceName);
}

export function resolveIngredientMatch(
  invoiceName: string,
  ingredients: IngredientLite[],
): MatchResult {
  const { candidates: scored, cleanedInvoiceName: cleaned } =
    scoreAllCandidates(invoiceName, ingredients);

  return resolveScoredCandidates(scored, cleaned);
}

function resolveScoredCandidates(scored: ScoredCandidate[], cleaned: string): MatchResult {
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

/** Prepare one catalogue snapshot per invoice; do not share it between tenants. */
export function createIngredientMatcher(ingredients: IngredientLite[]) {
  const tokenize = (value: string) => normalizeForMatch(value)
    .split(/[^a-z]+/).filter((word) => word.length >= 4).map(stemWord);
  const prepared = ingredients.map((ingredient) => {
    const normalized = normalizeForMatch(ingredient.name);
    return {
      ingredient, normalized, alpha: alphaOnly(ingredient.name),
      stem: normalized.replace(/e?s$/, ""),
      tokens: new Set(tokenize(ingredient.name)),
      aliases: Object.keys(ingredient.conversions ?? {}).map((key) => normalizeForMatch(cleanInvoiceName(key))),
    };
  });
  let lastName: string | undefined;
  let lastResult: { candidates: ScoredCandidate[]; cleanedInvoiceName: string } | undefined;

  function scoreAll(invoiceName: string) {
    // The fallback follows the first lookup immediately; avoid scanning twice.
    if (lastName === invoiceName && lastResult) return lastResult;
    const cleanedInvoiceName = cleanInvoiceName(invoiceName);
    const itemNorm = normalizeForMatch(cleanedInvoiceName);
    const itemAlpha = alphaOnly(cleanedInvoiceName);
    const itemTokens = tokenize(cleanedInvoiceName);
    const candidates: ScoredCandidate[] = [];
    for (const entry of prepared) {
      let score = 0;
      let method: MatchMethod = "exact";
      if (entry.normalized === itemNorm) score = 1000;
      else {
        for (const key of entry.aliases) {
          if (key.length < 5) continue;
          if (key === itemNorm) { score = 900; method = "conversion_key"; break; }
          if (key.length >= 6 && itemNorm.includes(key)) { score = 800 + key.length; method = "conversion_key"; break; }
          if (itemNorm.length >= 6 && key.includes(itemNorm)) { score = 800 + itemNorm.length; method = "conversion_key"; break; }
        }
        if (!score && entry.normalized.includes(itemNorm)) { score = 500 + itemNorm.length; method = "ingredient_contains_item"; }
        else if (!score && itemNorm.includes(entry.normalized)) { score = 200 + entry.normalized.length; method = "item_contains_ingredient"; }
        else if (!score && entry.alpha.length >= 4 && itemAlpha.includes(entry.alpha)) { score = 150 + entry.alpha.length; method = "compact"; }
        else if (!score && entry.stem.length >= 4 && itemNorm.startsWith(entry.stem)) { score = 100 + entry.stem.length; method = "stem_prefix"; }
        else if (!score && entry.tokens.size) {
          let matches = 0;
          for (const word of itemTokens) if (entry.tokens.has(word)) matches++;
          if (matches >= Math.max(1, Math.ceil(entry.tokens.size * 0.6))) { score = 40 + matches * 10; method = "word_overlap"; }
        }
      }
      if (score > 0) candidates.push({ ingredient: entry.ingredient, score, method });
    }
    candidates.sort((a, b) => b.score - a.score);
    lastName = invoiceName;
    lastResult = { candidates, cleanedInvoiceName };
    return lastResult;
  }
  return {
    scoreAllCandidates: scoreAll,
    resolveIngredientMatch(invoiceName: string): MatchResult {
      const { candidates, cleanedInvoiceName } = scoreAll(invoiceName);
      return resolveScoredCandidates(candidates, cleanedInvoiceName);
    },
  };
}
