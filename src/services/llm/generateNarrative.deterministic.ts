// src/services/llm/generateNarrative.deterministic.ts
// Kitchen CFO AI-v2 — Deterministic Narrative Builder (Pilot)
// Zero LLM dependencies. $0/report. Reproducible via seed hash.
// Addendum D1-D7: pilot uses this; Claude activates post-pilot via NARRATIVE_MODE=claude.

import type { WeeklyMetricsJSON } from "@/domain/types";

// ─── Seed Hash ───────────────────────────────────────────────────────────────
// Deterministic djb2-style hash — same inputs always produce same variant picks.

function seedHash(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = (((h << 5) + h) ^ s.charCodeAt(i)) >>> 0;
  }
  return h;
}

function pick<T>(arr: T[], seed: number, offset = 0): T {
  return arr[(seed + offset) % arr.length];
}

// ─── Formatters ──────────────────────────────────────────────────────────────

function aud(n: number): string {
  return `AUD $${Math.abs(n).toFixed(2)}`;
}

function pct(n: number): string {
  return `${n.toFixed(1)}%`;
}

// ─── Owner Narrative ─────────────────────────────────────────────────────────
// Tone: professional, ≤200 words. Structure: DCI warning → opening → alerts → wins → actions → closing.

export function generateOwnerNarrative(metrics: WeeklyMetricsJSON): string {
  const seed = seedHash(
    `${metrics.restaurant}|${metrics.restaurantId}|${metrics.weekStart}|${metrics.weekEnd}|${metrics.salesTotal}|${metrics.foodCostRealPct}`
  );

  const parts: string[] = [];

  // DCI warning
  if (metrics.dci === "LOW") {
    parts.push(
      "WARNING: Data for this week is significantly incomplete. Treat all metrics as estimates."
    );
  } else if (metrics.dci === "MEDIUM") {
    parts.push(
      "Note: Some purchase data is incomplete; real food cost may be understated."
    );
  }

  // Opening — 3 variants
  const varianceDesc =
    metrics.varianceDirection === "OVER"
      ? `${aud(metrics.varianceAud)} above theoretical`
      : metrics.varianceDirection === "UNDER"
        ? `${aud(Math.abs(metrics.varianceAud))} below theoretical`
        : "on theoretical target";

  const openings = [
    `Week ending ${metrics.weekEnd}: revenue ${aud(metrics.salesTotal)}, real food cost ${pct(metrics.foodCostRealPct)}, ${varianceDesc}.`,
    `This week generated ${aud(metrics.salesTotal)} in revenue with a real food cost of ${pct(metrics.foodCostRealPct)} — ${varianceDesc}.`,
    `Revenue: ${aud(metrics.salesTotal)}. Real food cost: ${pct(metrics.foodCostRealPct)} vs theoretical ${pct(metrics.foodCostTheoreticalPct)} — ${varianceDesc}.`,
  ];
  parts.push(pick(openings, seed));

  // Key alerts
  const alertLines: string[] = [];
  const alertedIngredientIds = new Set<string>();

  for (const drop of metrics.topMarginDrops.slice(0, 2)) {
    alertLines.push(
      `${drop.ingredientName}: price movement ${pct(drop.priceChangePct)}, weekly impact ${aud(drop.weeklyImpactAud)}.`
    );
    alertedIngredientIds.add(drop.ingredientId);
  }

  for (const flag of metrics.wasteFlags.slice(0, 2)) {
    if (!alertedIngredientIds.has(flag.ingredientId)) {
      alertLines.push(
        `${flag.ingredientName}: ${pct(flag.wastePct)} quantity variance vs theoretical, estimated ${aud(flag.estimatedWasteAud)} impact.`
      );
    }
  }

  if (alertLines.length > 0) {
    parts.push("Key alerts: " + alertLines.join(" "));
  }

  // Wins
  if (metrics.wins.length > 0) {
    const winTexts = metrics.wins
      .slice(0, 2)
      .map((w) => w.metric + (w.impactAud ? ` (${aud(w.impactAud)})` : ""))
      .join("; ");
    parts.push(`Positive signals: ${winTexts}.`);
  }

  // Actions
  const actions: string[] = [];
  if (metrics.topMarginDrops.length > 0) {
    const top = metrics.topMarginDrops[0];
    actions.push(
      `Review ${top.ingredientName} supplier pricing — target recovery of ${aud(top.weeklyImpactAud)}/week.`
    );
  }
  if (metrics.wasteFlags.length > 0) {
    const top = metrics.wasteFlags[0];
    actions.push(
      `Audit ${top.ingredientName} prep quantities — ${pct(top.wastePct)} variance vs recipe targets.`
    );
  }
  if (metrics.foodCostRealPct > metrics.foodCostTargetPct) {
    actions.push(
      `Reduce food cost from ${pct(metrics.foodCostRealPct)} toward target ${pct(metrics.foodCostTargetPct)} — ${pct(metrics.foodCostRealPct - metrics.foodCostTargetPct)} gap.`
    );
  }

  if (actions.length > 0) {
    parts.push("Actions: " + actions.slice(0, 3).join(" "));
  }

  // Closing
  if (metrics.potentialSavingsAud > 0) {
    parts.push(
      `Executing these actions could recover up to ${aud(metrics.potentialSavingsAud)} this week.`
    );
  }

  return parts.join("\n\n");
}

