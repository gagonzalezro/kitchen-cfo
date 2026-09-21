// src/domain/insights/derive.ts
// Kitchen CFO AI-v2 — Insight Engine
// Pure function: WeeklyMetricsJSON → Insight[]
// Zero I/O, zero LLM. Lives in domain/ so it stays testable.

import type { WeeklyMetricsJSON } from "@/domain/types";
import type { Insight, InsightSeverity } from "./types";
import { RULES } from "@/domain/config/rules";
import { inlineAud as aud, inlinePct as pct } from "@/lib/format";

// ─── Main ───────────────────────────────────────────────────────────────────

/**
 * Derive structured insights from weekly metrics.
 * @param metrics - Current week's metrics
 * @param priorMetrics - Immediate prior week (for WoW comparison)
 * @param priorWeeks - Older weeks newest-first (for multi-week trend detection), optional
 */
export function deriveInsights(
  metrics: WeeklyMetricsJSON,
  priorMetrics?: WeeklyMetricsJSON | null,
  priorWeeks?: WeeklyMetricsJSON[],
): Insight[] {
  const insights: Insight[] = [];

  // Track which ingredients have been flagged for both price + usage
  const priceIssueIds = new Set<string>();
  const usageIssueIds = new Set<string>();

  // ── 1. Price spikes (from topMarginDrops) ─────────────────────────────
  // Ingredients with negligible theoretical consumption = data gap, not operational signal
  const coverageGapIds = new Set(
    metrics.ingredientBreakdown
      .filter((i) => i.theoreticalConsumptionAP < RULES.COVERAGE_GAP_THEORETICAL_EPSILON)
      .map((i) => i.ingredientId),
  );

  for (const drop of metrics.topMarginDrops) {
    if (coverageGapIds.has(drop.ingredientId)) {
      insights.push({
        type: "coverage_gap",
        severity: drop.weeklyImpactAud > 100 ? "notable" : "informational",
        ingredientId: drop.ingredientId,
        ingredientName: drop.ingredientName,
        headline: `${drop.ingredientName} has purchases but no recipe — ${aud(drop.weeklyImpactAud)} unattributed`,
        explanation:
          "This ingredient was purchased this week but has no active recipe. The full purchase cost appears as variance because there is no theoretical baseline.",
        actionable: `Add or complete the recipe/mapping for ${drop.ingredientName} to enable accurate variance tracking.`,
        impactAud: drop.weeklyImpactAud,
      });
      continue;
    }

    const severity: InsightSeverity =
      drop.weeklyImpactAud > 100 ? "critical" : "notable";

    // Classify by price movement — only flag as price_spike when price genuinely rose.
    // Consistent with RULES.PRICE_VARIANCE_THRESHOLD_PCT (5%).
    const isGenuinePriceSpike = drop.priceChangePct > 5;
    const isPriceImproved = drop.priceChangePct < -5;

    if (isGenuinePriceSpike) {
      priceIssueIds.add(drop.ingredientId);

      insights.push({
        type: "price_spike",
        severity,
        ingredientId: drop.ingredientId,
        ingredientName: drop.ingredientName,
        headline: `${drop.ingredientName} cost variance ${aud(drop.weeklyImpactAud)} above theoretical`,
        explanation: `AP price moved ${pct(Math.abs(drop.priceChangePct))}, adding ${aud(drop.weeklyImpactAud)} to this week's food cost.`,
        actionable: `Review ${drop.ingredientName} supplier pricing or negotiate current invoice terms.`,
        impactAud: drop.weeklyImpactAud,
      });
    } else {
      // Price flat or improved — issue is ordering volume above recipe expectation
      const explanation = isPriceImproved
        ? `Supplier price improved ${pct(Math.abs(drop.priceChangePct))} — but ordering volume drove actual spend ${aud(drop.weeklyImpactAud)} above recipe expectation.`
        : `No price change — actual spend exceeded theoretical by ${aud(drop.weeklyImpactAud)} due to ordering volume above recipe expectation.`;

      insights.push({
        type: "over_purchase",
        severity,
        ingredientId: drop.ingredientId,
        ingredientName: drop.ingredientName,
        headline: `${drop.ingredientName} cost variance ${aud(drop.weeklyImpactAud)} above theoretical`,
        explanation,
        actionable: `Review ${drop.ingredientName} ordering quantities — compare against recipe targets and reduce par levels.`,
        impactAud: drop.weeklyImpactAud,
      });
    }
  }

  // ── 2. Usage anomalies (from purchaseExcessFlags) ──────────────────────────────
  for (const flag of metrics.purchaseExcessFlags ?? []) {
    usageIssueIds.add(flag.ingredientId);

    const severity: InsightSeverity =
      flag.estimatedExcessAud > 80 ? "critical" : "notable";

    insights.push({
      type: "usage_anomaly",
      severity,
      ingredientId: flag.ingredientId,
      ingredientName: flag.ingredientName,
      headline: `${flag.ingredientName} purchases ${pct(flag.excessPct)} above recipe target`,
      explanation: `Purchased ${flag.purchasedAP_kg.toFixed(1)} vs theoretical ${flag.theoreticalAP_kg.toFixed(1)} — difference of ${flag.differenceKg.toFixed(1)} base units, estimated ${aud(flag.estimatedExcessAud)} impact. Note: this is purchase excess vs theoretical, NOT confirmed waste. Requires stock counts to confirm waste.`,
      actionable: `Audit ${flag.ingredientName} prep quantities and portioning against recipe specs. Verify with stock count.`,
      impactAud: flag.estimatedExcessAud,
    });
  }

  // ── 3. Compound issues (both price + usage on same ingredient) ────────
  for (const id of priceIssueIds) {
    if (!usageIssueIds.has(id)) continue;

    const drop = metrics.topMarginDrops.find((d) => d.ingredientId === id);
    const flag = metrics.purchaseExcessFlags?.find((f) => f.ingredientId === id);
    if (!drop || !flag) continue;

    const combinedImpact = drop.weeklyImpactAud + flag.estimatedExcessAud;

    insights.push({
      type: "compound_issue",
      severity: "critical",
      ingredientId: id,
      ingredientName: drop.ingredientName,
      headline: `${drop.ingredientName} has both price and usage pressure — combined ${aud(combinedImpact)} impact`,
      explanation: `Price variance adds ${aud(drop.weeklyImpactAud)} while purchase excess adds ${aud(flag.estimatedExcessAud)}. Addressing either signal alone leaves the other active.`,
      actionable: `Prioritize ${drop.ingredientName} — renegotiate supplier terms and tighten prep quantities in the same cycle.`,
      impactAud: combinedImpact,
    });
  }

  // ── 4. Cost target breach ─────────────────────────────────────────────
  if (metrics.foodCostRealPct > metrics.foodCostTargetPct) {
    const gapPct = metrics.foodCostRealPct - metrics.foodCostTargetPct;
    const gapAud =
      (gapPct / 100) * metrics.salesTotal;

    const severity: InsightSeverity =
      gapPct > 5 ? "critical" : gapPct > 2 ? "notable" : "informational";

    insights.push({
      type: "cost_target_breach",
      severity,
      headline: `Food cost ${pct(metrics.foodCostRealPct)} exceeds ${pct(metrics.foodCostTargetPct)} target by ${pct(gapPct)}`,
      explanation: `The gap represents approximately ${aud(gapAud)} against this week's revenue of ${aud(metrics.salesTotal)}.`,
      actionable: `Focus on the top margin-drop ingredients to close the ${pct(gapPct)} gap toward the ${pct(metrics.foodCostTargetPct)} target.`,
      impactAud: gapAud,
    });
  }

  // ── 5. Coverage gaps (DCI-driven) ─────────────────────────────────────
  if (metrics.dci === "LOW") {
    insights.push({
      type: "coverage_gap",
      severity: "critical",
      headline: "Data confidence is LOW — treat all metrics as estimates",
      explanation: metrics.dciReasons.join(". ") + ".",
      actionable: "Import more sales and purchase data before acting on these numbers.",
      impactAud: 0,
    });
  } else if (metrics.dci === "MEDIUM") {
    insights.push({
      type: "coverage_gap",
      severity: "informational",
      headline: "Some data gaps may affect accuracy",
      explanation: metrics.dciReasons.join(". ") + ".",
      actionable: "Fill purchase gaps to sharpen the next report.",
      impactAud: 0,
    });
  }

  // ── 6. Positive trends / efficiency wins ──────────────────────────────
  // varianceAud is null when theoretical baseline is unavailable — no win signal then.
  const varianceAudOrNull = metrics.varianceAud;
  if (
    metrics.varianceDirection === "UNDER" &&
    varianceAudOrNull != null &&
    Math.abs(varianceAudOrNull) > 20
  ) {
    insights.push({
      type: "efficiency_win",
      severity: "informational",
      headline: `Actual food cost ${aud(Math.abs(varianceAudOrNull))} below theoretical`,
      explanation: `Real FC% ${pct(metrics.foodCostRealPct)} came in under the theoretical ${pct(metrics.foodCostTheoreticalPct)} — the kitchen is running tighter than the recipe model predicts.`,
      actionable: "Maintain current efficiency. Consider whether recipes need recalibration to reflect actual usage.",
      impactAud: Math.abs(varianceAudOrNull),
    });
  }

  for (const win of metrics.wins.slice(0, 3)) {
    insights.push({
      type: "positive_trend",
      severity: "informational",
      ingredientName: win.metric.split(":")[0],
      headline: win.metric,
      explanation: win.impactAud
        ? `This ingredient came in ${aud(win.impactAud)} under theoretical cost.`
        : "Positive signal from this week's operation.",
      actionable: "Keep current approach — this is working.",
      impactAud: win.impactAud ?? 0,
    });
  }

  // ── 7. Week-over-week trends (from wow* fields) ──────────────────────
  // Suppress when prior week had insufficient sales days for a meaningful baseline
  const suppressWoW =
    priorMetrics != null &&
    priorMetrics.salesDaysCount < RULES.WOW_MIN_PRIOR_SALES_DAYS;

  if (!suppressWoW && metrics.wowSalesChangePct != null) {
    const changePct = metrics.wowSalesChangePct;
    const direction = changePct > 0 ? "up" : changePct < 0 ? "down" : "flat";
    const severity: InsightSeverity =
      Math.abs(changePct) > 15 ? "notable" : "informational";

    insights.push({
      type: "wow_revenue",
      severity,
      headline: `Revenue ${direction} ${pct(Math.abs(changePct))} vs prior week`,
      explanation:
        direction === "up"
          ? `Sales grew from prior week to ${aud(metrics.salesTotal)} this week.`
          : direction === "down"
            ? `Sales declined to ${aud(metrics.salesTotal)} this week from a higher prior week.`
            : `Sales held steady at ${aud(metrics.salesTotal)}.`,
      actionable:
        direction === "down" && Math.abs(changePct) > 10
          ? "Investigate whether the revenue drop is seasonal, menu-driven, or operational."
          : "Monitor the trend over the next 1-2 weeks.",
      impactAud: Math.abs((changePct / 100) * metrics.salesTotal),
    });
  }

  if (!suppressWoW && metrics.wowFoodCostPtChange != null) {
    const ptChange = metrics.wowFoodCostPtChange;
    const direction = ptChange > 0 ? "up" : ptChange < 0 ? "down" : "flat";
    const severity: InsightSeverity =
      Math.abs(ptChange) > 2 ? "notable" : "informational";

    if (Math.abs(ptChange) >= 0.5) {
      insights.push({
        type: "wow_fc_trend",
        severity,
        headline: `Food cost ${direction} ${pct(Math.abs(ptChange))} points vs prior week`,
        explanation: `Real FC% moved from ${pct(metrics.foodCostRealPct - ptChange)} to ${pct(metrics.foodCostRealPct)}.`,
        actionable:
          ptChange > 2
            ? "FC% is rising — check if recent purchase prices or usage patterns changed."
            : ptChange < -1
              ? "FC% improved — validate whether the drop is sustainable or due to timing."
              : "Monitor the trend.",
        impactAud: Math.abs((ptChange / 100) * metrics.salesTotal),
      });
    }
  }

  if (!suppressWoW && metrics.wowVarianceAudChange != null) {
    const audChange = metrics.wowVarianceAudChange;

    if (Math.abs(audChange) > 30) {
      const direction = audChange > 0 ? "increased" : "decreased";

      insights.push({
        type: "wow_variance_trend",
        severity: Math.abs(audChange) > 100 ? "notable" : "informational",
        headline: `Variance ${direction} by ${aud(audChange)} vs prior week`,
        explanation: `The gap between actual and theoretical spending ${direction} by ${aud(audChange)} compared to last week.`,
        actionable:
          audChange > 0
            ? "The cost gap is widening — prioritize the top margin-drop actions."
            : "The cost gap is narrowing — current actions are working.",
        impactAud: Math.abs(audChange),
      });
    }
  }

  // ── 8. Ingredient price drift (compare current vs prior ingredientBreakdown)
  if (priorMetrics?.ingredientBreakdown) {
    const priorMap = new Map(
      priorMetrics.ingredientBreakdown.map((i) => [i.ingredientId, i]),
    );

    for (const curr of metrics.ingredientBreakdown) {
      const prev = priorMap.get(curr.ingredientId);
      if (!prev || prev.currentPriceAP <= 0) continue;

      const priceDelta = curr.currentPriceAP - prev.currentPriceAP;
      const priceDeltaPct = (priceDelta / prev.currentPriceAP) * 100;

      // Only flag if price moved more than 5%
      if (Math.abs(priceDeltaPct) < 5) continue;

      const weeklyImpact =
        Math.abs(priceDelta) * curr.theoreticalConsumptionAP;

      const direction = priceDelta > 0 ? "up" : "down";
      const severity: InsightSeverity =
        Math.abs(priceDeltaPct) > 15 ? "notable" : "informational";

      insights.push({
        type: "ingredient_price_drift",
        severity,
        ingredientId: curr.ingredientId,
        ingredientName: curr.ingredientName,
        headline: `${curr.ingredientName} AP price ${direction} ${pct(Math.abs(priceDeltaPct))} vs prior week`,
        explanation: `Price moved from ${aud(prev.currentPriceAP)}/${prev.baseUnit.toLowerCase()} to ${aud(curr.currentPriceAP)}/${curr.baseUnit.toLowerCase()}, estimated weekly impact ${aud(weeklyImpact)}.`,
        actionable:
          priceDelta > 0
            ? `Compare ${curr.ingredientName} across suppliers or adjust par levels for the new price.`
            : `${curr.ingredientName} pricing improved — lock in the rate if possible.`,
        impactAud: weeklyImpact,
      });
    }
  }

  // ── 9. Multi-week trends (consecutive pattern detection) ─────────────
  if (priorWeeks && priorWeeks.length >= 1) {
    // Build FC% series: [current, prior, prior-1, prior-2, ...]
    const allMetrics = [metrics, ...(priorMetrics ? [priorMetrics] : []), ...priorWeeks];
    const fcSeries = allMetrics.map((m) => m.foodCostRealPct);

    // Detect consecutive FC% direction (rising or falling)
    if (fcSeries.length >= 3) {
      let risingCount = 0;
      let fallingCount = 0;

      for (let i = 0; i < fcSeries.length - 1; i++) {
        const diff = fcSeries[i] - fcSeries[i + 1];
        if (diff > 0.3) {
          risingCount++;
        } else {
          break;
        }
      }

      if (risingCount < 2) {
        for (let i = 0; i < fcSeries.length - 1; i++) {
          const diff = fcSeries[i] - fcSeries[i + 1];
          if (diff < -0.3) {
            fallingCount++;
          } else {
            break;
          }
        }
      }

      if (risingCount >= 2) {
        const weeks = risingCount + 1;
        const totalRise = fcSeries[0] - fcSeries[risingCount];

        insights.push({
          type: "multi_week_fc_trend",
          severity: risingCount >= 3 ? "critical" : "notable",
          headline: `Food cost rising ${weeks} consecutive weeks (+${pct(totalRise)} total)`,
          explanation: `FC% moved from ${pct(fcSeries[risingCount])} to ${pct(fcSeries[0])} over ${weeks} weeks. This is a sustained pattern, not a one-week fluctuation.`,
          actionable: "Investigate structural causes — supplier pricing, recipe yield, or portioning drift — rather than treating this as a single-week anomaly.",
          impactAud: (totalRise / 100) * metrics.salesTotal,
        });
      } else if (fallingCount >= 2) {
        const weeks = fallingCount + 1;
        const totalDrop = fcSeries[fallingCount] - fcSeries[0];

        insights.push({
          type: "multi_week_fc_trend",
          severity: "informational",
          headline: `Food cost improving ${weeks} consecutive weeks (-${pct(totalDrop)} total)`,
          explanation: `FC% dropped from ${pct(fcSeries[fallingCount])} to ${pct(fcSeries[0])} over ${weeks} weeks. Current operational approach is working.`,
          actionable: "Sustain current purchasing and prep practices. Consider locking in supplier rates while prices are favorable.",
          impactAud: (totalDrop / 100) * metrics.salesTotal,
        });
      }
    }

    // Detect multi-week ingredient price drift
    if (priorWeeks.length >= 1 && priorMetrics) {
      const weeksSeries = [metrics, priorMetrics, ...priorWeeks];

      // Build price history per ingredient using js-index-maps pattern
      const priceHistory = new Map<string, { name: string; prices: number[] }>();

      for (const week of weeksSeries) {
        for (const ing of week.ingredientBreakdown) {
          if (ing.currentPriceAP <= 0) continue;

          const existing = priceHistory.get(ing.ingredientId);
          if (existing) {
            existing.prices.push(ing.currentPriceAP);
          } else {
            priceHistory.set(ing.ingredientId, {
              name: ing.ingredientName,
              prices: [ing.currentPriceAP],
            });
          }
        }
      }

      for (const [ingId, history] of priceHistory) {
        if (history.prices.length < 3) continue;

        // Check for consecutive rises
        let consecutiveRises = 0;
        for (let i = 0; i < history.prices.length - 1; i++) {
          const changePct =
            ((history.prices[i] - history.prices[i + 1]) / history.prices[i + 1]) * 100;
          if (changePct > 3) {
            consecutiveRises++;
          } else {
            break;
          }
        }

        if (consecutiveRises >= 2) {
          const weeks = consecutiveRises + 1;
          const oldest = history.prices[consecutiveRises];
          const current = history.prices[0];
          const totalChangePct = ((current - oldest) / oldest) * 100;

          insights.push({
            type: "multi_week_price_drift",
            severity: totalChangePct > 20 ? "critical" : "notable",
            ingredientId: ingId,
            ingredientName: history.name,
            headline: `${history.name} AP price rising ${weeks} consecutive weeks (+${pct(totalChangePct)} total)`,
            explanation: `Price moved from ${aud(oldest)} to ${aud(current)} over ${weeks} weeks. This is a persistent trend, not a one-off invoice variance.`,
            actionable: `Evaluate alternative suppliers for ${history.name} or adjust menu pricing to absorb the sustained cost increase.`,
            impactAud: Math.abs(current - oldest) * (metrics.ingredientBreakdown.find((b) => b.ingredientId === ingId)?.theoreticalConsumptionAP ?? 0),
          });
        }
      }
    }
  }

  // ── 10. Overall variance summary ──────────────────────────────────────
  // aud() renders "n/a" when baseline is unavailable — honest by default.
  insights.push({
    type: "variance_summary",
    severity: "informational",
    headline: `Weekly variance: ${metrics.varianceDirection === "OVER" ? "+" : metrics.varianceDirection === "UNDER" ? "-" : ""}${aud(metrics.varianceAud)} (${metrics.varianceDirection})`,
    explanation: `Revenue ${aud(metrics.salesTotal)}, real FC ${pct(metrics.foodCostRealPct)} vs theoretical ${pct(metrics.foodCostTheoreticalPct)}. Recoverable margin: ${aud(metrics.recoverableMarginAud ?? metrics.potentialSavingsAud)}.`,
    actionable:
      (metrics.recoverableMarginAud ?? metrics.potentialSavingsAud) > 0
        ? `Executing the top actions could recover up to ${aud(metrics.recoverableMarginAud ?? metrics.potentialSavingsAud)} this week.`
        : "No material savings signal this week.",
    impactAud: Math.abs(metrics.varianceAud ?? 0),
  });

  // ── Sort: critical first, then by impact ──────────────────────────────
  const severityOrder: Record<InsightSeverity, number> = {
    critical: 0,
    notable: 1,
    informational: 2,
  };

  insights.sort((a, b) => {
    const sev = severityOrder[a.severity] - severityOrder[b.severity];
    if (sev !== 0) return sev;
    return b.impactAud - a.impactAud;
  });

  return insights;
}
