// src/services/llm/generateNarrative.deterministic.ts
// Kitchen CFO AI-v2 — Insight-Based Narrative Composer (v2)
// Zero LLM dependencies. $0/report.
// Two-stage pipeline: deriveInsights(metrics, priorMetrics) → compose().
// The composer CHOOSES what to say based on what the insight engine found,
// instead of following a fixed template order.
// Trend context: when priorMetrics is provided, WoW and ingredient price drift
// insights are surfaced alongside the current-week analysis.

import type { WeeklyMetricsJSON } from "@/domain/types";
import { deriveInsights } from "@/domain/insights/derive";
import type { Insight } from "@/domain/insights/types";

// ─── Formatters ──────────────────────────────────────────────────────────────

function aud(n: number): string {
  return `AUD $${Math.abs(n).toFixed(2)}`;
}

function pct(n: number): string {
  return `${n.toFixed(1)}%`;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function byType(insights: Insight[], ...types: Insight["type"][]): Insight[] {
  const set = new Set(types);
  return insights.filter((i) => set.has(i.type));
}

function critical(insights: Insight[]): Insight[] {
  return insights.filter((i) => i.severity === "critical");
}

function notable(insights: Insight[]): Insight[] {
  return insights.filter((i) => i.severity === "notable");
}

/** FC% confidence suffix — delegates to the engine's canonical DCI classification */
function fcLabel(metrics: WeeklyMetricsJSON): string {
  if (metrics.dci === "LOW") return " (LOW confidence — incomplete data)";
  if (metrics.dci === "MEDIUM") return " (MEDIUM confidence — some data gaps)";
  return "";
}

/** Typed action text by insight type — avoids generic "negotiate terms" for everything */
function actionForInsight(i: Insight, metrics: WeeklyMetricsJSON): string {
  switch (i.type) {
    case "price_spike":
      return `Review ${i.ingredientName} supplier pricing — compare against backup suppliers.`;
    case "usage_anomaly":
      return `Audit ${i.ingredientName} prep quantities and portioning against recipe spec.`;
    case "compound_issue":
      return `Priority: ${i.ingredientName} needs both supplier review and prep audit — combined ${aud(i.impactAud)} impact.`;
    case "cost_target_breach": {
      const gapPct = metrics.foodCostRealPct - metrics.foodCostTargetPct;
      return `Focus on the top margin-drop items to close the ${pct(gapPct)} gap toward the ${pct(metrics.foodCostTargetPct)} target.`;
    }
    default:
      return i.actionable;
  }
}

/** Max operational signals to render when DCI is LOW */
const MAX_SIGNALS_LOW_DCI = 3;

// ─── Trend summary (shared by both narratives) ──────────────────────────────

function composeTrendSummary(insights: Insight[]): string | null {
  const trendInsights = byType(
    insights,
    "wow_revenue",
    "wow_fc_trend",
    "wow_variance_trend",
    "ingredient_price_drift",
    "multi_week_fc_trend",
    "multi_week_price_drift",
  );

  if (trendInsights.length === 0) return null;

  const lines: string[] = [];

  // Multi-week patterns first (most significant)
  const multiWeek = byType(insights, "multi_week_fc_trend", "multi_week_price_drift")
    .filter((m) => m.severity !== "informational");
  for (const m of multiWeek.slice(0, 2)) {
    lines.push(m.headline + ".");
  }

  // WoW headlines (max 3)
  const wowInsights = byType(insights, "wow_revenue", "wow_fc_trend", "wow_variance_trend");
  for (const w of wowInsights.slice(0, 3)) {
    lines.push(w.headline + ".");
  }

  // Ingredient price drifts (max 2 notable ones)
  const drifts = byType(insights, "ingredient_price_drift")
    .filter((d) => d.severity === "notable" || d.impactAud > 10);
  for (const d of drifts.slice(0, 2)) {
    lines.push(d.headline + ".");
  }

  if (lines.length === 0) return null;
  return "Trends: " + lines.join(" ");
}

// ─── Owner Narrative ─────────────────────────────────────────────────────────
// Tone: professional, financially literate. Structure adapts to findings.

export function generateOwnerNarrative(
  metrics: WeeklyMetricsJSON,
  priorMetrics?: WeeklyMetricsJSON | null,
  priorWeeks?: WeeklyMetricsJSON[],
): string {
  const insights = deriveInsights(metrics, priorMetrics, priorWeeks);
  const parts: string[] = [];

  // ── Data confidence caveat (always first if present) ──────────────
  const coverageGaps = byType(insights, "coverage_gap");
  const dciGap = coverageGaps.find((g) => !g.ingredientId); // system-level DCI gap
  const ingredientGaps = coverageGaps.filter((g) => g.ingredientId); // per-ingredient gaps

  if (dciGap) {
    parts.push(
      dciGap.severity === "critical"
        ? "WARNING: " + dciGap.headline + ". " + dciGap.explanation
        : "Note: " + dciGap.explanation
    );
  }

  if (ingredientGaps.length > 0) {
    const names = ingredientGaps.map((g) => g.ingredientName).join(", ");
    const totalUnattributed = ingredientGaps.reduce((sum, g) => sum + g.impactAud, 0);
    parts.push(
      `Data quality: ${ingredientGaps.length} ingredient${ingredientGaps.length > 1 ? "s have" : " has"} purchases but no recipe — ${names} — ${aud(totalUnattributed)} total unattributed cost.`
    );
  }

  // ── Opening: financial result ─────────────────────────────────────
  const varianceDesc =
    metrics.varianceDirection === "OVER"
      ? `${aud(metrics.varianceAud)} above theoretical`
      : metrics.varianceDirection === "UNDER"
        ? `${aud(Math.abs(metrics.varianceAud))} below theoretical`
        : "on theoretical target";

  const fc = fcLabel(metrics);
  parts.push(
    `Week ending ${metrics.weekEnd}: revenue ${aud(metrics.salesTotal)}, real food cost ${pct(metrics.foodCostRealPct)} vs theoretical ${pct(metrics.foodCostTheoreticalPct)}${fc} — ${varianceDesc}.`
  );

  // ── Trend context (if prior week available) ───────────────────────
  const trendSummary = composeTrendSummary(insights);
  if (trendSummary) {
    parts.push(trendSummary);
  }

  // ── Core body: adapt based on what insights found ─────────────────
  const criticalInsights = critical(insights);
  const notableInsights = notable(insights);
  const compounds = byType(insights, "compound_issue");
  const priceSpikes = byType(insights, "price_spike");
  const usageAnomalies = byType(insights, "usage_anomaly");
  const costBreach = byType(insights, "cost_target_breach");
  const efficiencyWins = byType(insights, "efficiency_win");
  const positiveInsights = byType(insights, "positive_trend");

  // Signal cap: when DCI is LOW, limit operational signals to avoid false authority
  const maxSignals = metrics.dci === "LOW" ? MAX_SIGNALS_LOW_DCI : Infinity;
  let signalCount = 0;

  // Compound issues get top billing — they're the most actionable
  if (compounds.length > 0 && signalCount < maxSignals) {
    const capped = compounds.slice(0, Math.min(2, maxSignals - signalCount));
    const lines = capped.map((c) => c.headline + ". " + actionForInsight(c, metrics));
    parts.push("Priority alerts: " + lines.join(" "));
    signalCount += capped.length;
  }

  // Then remaining price/usage that aren't already covered by compounds
  const compoundIds = new Set(compounds.map((c) => c.ingredientId));
  const alertLines: string[] = [];

  for (const spike of priceSpikes.slice(0, 2)) {
    if (signalCount >= maxSignals) break;
    if (spike.ingredientId && compoundIds.has(spike.ingredientId)) continue;
    alertLines.push(`${spike.headline}. ${actionForInsight(spike, metrics)}`);
    signalCount++;
  }

  for (const anomaly of usageAnomalies.slice(0, 2)) {
    if (signalCount >= maxSignals) break;
    if (anomaly.ingredientId && compoundIds.has(anomaly.ingredientId)) continue;
    alertLines.push(`${anomaly.headline}. ${actionForInsight(anomaly, metrics)}`);
    signalCount++;
  }

  if (alertLines.length > 0) {
    parts.push("Key findings: " + alertLines.join(" "));
  }

  // Cost target breach (if not already obvious from above)
  if (costBreach.length > 0 && signalCount < maxSignals && compounds.length === 0 && priceSpikes.length === 0) {
    parts.push(costBreach[0].headline + ". " + actionForInsight(costBreach[0], metrics));
    signalCount++;
  }

  // Wins — only if there's room and something positive to say
  if (efficiencyWins.length > 0) {
    parts.push(efficiencyWins[0].headline + ". " + efficiencyWins[0].explanation);
  } else if (positiveInsights.length > 0 && criticalInsights.length < 3) {
    const winTexts = positiveInsights
      .slice(0, 2)
      .map((w) => w.headline)
      .join("; ");
    parts.push("Positive signals: " + winTexts + ".");
  }

  // Actions summary — derived from top actionable insights (typed per signal)
  const actionableInsights = [...criticalInsights, ...notableInsights]
    .filter((i) =>
      i.type !== "coverage_gap" &&
      i.type !== "variance_summary" &&
      !i.type.startsWith("wow_") &&
      i.type !== "ingredient_price_drift"
    )
    .slice(0, 3);

  if (actionableInsights.length > 0) {
    const actions = actionableInsights.map((i) => actionForInsight(i, metrics));
    parts.push("Actions: " + actions.join(" "));
  }

  // Closing — savings potential
  if (metrics.potentialSavingsAud > 0) {
    parts.push(
      `Executing these actions could recover up to ${aud(metrics.potentialSavingsAud)} this week.`
    );
  }

  return parts.join("\n\n");
}

// ─── Chef Narrative ──────────────────────────────────────────────────────────
// Tone: collaborative, respectful. No blame words. Structure adapts to findings.

export function generateChefNarrative(
  metrics: WeeklyMetricsJSON,
  priorMetrics?: WeeklyMetricsJSON | null,
  priorWeeks?: WeeklyMetricsJSON[],
): string {
  const insights = deriveInsights(metrics, priorMetrics, priorWeeks);
  const parts: string[] = [];

  // ── DCI note (LOW + MEDIUM — chef needs data confidence context) ──
  const chefCoverageGaps = byType(insights, "coverage_gap");
  const chefDciGap = chefCoverageGaps.find((g) => !g.ingredientId);
  const chefIngredientGaps = chefCoverageGaps.filter((g) => g.ingredientId);

  if (chefDciGap && chefDciGap.severity === "critical") {
    parts.push("Note: purchase data for this week is partial — numbers below are estimates only.");
  } else if (chefDciGap && chefDciGap.severity === "informational") {
    parts.push("Note: some purchase data gaps may affect accuracy — treat figures as directional.");
  }

  if (chefIngredientGaps.length > 0) {
    const names = chefIngredientGaps.map((g) => g.ingredientName).join(", ");
    parts.push(`Note: ${chefIngredientGaps.length} ingredient${chefIngredientGaps.length > 1 ? "s need" : " needs"} recipes added (${names}) — see admin for details.`);
  }

  // ── Opening: acknowledge the team ─────────────────────────────────
  const chefFc = fcLabel(metrics);
  parts.push(
    `The kitchen put out ${aud(metrics.salesTotal)} this week with food cost at ${pct(metrics.foodCostRealPct)}${chefFc}. Here's what stands out.`
  );

  // ── Trend context (collaborative framing) ─────────────────────────
  const wowFC = byType(insights, "wow_fc_trend");
  const drifts = byType(insights, "ingredient_price_drift")
    .filter((d) => d.severity === "notable");

  if (wowFC.length > 0 || drifts.length > 0) {
    const trendLines: string[] = [];
    if (wowFC.length > 0) {
      trendLines.push(wowFC[0].headline);
    }
    for (const d of drifts.slice(0, 2)) {
      trendLines.push(`${d.ingredientName} pricing shifted — ${d.explanation.split(",")[0]}`);
    }
    parts.push("Trend context: " + trendLines.join(". ") + ".");
  }

  // ── Opportunities: adapt based on findings ────────────────────────
  const compounds = byType(insights, "compound_issue");
  const priceSpikes = byType(insights, "price_spike");
  const usageAnomalies = byType(insights, "usage_anomaly");
  const efficiencyWins = byType(insights, "efficiency_win");
  const positiveInsights = byType(insights, "positive_trend");

  const oppLines: string[] = [];
  const coveredIds = new Set<string>();

  // Compound issues first — reframed collaboratively
  for (const c of compounds.slice(0, 2)) {
    oppLines.push(
      `${c.ingredientName}: both ordering and portioning can be tightened here — combined opportunity of ${aud(c.impactAud)}.`
    );
    if (c.ingredientId) coveredIds.add(c.ingredientId);
  }

  // Usage anomalies — framed as portioning opportunities
  for (const a of usageAnomalies.slice(0, 2)) {
    if (a.ingredientId && coveredIds.has(a.ingredientId)) continue;
    oppLines.push(
      `${a.ingredientName}: there's a ${a.headline.match(/[\d.]+%/)?.[0] ?? ""} quantity difference vs recipe targets — tightening portioning here could save ${aud(a.impactAud)}.`
    );
    if (a.ingredientId) coveredIds.add(a.ingredientId);
  }

  // Price spikes — reframed as ordering adjustment
  for (const s of priceSpikes.slice(0, 1)) {
    if (s.ingredientId && coveredIds.has(s.ingredientId)) continue;
    oppLines.push(
      `${s.ingredientName}: adjusting ordering to reflect current pricing could recover ${aud(s.impactAud)}/week.`
    );
  }

  // Signal cap: when DCI is LOW, limit to avoid false authority
  const cappedOppLines = metrics.dci === "LOW"
    ? oppLines.slice(0, MAX_SIGNALS_LOW_DCI)
    : oppLines;

  if (cappedOppLines.length > 0) {
    parts.push("Opportunities:\n" + cappedOppLines.map((o) => `- ${o}`).join("\n"));
  }

  // ── Wins ──────────────────────────────────────────────────────────
  if (efficiencyWins.length > 0) {
    parts.push("What's working: " + efficiencyWins[0].headline + ".");
  } else if (positiveInsights.length > 0) {
    const winTexts = positiveInsights
      .slice(0, 2)
      .map((w) => w.headline + (w.impactAud > 0 ? ` — ${aud(w.impactAud)} positive` : ""))
      .join("; ");
    parts.push("What's working: " + winTexts + ".");
  }

  // ── Weekly focus: single priority ─────────────────────────────────
  const actionable = [...byType(insights, "compound_issue", "usage_anomaly", "price_spike")]
    .filter((i) => i.severity !== "informational");

  if (actionable.length > 0) {
    const top = actionable[0];
    const topAction = actionForInsight(top, metrics);
    parts.push(
      `This week's focus: ${top.ingredientName ?? "top opportunity"} — ${topAction.charAt(0).toLowerCase() + topAction.slice(1)}`
    );
  } else if (metrics.varianceDirection === "UNDER") {
    parts.push(
      `This week's focus: maintain current efficiency — food cost is ${aud(Math.abs(metrics.varianceAud))} below theoretical.`
    );
  } else {
    parts.push(
      `This week's focus: keep food cost moving toward the ${pct(metrics.foodCostTargetPct)} target — the team is close.`
    );
  }

  return parts.join("\n\n");
}