// ─── Chef Narrative ──────────────────────────────────────────────────────────
// Tone: collaborative, ≤180 words. No forbidden words: waste/loss/failure/blame/problem.
// Structure: DCI note → opening → opportunities → wins → weekly focus.

export function generateChefNarrative(metrics: WeeklyMetricsJSON): string {
  const seed = seedHash(
    `${metrics.restaurant}|${metrics.restaurantId}|${metrics.weekStart}|${metrics.weekEnd}|${metrics.salesTotal}|${metrics.foodCostRealPct}`
  );

  const parts: string[] = [];

  // DCI note (LOW only — chef doesn't need MEDIUM nuance)
  if (metrics.dci === "LOW") {
    parts.push(
      "Note: purchase data for this week is partial — numbers below are estimates only."
    );
  }

  // Opening — 3 variants, collaborative tone
  const openings = [
    `Good week, team — ${aud(metrics.salesTotal)} in revenue with food cost at ${pct(metrics.foodCostRealPct)}. Here's where we can sharpen things up.`,
    `The kitchen put out ${aud(metrics.salesTotal)} this week. Food cost came in at ${pct(metrics.foodCostRealPct)} — a few targeted adjustments can make a real difference.`,
    `Week of ${metrics.weekStart}: ${aud(metrics.salesTotal)} revenue, ${pct(metrics.foodCostRealPct)} food cost. Solid effort — here are the opportunities ahead.`,
  ];
  parts.push(pick(openings, seed));

  // Opportunities (no blame, collaborative framing)
  const oppLines: string[] = [];
  const coveredIngredientIds = new Set<string>();

  for (const drop of metrics.topMarginDrops.slice(0, 2)) {
    oppLines.push(
      `${drop.ingredientName}: adjusting ordering to reflect the ${pct(Math.abs(drop.priceChangePct))} price movement could recover ${aud(drop.weeklyImpactAud)}/week.`
    );
    coveredIngredientIds.add(drop.ingredientId);
  }

  for (const flag of metrics.wasteFlags.slice(0, 2)) {
    if (!coveredIngredientIds.has(flag.ingredientId)) {
      oppLines.push(
        `${flag.ingredientName}: there's a ${pct(flag.wastePct)} quantity difference vs recipe targets — tightening portioning here could save ${aud(flag.estimatedWasteAud)}.`
      );
    }
  }

  if (oppLines.length > 0) {
    parts.push("Opportunities:\n" + oppLines.map((o) => `- ${o}`).join("\n"));
  }

  // Wins
  if (metrics.wins.length > 0) {
    const winTexts = metrics.wins
      .slice(0, 2)
      .map((w) => w.metric + (w.impactAud ? ` — ${aud(w.impactAud)} positive` : ""))
      .join("; ");
    parts.push(`What's working: ${winTexts}.`);
  }

  // Weekly focus — single priority action
  let focus: string;
  if (metrics.topMarginDrops.length > 0) {
    const top = metrics.topMarginDrops[0];
    focus = `This week's focus: ${top.ingredientName} — review supplier invoice and adjust par levels.`;
  } else if (metrics.wasteFlags.length > 0) {
    const top = metrics.wasteFlags[0];
    focus = `This week's focus: ${top.ingredientName} — check prep quantities against recipe specs.`;
  } else if (metrics.varianceDirection === "UNDER") {
    focus = `This week's focus: maintain current efficiency — food cost is ${aud(Math.abs(metrics.varianceAud))} (${pct(Math.abs(metrics.variancePct))}) below theoretical.`;
  } else {
    focus = `This week's focus: keep food cost moving toward the ${pct(metrics.foodCostTargetPct)} target — the team is close.`;
  }
  parts.push(focus);

  return parts.join("\n\n");
}
