// src/services/email/templates/chefReport.ts
// Kitchen CFO — Chef Briefing Email (HTML)
// Tone: collaborative, no blame language.

import type { WeeklyMetricsJSON } from "@/domain/types";

export function chefReportHtml(
  metrics: WeeklyMetricsJSON,
  narrative: string
): string {
  return `<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:20px 0">
<tr><td align="center">
<table width="640" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:8px;overflow:hidden">

<!-- Header -->
<tr><td style="background:#0f4c3a;padding:24px 32px">
  <p style="margin:0;color:#86efac;font-size:12px;text-transform:uppercase;letter-spacing:1px">Kitchen CFO</p>
  <h1 style="margin:4px 0 0;color:#fff;font-size:22px">Chef Briefing — ${metrics.weekStart} to ${metrics.weekEnd}</h1>
  <p style="margin:4px 0 0;color:#86efac;font-size:13px">${metrics.restaurant}</p>
</td></tr>

<!-- Quick Numbers -->
<tr><td style="padding:20px 32px;border-bottom:1px solid #e2e8f0">
  <table width="100%" cellpadding="6" cellspacing="0">
    <tr>
      <td style="text-align:center">
        <p style="margin:0;font-size:11px;color:#6b7280;text-transform:uppercase">Theoretical FC%</p>
        <p style="margin:4px 0 0;font-size:20px;font-weight:bold;color:#0f4c3a">${metrics.foodCostTheoreticalPct.toFixed(1)}%</p>
      </td>
      <td style="text-align:center">
        <p style="margin:0;font-size:11px;color:#6b7280;text-transform:uppercase">Actual FC%</p>
        <p style="margin:4px 0 0;font-size:20px;font-weight:bold;color:#1e293b">${metrics.foodCostRealPct.toFixed(1)}%</p>
      </td>
      <td style="text-align:center">
        <p style="margin:0;font-size:11px;color:#6b7280;text-transform:uppercase">Data Coverage</p>
        <p style="margin:4px 0 0;font-size:20px;font-weight:bold;color:#1e293b">${metrics.dciSalesCoverage.toFixed(0)}%</p>
        <p style="margin:2px 0 0;font-size:11px;color:#6b7280">${metrics.salesDaysCount}/7 days</p>
      </td>
    </tr>
  </table>
</td></tr>

<!-- Narrative -->
<tr><td style="padding:24px 32px">
  <h2 style="font-size:15px;color:#0f4c3a;margin:0 0 12px">This Week's Briefing</h2>
  <p style="font-size:14px;line-height:1.6;color:#374151;margin:0;white-space:pre-wrap">${narrative}</p>
</td></tr>

<!-- Wins -->
${metrics.wins.length > 0 ? `
<tr><td style="padding:0 32px 24px">
  <h2 style="font-size:15px;color:#0f4c3a;margin:0 0 12px">The kitchen did well this week</h2>
  ${metrics.wins.slice(0, 3).map((w) => `
  <div style="padding:8px 12px;background:#f0fdf4;border-left:3px solid #16a34a;margin-bottom:6px;font-size:13px;color:#374151">
    ${w.metric}
  </div>`).join("")}
</td></tr>` : ""}

<!-- Footer -->
<tr><td style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0">
  <p style="margin:0;font-size:11px;color:#9ca3af">Kitchen CFO AI-v2 | ${new Date(metrics.generatedAt).toLocaleString("en-AU")} | All figures in AUD.</p>
</td></tr>

</table>
</td></tr>
</table>
</body></html>`;
}
