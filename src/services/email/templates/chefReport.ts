// src/services/email/templates/chefReport.ts
// ProfitLens — Chef Briefing Email (HTML)
// Tone: collaborative, operational, no blame language.

import type { WeeklyMetricsJSON } from "@/domain/types";
import { formatAud, formatPct, emailFooter, chefMobileUrl } from "./helpers";
import { escapeHtml } from "@/lib/sanitize";

export function chefReportHtml(
  metrics: WeeklyMetricsJSON,
  narrative: string,
  reportId: string
): string {
  const isOver = metrics.varianceDirection === "OVER";
  const isUnder = metrics.varianceDirection === "UNDER";

  const paragraphs = narrative.split(/\n\n+/).filter(Boolean);
  const firstPara = paragraphs[0] ?? narrative;
  const restPara = paragraphs.slice(1).join("\n\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>ProfitLens — Kitchen Briefing</title>
</head>
<body style="margin:0;padding:0;background:#f2f5f4;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%">
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f2f5f4;padding:32px 16px">
<tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #d8e3de;max-width:600px">

<!-- HEADER -->
<tr><td style="background:#020617;padding:32px 32px 28px">
  <p style="margin:0 0 8px;color:#22c55e;font-size:11px;letter-spacing:2px;text-transform:uppercase;font-weight:700">ProfitLens &middot; Kitchen Briefing</p>
  <h1 style="margin:0;color:#ffffff;font-size:22px;font-weight:700;letter-spacing:-0.5px;line-height:1.2">${escapeHtml(metrics.restaurant)}</h1>
  <p style="margin:6px 0 0;color:#94a3b8;font-size:13px">Week of ${escapeHtml(metrics.weekStart)} – ${escapeHtml(metrics.weekEnd)}</p>
</td></tr>

<!-- MONDAY LINE-UP CTA — one-tap direct action, no login needed -->
<tr><td style="padding:16px 32px;background:#020617;border-top:1px solid #1e293b">
  <a href="${chefMobileUrl(reportId)}" style="display:block;padding:14px 20px;background:#22c55e;color:#020617;font-size:14px;font-weight:700;text-decoration:none;border-radius:8px;text-align:center;letter-spacing:-0.3px" target="_blank">
    &#x1F373;&nbsp; Open Monday Kitchen Line-up
  </a>
  <p style="margin:8px 0 0;font-size:11px;color:#64748b;text-align:center">Tap above to view your full kitchen panel with actions for today</p>
</td></tr>

<!-- QUICK NUMBERS -->
<tr><td style="padding:20px 32px;border-bottom:1px solid #dfe7e4">
  <table width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr>
      <td width="33%" style="padding:0 8px 0 0;vertical-align:top">
        <div style="text-align:center">
          <p style="margin:0;font-size:10px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">Theoretical FC%</p>
          <p style="margin:6px 0 0;font-size:24px;font-weight:700;color:#1f7a63;letter-spacing:-0.5px">${formatPct(metrics.foodCostTheoreticalPct)}</p>
          <p style="margin:3px 0 0;font-size:11px;color:#9aada8">target benchmark</p>
        </div>
      </td>
      <td width="33%" style="padding:0 8px;vertical-align:top;border-left:1px solid #dfe7e4;border-right:1px solid #dfe7e4">
        <div style="text-align:center">
          <p style="margin:0;font-size:10px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">Actual FC%</p>
          <p style="margin:6px 0 0;font-size:24px;font-weight:700;color:#1f2937;letter-spacing:-0.5px">${formatPct(metrics.foodCostRealPct)}</p>
          <p style="margin:3px 0 0;font-size:11px;color:#9aada8">this week</p>
        </div>
      </td>
      <td width="33%" style="padding:0 0 0 8px;vertical-align:top">
        <div style="text-align:center">
          <p style="margin:0;font-size:10px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">Coverage</p>
          <p style="margin:6px 0 0;font-size:24px;font-weight:700;color:#1f2937;letter-spacing:-0.5px">${formatPct(metrics.dciSalesCoverage)}</p>
          <p style="margin:3px 0 0;font-size:11px;color:#9aada8">${metrics.salesDaysCount}/7 days</p>
        </div>
      </td>
    </tr>
  </table>
</td></tr>

<!-- VARIANCE SIGNAL -->
${isOver || isUnder ? `
<tr><td style="padding:16px 32px 0">
  <div style="padding:12px 16px;border-radius:8px;border:1px solid ${isOver ? "#fca5a5" : "#86efac"};background:${isOver ? "#fff5f5" : "#f0fdf4"}">
    <p style="margin:0;font-size:13px;font-weight:600;color:${isOver ? "#991b1b" : "#14713a"}">
      ${isOver ? `Cost running ${formatAud(metrics.varianceAud ?? 0)} above theoretical this week` : `Cost running ${formatAud(Math.abs(metrics.varianceAud ?? 0))} under theoretical — strong week`}
    </p>
  </div>
</td></tr>` : ""}

<!-- BRIEFING -->
<tr><td style="padding:24px 32px">
  <p style="margin:0 0 10px;font-size:11px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">This Week's Briefing</p>
  <div style="border:1px solid #dfe7e4;border-radius:8px;overflow:hidden">
    <div style="padding:16px 18px;background:#f8fbfa;border-bottom:1px solid #dfe7e4">
      <p style="margin:0;font-size:14px;line-height:1.7;color:#1f2937;font-weight:500">${escapeHtml(firstPara)}</p>
    </div>
    ${restPara ? `<div style="padding:16px 18px"><p style="margin:0;font-size:14px;line-height:1.7;color:#4b5563;white-space:pre-wrap">${escapeHtml(restPara)}</p></div>` : ""}
  </div>
</td></tr>

<!-- ACTIONS -->
${metrics.suggestedChefActions.length > 0 ? `
<tr><td style="padding:0 32px 24px">
  <p style="margin:0 0 10px;font-size:11px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">This Week's Action Plan</p>
  <table width="100%" cellpadding="0" cellspacing="0" border="0">
    ${metrics.suggestedChefActions.slice(0, 3).map((action, i) => `
    <tr>
      <td style="padding:0 0 8px;vertical-align:top">
        <div style="display:flex;padding:12px 14px;border:1px solid #dfe7e4;border-radius:8px;background:#f8fbfa">
          <span style="display:inline-block;min-width:22px;height:22px;border-radius:99px;background:#1f7a6318;text-align:center;line-height:22px;font-size:11px;font-weight:700;color:#1f7a63;margin-right:10px">${i + 1}</span>
          <span style="font-size:13px;line-height:1.6;color:#374151">${escapeHtml(action)}</span>
        </div>
      </td>
    </tr>`).join("")}
  </table>
</td></tr>` : ""}

<!-- WINS -->
${metrics.wins.length > 0 ? `
<tr><td style="padding:0 32px 24px">
  <p style="margin:0 0 10px;font-size:11px;color:#7a8d87;text-transform:uppercase;letter-spacing:1.5px;font-weight:600">What the kitchen got right</p>
  ${metrics.wins.slice(0, 3).map((w) => `
  <div style="margin-bottom:6px;padding:10px 14px;background:#f0fdf4;border:1px solid #86efac;border-radius:8px;font-size:13px;color:#14713a;font-weight:500">
    ${escapeHtml(w.metric)}${typeof w.impactAud === "number" ? ` &middot; ${formatAud(w.impactAud)}` : ""}
  </div>`).join("")}
</td></tr>` : ""}

${emailFooter(reportId, metrics.generatedAt, "chef", "View Kitchen Panel \u2192")}

</table>
</td></tr>
</table>
</body></html>`;
}
