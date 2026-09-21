// src/app/api/reports/[id]/pdf/route.ts
// GET /api/reports/[id]/pdf — Returns report as printable HTML page
// The browser can then File → Print → Save as PDF.
// No heavy PDF library needed — lean on browser's print engine.

import { NextRequest, NextResponse } from "next/server";
import { requireTenantRestaurantId, handleTenantError } from "@/lib/tenant";
import { createRouteLogger } from "@/lib/logger";
import { escapeHtml } from "@/lib/sanitize";
import { getWeeklyReportContext } from "@/services/reports/report-context";

function aud(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "n/a";
  return `$${Math.abs(n).toFixed(2)}`;
}

function pct(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "n/a";
  return `${n.toFixed(1)}%`;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const log = createRouteLogger("/api/reports/[id]/pdf", request);
  log.info("start");

  try {
    const { restaurantId } = await requireTenantRestaurantId();
    const { id } = await params;

    const reportContext = await getWeeklyReportContext(id, restaurantId);
    if (!reportContext) {
      return NextResponse.json({ error: "Report not found" }, { status: 404 });
    }

    const { report, metrics: m, actions } = reportContext;

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>ProfitLens Report — ${escapeHtml(m.restaurant)} — ${escapeHtml(m.weekEnd)}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #1a1a1a; padding: 40px; max-width: 800px; margin: 0 auto; font-size: 13px; line-height: 1.6; }
    h1 { font-size: 20px; margin-bottom: 4px; }
    h2 { font-size: 15px; margin-top: 24px; margin-bottom: 8px; border-bottom: 1px solid #e5e5e5; padding-bottom: 4px; }
    h3 { font-size: 13px; margin-top: 12px; margin-bottom: 4px; }
    .meta { color: #666; font-size: 12px; margin-bottom: 16px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 12px 0; }
    .kpi { border: 1px solid #e5e5e5; border-radius: 8px; padding: 12px; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #666; letter-spacing: 0.5px; }
    .kpi-value { font-size: 18px; font-weight: 700; margin-top: 2px; }
    .kpi-desc { font-size: 10px; color: #888; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 12px; }
    th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #eee; }
    th { font-weight: 600; color: #666; font-size: 10px; text-transform: uppercase; }
    .narrative { background: #f8f8f8; border-radius: 8px; padding: 16px; margin: 8px 0; white-space: pre-line; }
    .badge { display: inline-block; font-size: 10px; font-weight: 600; padding: 2px 8px; border-radius: 4px; }
    .badge-high { background: #dcfce7; color: #166534; }
    .badge-medium { background: #fef3c7; color: #92400e; }
    .badge-low { background: #fee2e2; color: #991b1b; }
    @media print { body { padding: 20px; } .no-print { display: none; } }
    .print-btn { position: fixed; top: 20px; right: 20px; background: #000; color: #fff; border: none; padding: 10px 20px; border-radius: 8px; cursor: pointer; font-size: 13px; }
  </style>
</head>
<body>
  <button class="print-btn no-print" onclick="window.print()">Print / Save PDF</button>

  <h1>${escapeHtml(m.restaurant)} — Weekly Report</h1>
  <p class="meta">Week ${escapeHtml(m.weekStart)} to ${escapeHtml(m.weekEnd)} · Generated ${new Date(m.generatedAt).toLocaleDateString()} · DCI <span class="badge badge-${escapeHtml(m.dci.toLowerCase())}">${m.dciScore}% ${escapeHtml(m.dci)}</span> · Engine: ${escapeHtml(m.engineMode?.replace(/_/g, " ") ?? "FULL VARIANCE")}</p>

  <div class="kpi-grid">
    <div class="kpi">
      <div class="kpi-label">Revenue</div>
      <div class="kpi-value">${aud(m.salesTotal)}</div>
      <div class="kpi-desc">${m.salesDaysCount} sales days</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Food Cost</div>
      <div class="kpi-value">${pct(m.foodCostRealPct)}</div>
      <div class="kpi-desc">Target ${pct(m.foodCostTargetPct)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Variance</div>
      <div class="kpi-value">${m.varianceAud != null ? aud(m.varianceAud) : "—"}</div>
      <div class="kpi-desc">${escapeHtml(m.varianceDirection)}</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Recoverable</div>
      <div class="kpi-value">${aud(m.potentialSavingsAud)}</div>
      <div class="kpi-desc">Potential savings</div>
    </div>
  </div>

  ${m.topMarginDrops.length > 0 ? `
  <h2>Top Margin Pressure</h2>
  <table>
    <tr><th>Ingredient</th><th>Price Change</th><th>Weekly Impact</th></tr>
    ${m.topMarginDrops.slice(0, 5).map((d) => `
    <tr><td>${escapeHtml(d.ingredientName)}</td><td>${pct(d.priceChangePct)}</td><td>${aud(d.weeklyImpactAud)}</td></tr>
    `).join("")}
  </table>` : ""}

  ${m.priceVarianceDetails?.length > 0 ? `
  <h2>Supplier Price Changes</h2>
  <table>
    <tr><th>Ingredient</th><th>Previous</th><th>Current</th><th>Change</th><th>Impact</th></tr>
    ${m.priceVarianceDetails.slice(0, 6).map((pv) => `
    <tr><td>${escapeHtml(pv.ingredientName)}</td><td>${aud(pv.expectedPrice)}</td><td>${aud(pv.actualPrice)}</td><td>${pv.priceDeltaPct > 0 ? "+" : ""}${pct(pv.priceDeltaPct)}</td><td>${aud(pv.impactAud)}</td></tr>
    `).join("")}
  </table>` : ""}

  ${m.suggestedChefActions.length > 0 ? `
  <h2>Recommended Actions</h2>
  <ol>${m.suggestedChefActions.map((a) => `<li>${escapeHtml(a)}</li>`).join("")}</ol>` : ""}

  ${actions.length > 0 ? `
  <h2>Action Plan</h2>
  <table>
    <tr><th>Owner</th><th>Action</th><th>Due</th><th>Impact</th></tr>
    ${actions.slice(0, 5).map((action) => `
    <tr>
      <td>${escapeHtml(action.owner)}</td>
      <td>${escapeHtml(action.title)}</td>
      <td>${escapeHtml(action.due)}</td>
      <td>${action.impactAud > 0 ? aud(action.impactAud) : 'Foundational'}</td>
    </tr>
    `).join("")}
  </table>` : ""}

  ${report.narrativeOwner ? `
  <h2>Owner Brief</h2>
  <div class="narrative">${escapeHtml(report.narrativeOwner)}</div>` : ""}

  ${report.narrativeChef ? `
  <h2>Chef Brief</h2>
  <div class="narrative">${escapeHtml(report.narrativeChef)}</div>` : ""}

  ${report.narrativeStatus === "FAILED" ? `
  <h2>Narrative Status</h2>
  <div class="narrative">Narrative generation failed. The financial report and structured action plan remain valid.${report.narrativeError ? ` Error: ${escapeHtml(report.narrativeError)}` : ""}</div>` : ""}

  <p class="meta" style="margin-top:24px">ProfitLens · ${escapeHtml(m.restaurant)} · Confidential</p>
</body>
</html>`;

    log.done();
    return new NextResponse(html, {
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });
  } catch (error) {
    log.error("failed", error);
    try { return handleTenantError(error); }
    catch { return NextResponse.json({ error: "Internal server error" }, { status: 500 }); }
  }
}
