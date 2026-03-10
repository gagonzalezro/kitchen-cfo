// src/services/email/templates/ownerReport.ts
// ProfitLens — Owner Report Email (HTML)
// Rules: max 640px, HTML tables for layout, inline styles only, no external images.

import type { WeeklyMetricsJSON } from "@/domain/types";

function formatAud(v: number) {
  return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 0 }).format(Math.abs(v));
}
function formatPct(v: number) { return `${v.toFixed(1)}%`; }

export function ownerReportHtml(
  metrics: WeeklyMetricsJSON,
  narrative: string
): string {
  const dciColor = metrics.dci === "HIGH" ? "#14713a" : metrics.dci === "MEDIUM" ? "#b45309" : "#991b1b";
  const dciLabel = metrics.dci === "HIGH" ? "HIGH — Full confidence" : metrics.dci === "MEDIUM" ? "MEDIUM — Partial coverage" : "LOW — Verify before acting";
  const isOver = metrics.varianceDirection === "OVER";
  const isUnder = metrics.varianceDirection === "UNDER";
  const varianceColor = isOver ? "#991b1b" : isUnder ? "#14713a" : "#5f6b7a";
  const varianceLabel = isOver ? `+${formatAud(metrics.varianceAud)} above plan` : isUnder ? `${formatAud(Math.abs(metrics.varianceAud))} under plan` : "On plan";
  const fcOver = metrics.foodCostRealPct > metrics.foodCostTargetPct;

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
  <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.5px;line-height:1.2">${metrics.restaurant}</h1>
  <p style="margin:6px 0 0;color:#94a3b8;font-size:13px">Weekly Executive Brief &nbsp;·&nbsp; ${metrics.weekStart} – ${metrics.weekEnd}</p>
</td></tr>

<!-- DCI BANNER -->
<tr><td style="padding:12px 32px;background:#f8fbfa;border-bottom:1px solid #dfe7e4">
  <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td>
        <span style="display:inline-block;padding:3px 10px;border-radius:99px;background:${dciColor}18;color:${dciColor};font-size:12px;font-weight:700;letter-spacing:0.3px">DCI ${dciLabel}</span>
      </td>
      ${metrics.dciReasons[0] ? `<td style="text-align:right;font-size:12px;color:#7a8d87">${metrics.dciReasons[0]}</td>` : ""}
    </tr>
  </table>
</td></tr>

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
          <p style="margin:6px 0 0;font-size:22px;font-weight:700;color:${varianceColor};letter-spacing:-0.5px">${formatAud(metrics.varianceAud)}</p>
          <p style="margin:3px 0 0;font-size:11px;color:#9aada8">${varianceLabel}</p>
        </div>
      </td>
      <td width="25%" style="padding:0 0 0 6px;vertical-align:top">
        <div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;padding:14px 14px 12px;text-align:left">
          <p style="margin:0;font-size:10px;color:#166534;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">Recoverable</p>
          <p style="margin:6px 0 0;font-size:22px;font-weight:700;color:#16a34a;letter-spacing:-0.5px">${formatAud(metrics.potentialSavingsAud)}</p>
          <p style="margin:3px 0 0;font-size:11px;color:#15803d">opportunity</p>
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
      <p style="margin:0;font-size:14px;line-height:1.7;color:#1f2937;font-weight:500">${firstPara}</p>
    </div>
    ${restPara ? `<div style="padding:16px 18px"><p style="margin:0;font-size:14px;line-height:1.7;color:#4b5563;white-space:pre-wrap">${restPara}</p></div>` : ""}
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
    ${metrics.topMarginDrops.slice(0, 3).map((d, i) => `
    <tr style="border-top:1px solid #fcd7c8${i === 0 ? "" : ""}">
      <td style="padding:10px 14px;font-size:13px;color:#374151;font-weight:500">${d.ingredientName}</td>
      <td style="padding:10px 14px;font-size:13px;font-weight:700;color:#991b1b;text-align:right">+${formatAud(d.weeklyImpactAud)}</td>
    </tr>`).join("")}
  </table>
</td></tr>` : ""}

<!-- FOOTER -->
<tr><td style="padding:16px 32px;background:#f8fbfa;border-top:1px solid #dfe7e4">
  <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td style="font-size:11px;color:#9aada8">ProfitLens · ${new Date(metrics.generatedAt).toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" })}</td>
      <td style="text-align:right;font-size:11px;color:#9aada8">All figures in AUD · Pilot access</td>
    </tr>
  </table>
</td></tr>

</table>
</td></tr>
</table>
</body></html>`;
}
