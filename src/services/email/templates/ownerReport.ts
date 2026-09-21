// src/services/email/templates/ownerReport.ts
// ProfitLens — Owner Report Email (HTML) — Zero-Login Monday Brief
// Strategy: email is 100% self-contained. Operator reads on phone, zero click-through needed.
// Sections: header → DCI banner → headline variance → root cause split →
//           KPI grid → top 2 actions → top cost alerts → narrative → dual CTA.
// Rules: max 640px, HTML tables for layout, inline styles only, no external images.

import type { WeeklyMetricsJSON } from "@/domain/types";
import { formatAud, formatPct, emailDualCta } from "./helpers";
import { escapeHtml } from "@/lib/sanitize";

export function ownerReportHtml(
  metrics: WeeklyMetricsJSON,
  narrative: string,
  reportId: string
): string {
  const dciColor = metrics.dci === "HIGH" ? "#14713a" : metrics.dci === "MEDIUM" ? "#b45309" : "#991b1b";
  const dciLabel = metrics.dci === "HIGH" ? "HIGH — Full confidence" : metrics.dci === "MEDIUM" ? "MEDIUM — Partial coverage" : "LOW — Verify before acting";
  const isOver = metrics.varianceDirection === "OVER";
  const isUnder = metrics.varianceDirection === "UNDER";
  const varianceColor = isOver ? "#991b1b" : isUnder ? "#14713a" : "#5f6b7a";
  const varianceLabel = metrics.varianceAud == null ? "baseline unavailable" : isOver ? `+${formatAud(metrics.varianceAud ?? 0)} above plan` : isUnder ? `${formatAud(Math.abs(metrics.varianceAud ?? 0))} under plan` : "On plan";
  const fcOver = metrics.foodCostRealPct > metrics.foodCostTargetPct;

  // --- HEADLINE VARIANCE (zero-login brief) ---
  // Human-readable: "-$1,420 AUD food cost drift this week (DCI: HIGH)"
  const headlineSign = isOver ? "+" : isUnder ? "-" : "";
  const headlineAmt = formatAud(metrics.varianceAud ?? 0);
  const headlineDrift = metrics.varianceAud == null
    ? `Baseline unavailable — no theoretical to compare against this week`
    : isOver
    ? `${headlineSign}${headlineAmt} food cost over plan this week`
    : isUnder
    ? `${headlineSign}${headlineAmt} food cost under plan — strong week`
    : "Food cost on plan this week";
  const headlineBg = isOver ? "#fff5f5" : isUnder ? "#f0fdf4" : "#f8fbfa";
  const headlineBorder = isOver ? "#fca5a5" : isUnder ? "#86efac" : "#dfe7e4";
  const headlineTextColor = isOver ? "#991b1b" : isUnder ? "#14713a" : "#374151";

  // --- ROOT CAUSE SPLIT (price spike vs usage drift) ---
  const vb = metrics.varianceBreakdown;
  const hasRootCause = vb !== null && vb !== undefined;
  const priceVarAud = hasRootCause ? Math.max(0, vb!.priceVarianceAud) : 0;
  const usageVarAud = hasRootCause ? Math.max(0, vb!.usageVarianceAud) : 0;
  const unexplainedAud = hasRootCause ? Math.max(0, vb!.unexplainedAud) : 0;
  const totalVarForPct = priceVarAud + usageVarAud + unexplainedAud || 1;
  const priceBarPct = Math.round((priceVarAud / totalVarForPct) * 100);
  const usageBarPct = Math.round((usageVarAud / totalVarForPct) * 100);

  // Top price spike ingredient for the root cause label
  const topPriceSpike = metrics.priceVarianceDetails?.[0] ?? null;
  const topUsageDrift = metrics.usageVarianceDetails?.[0] ?? null;
  const priceRootLabel = topPriceSpike
    ? `Supplier overcharge — ${escapeHtml(topPriceSpike.ingredientName)} (+${topPriceSpike.priceDeltaPct.toFixed(0)}%)`
    : "Supplier price variance";
  const usageRootLabel = topUsageDrift
    ? `Kitchen drift — ${escapeHtml(topUsageDrift.ingredientName)}`
    : "Usage / portioning drift";

  // --- TOP 2 CHEF ACTIONS (for operator at a glance) ---
  const topActions = metrics.suggestedChefActions.slice(0, 2);

  const paragraphs = narrative.split(/\n\n+/).filter(Boolean);
  const firstPara = paragraphs[0] ?? narrative;
  const restPara = paragraphs.slice(1).join("\n\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>ProfitLens — Weekly Report</title>
</head>
<body style="margin:0;padding:0;background:#f2f5f4;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f2f5f4;padding:32px 16px">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #d8e3de;max-width:600px">

<!-- HEADER -->
<tr><td style="background:#020617;padding:32px 32px 28px">
  <p style="margin:0 0 8px;color:#22c55e;font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:700">ProfitLens</p>
  <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.5px;line-height:1.2">${escapeHtml(metrics.restaurant)}</h1>
  <p style="margin:6px 0 0;color:#94a3b8;font-size:13px">Weekly Executive Brief &nbsp;·&nbsp; ${escapeHtml(metrics.weekStart)} – ${escapeHtml(metrics.weekEnd)}</p>
</td></tr>

<!-- DCI BANNER -->
<tr><td style="padding:12px 32px;background:#f8fbfa;border-bottom:1px solid #dfe7e4">
  <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td>
        <span style="display:inline-block;padding:3px 10px;border-radius:99px;background:${dciColor}18;color:${dciColor};font-size:12px;font-weight:700;letter-spacing:0.3px">DCI ${metrics.dciScore != null ? `${metrics.dciScore}% ` : ""}${dciLabel}</span>
      </td>
      ${metrics.dciReasons[0] ? `<td style="text-align:right;font-size:12px;color:#7a8d87">${escapeHtml(metrics.dciReasons[0])}</td>` : ""}
    </tr>
  </table>
</td></tr>

<!-- HEADLINE VARIANCE — Zero-Login Monday Brief -->
<tr><td style="padding:20px 32px 0">
  <div style="padding:16px 18px;border-radius:10px;border:2px solid ${headlineBorder};background:${headlineBg}">
    <p style="margin:0 0 4px;font-size:11px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">This Week&#39;s Variance</p>
    <p style="margin:0;font-size:20px;font-weight:800;color:${headlineTextColor};letter-spacing:-0.5px;line-height:1.2">${headlineDrift}</p>
    <p style="margin:6px 0 0;font-size:12px;color:#7a8d87">Confidence: DCI ${metrics.dci}${metrics.dciScore != null ? ` (${metrics.dciScore}%)` : ""}</p>
  </div>
</td></tr>

<!-- ROOT CAUSE SPLIT — Price Spike vs Usage Drift -->
${hasRootCause && (priceVarAud > 0 || usageVarAud > 0) ? `
<tr><td style="padding:16px 32px 0">
  <p style="margin:0 0 10px;font-size:11px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">Root Cause Split</p>
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #dfe7e4;border-radius:8px;overflow:hidden">
    <tr>
      <!-- Price spike -->
      <td width="50%" style="padding:14px 16px;border-right:1px solid #dfe7e4;vertical-align:top">
        <p style="margin:0 0 4px;font-size:10px;color:#b45309;text-transform:uppercase;letter-spacing:1px;font-weight:700">&#x1F4C8; Price Spike</p>
        <p style="margin:0;font-size:18px;font-weight:700;color:#b45309">${formatAud(priceVarAud)}</p>
        <p style="margin:4px 0 0;font-size:11px;color:#9aada8;line-height:1.4">${priceRootLabel}</p>
        ${priceBarPct > 0 ? `<div style="margin-top:8px;height:4px;background:#fef3c7;border-radius:99px;overflow:hidden"><div style="height:4px;width:${priceBarPct}%;background:#d97706;border-radius:99px"></div></div>` : ""}
      </td>
      <!-- Usage drift -->
      <td width="50%" style="padding:14px 16px;vertical-align:top">
        <p style="margin:0 0 4px;font-size:10px;color:#7c3aed;text-transform:uppercase;letter-spacing:1px;font-weight:700">&#x1F374; Usage Drift</p>
        <p style="margin:0;font-size:18px;font-weight:700;color:#7c3aed">${formatAud(usageVarAud)}</p>
        <p style="margin:4px 0 0;font-size:11px;color:#9aada8;line-height:1.4">${usageRootLabel}</p>
        ${usageBarPct > 0 ? `<div style="margin-top:8px;height:4px;background:#ede9fe;border-radius:99px;overflow:hidden"><div style="height:4px;width:${usageBarPct}%;background:#7c3aed;border-radius:99px"></div></div>` : ""}
      </td>
    </tr>
    ${unexplainedAud > 0 ? `
    <tr><td colspan="2" style="padding:8px 16px;background:#f8fbfa;border-top:1px solid #dfe7e4">
      <p style="margin:0;font-size:11px;color:#9aada8">Unexplained variance: ${formatAud(unexplainedAud)} — verify data coverage</p>
    </td></tr>` : ""}
  </table>
</td></tr>` : ""}

<!-- TOP 2 ACTIONS — Operational fixes, no login needed to read -->
${topActions.length > 0 ? `
<tr><td style="padding:16px 32px 0">
  <p style="margin:0 0 10px;font-size:11px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">This Week&#39;s Top Actions</p>
  <table width="100%" cellpadding="0" cellspacing="0" border="0">
    ${topActions.map((action, i) => `
    <tr>
      <td style="padding:0 0 8px;vertical-align:top">
        <div style="padding:12px 14px;border:1px solid ${i === 0 ? "#fcd7c8" : "#dfe7e4"};border-radius:8px;background:${i === 0 ? "#fff8f5" : "#f8fbfa"}">
          <span style="display:inline-block;min-width:20px;height:20px;border-radius:99px;background:${i === 0 ? "#99181820" : "#1f7a6318"};text-align:center;line-height:20px;font-size:11px;font-weight:700;color:${i === 0 ? "#991b1b" : "#1f7a63"};margin-right:8px;vertical-align:middle">${i + 1}</span><span style="font-size:13px;line-height:1.5;color:#1f2937;font-weight:${i === 0 ? "600" : "400"}">${escapeHtml(action)}</span>
        </div>
      </td>
    </tr>`).join("")}
  </table>
</td></tr>` : ""}

<!-- KPI GRID -->
<tr><td style="padding:24px 32px 0">
  <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td width="25%" style="padding:0 6px 0 0;vertical-align:top">
        <div style="background:#f8fbfa;border:1px solid #dfe7e4;border-radius:8px;padding:14px 14px 12px;text-align:left">
          <p style="margin:0;font-size:10px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">Sales</p>
          <p style="margin:6px 0 0;font-size:22px;font-weight:700;color:#1f2937;letter-spacing:-0.5px">${formatAud(metrics.salesTotal)}</p>
          <p style="margin:3px 0 0;font-size:11px;color:#9aada8">${metrics.salesDaysCount} days</p>
        </div>
      </td>
      <td width="25%" style="padding:0 6px;vertical-align:top">
        <div style="background:#f8fbfa;border:1px solid ${fcOver ? "#d97706" : "#dfe7e4"};border-radius:8px;padding:14px 14px 12px;text-align:left">
          <p style="margin:0;font-size:10px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">Food Cost</p>
          <p style="margin:6px 0 0;font-size:22px;font-weight:700;color:${fcOver ? "#b45309" : "#14713a"};letter-spacing:-0.5px">${formatPct(metrics.foodCostRealPct)}</p>
          <p style="margin:3px 0 0;font-size:11px;color:#9aada8">Target ${formatPct(metrics.foodCostTargetPct)}</p>
        </div>
      </td>
      <td width="25%" style="padding:0 6px;vertical-align:top">
        <div style="background:#f8fbfa;border:1px solid ${isOver ? "#dc2626" : "#dfe7e4"};border-radius:8px;padding:14px 14px 12px;text-align:left">
          <p style="margin:0;font-size:10px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">${isOver ? "Margin Leak" : "Efficiency"}</p>
          <p style="margin:6px 0 0;font-size:22px;font-weight:700;color:${varianceColor};letter-spacing:-0.5px">${formatAud(metrics.varianceAud ?? 0)}</p>
          <p style="margin:3px 0 0;font-size:11px;color:#9aada8">${varianceLabel}</p>
        </div>
      </td>
      <td width="25%" style="padding:0 0 0 6px;vertical-align:top">
        <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:14px 14px 12px;text-align:left">
          <p style="margin:0;font-size:10px;color:#166534;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">Est. recoverable</p>
          <p style="margin:6px 0 0;font-size:22px;font-weight:700;color:#16a34a;letter-spacing:-0.5px">${formatAud(metrics.potentialSavingsAud)}</p>
          <p style="margin:3px 0 0;font-size:11px;color:#15803d">estimate — not recovered cash</p>
        </div>
      </td>
    </tr>
  </table>
</td></tr>

<!-- NARRATIVE -->
<tr><td style="padding:24px 32px">
  <p style="margin:0 0 6px;font-size:11px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">Executive Summary</p>
  <div style="border:1px solid #dfe7e4;border-radius:8px;overflow:hidden">
    <div style="padding:16px 18px;background:#f8fbfa;border-bottom:1px solid #dfe7e4">
      <p style="margin:0;font-size:14px;line-height:1.7;color:#1f2937;font-weight:500">${escapeHtml(firstPara)}</p>
    </div>
    ${restPara ? `<div style="padding:16px 18px"><p style="margin:0;font-size:14px;line-height:1.7;color:#4b5563;white-space:pre-wrap">${escapeHtml(restPara)}</p></div>` : ""}
  </div>
</td></tr>

<!-- TOP COST ALERTS -->
${metrics.topMarginDrops.length > 0 ? `
<tr><td style="padding:0 32px 24px">
  <p style="margin:0 0 10px;font-size:11px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">Top Cost Alerts</p>
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid #fcd7c8;border-radius:8px;overflow:hidden">
    <tr style="background:#fff8f5">
      <td style="padding:8px 14px;font-size:11px;color:#9a7060;font-weight:600;text-transform:uppercase;letter-spacing:1px">Ingredient</td>
      <td style="padding:8px 14px;font-size:11px;color:#9a7060;font-weight:600;text-transform:uppercase;letter-spacing:1px;text-align:right">Weekly Impact</td>
    </tr>
    ${metrics.topMarginDrops.slice(0, 3).map((d) => `
    <tr style="border-top:1px solid #fcd7c8">
      <td style="padding:10px 14px;font-size:13px;color:#374151;font-weight:500">${escapeHtml(d.ingredientName)}</td>
      <td style="padding:10px 14px;font-size:13px;font-weight:700;color:#991b1b;text-align:right">+${formatAud(d.weeklyImpactAud)}</td>
    </tr>`).join("")}
  </table>
</td></tr>` : ""}

${emailDualCta(reportId, metrics.generatedAt)}

</table>
</td></tr>
</table>
</body></html>`;
}
