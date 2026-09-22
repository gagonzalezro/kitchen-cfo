// src/app/chef/[id]/page.tsx
// ProfitLens — Chef Control Panel (server component)
// Auth-protected: user must be logged in and own the restaurant.

import Link from "next/link";
import { notFound } from "next/navigation";
import { ChefHat, ClipboardList } from "lucide-react";
import { AdminRailNote } from "@/components/admin/rail-note";
import { AdminSummaryCard } from "@/components/admin/summary-card";
import { ChefActionChecklist } from "@/components/reports/chef-action-checklist";
import { ChefPanel } from "@/components/reports/chef-panel";
import { PriceAttributionReview } from "@/components/reports/price-attribution-review";
import { ReportPageShell } from "@/components/reports/report-page-shell";
import { ReportSectionHeader } from "@/components/reports/report-section-header";
import { ReportSummary } from "@/components/reports/report-summary";
import { ReportTrendCards } from "@/components/reports/report-trend-cards";
import {
  PriceVariancePanel,
  ActionFollowUpPanel,
  UsageDriftPanel,
} from "@/components/reports/report-detector-panels";
import { Button } from "@/components/ui/button";
import { deriveInsights } from "@/domain/insights/derive";
import { getPurchaseExcessFlags, getTotalPurchaseExcessKg } from "@/domain/finance/financial-semantics";
import { formatAud, formatKg, formatPct } from "@/lib/format";
import { requireTenantRestaurantId, TenantError } from "@/lib/tenant";
import { getWeeklyReportContext } from "@/services/reports/report-context";
import { listChefActionsForReport } from "@/services/chef-actions/chef-action-service";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function ChefPanelPage({ params }: PageProps) {
  const { id } = await params;

  // Auth: verify user owns this report's restaurant
  let restaurantId: string;
  try {
    ({ restaurantId } = await requireTenantRestaurantId());
  } catch (error) {
    // Infrastructure failure (TenantError 5xx, e.g. DB unreachable) must
    // surface as 500 via error.tsx — never mask it as 404. Auth failures
    // (401/403) stay 404 here: middleware already redirects browsers to
    // sign-in, and we must not leak tenant existence to callers.
    if (error instanceof TenantError && error.status >= 500) throw error;
    notFound();
    return;
  }

  const reportContext = await getWeeklyReportContext(id, restaurantId);
  if (!reportContext) {
    notFound();
    return;
  }

  // Chef Control Loop checklist (mutable layer over immutable metrics).
  // Empty for reports generated before the loop shipped — backfill via
  // POST /api/chef-actions. Never blocks the page on failure.
  const checklist = await listChefActionsForReport(id, restaurantId).catch(() => []);

  const { report, metrics, priorMetrics, priorWeeks } = reportContext;

  const purchaseExcessKg = getTotalPurchaseExcessKg(metrics);
  const purchaseExcessFlags = getPurchaseExcessFlags(metrics);

  // Chef-relevant insights: usage, compound, price drift, FC trend, multi-week
  const allInsights = deriveInsights(metrics, priorMetrics, priorWeeks);
  const chefInsights = allInsights.filter((i) =>
    [
      "usage_anomaly",
      "compound_issue",
      "ingredient_price_drift",
      "wow_fc_trend",
      "multi_week_fc_trend",
      "multi_week_price_drift",
    ].includes(i.type),
  );

  return (
    <ReportPageShell
      backHref={`/reports/${id}`}
      backLabel="Back to Full Report"
      actions={
        <Button variant="outline" size="sm" asChild>
          <Link href={`/reports/${id}`}>
            <ClipboardList data-icon="inline-start" />
            Full Report
          </Link>
        </Button>
      }
      summary={<ReportSummary brief={reportContext.decisionBrief} addDataHref="/admin/intake" />}
      aside={
        <>
          <AdminSummaryCard
            title="Kitchen context"
            rows={[
              {
                label: "Confidence",
                value: `DCI ${metrics.dciScore}% · ${metrics.dci}`,
                emphasis: "secondary",
              },
              {
                label: "Food Cost",
                value: formatPct(metrics.foodCostRealPct),
                emphasis: "primary",
              },
              {
                label: "Narrative",
                value: report.narrativeStatus,
                emphasis: report.narrativeStatus === "FAILED" ? "secondary" : undefined,
              },
              { label: "Variance", value: formatAud(metrics.varianceAud) },
              {
                label: "Purchase Excess Kg",
                value: metrics.dciPurchaseCoverage < 70 ? "N/A" : formatKg(purchaseExcessKg),
                emphasis: "secondary",
              },
            ]}
            footer={{
              label: "Target FC",
              value: formatPct(metrics.foodCostTargetPct),
              emphasis: "secondary",
            }}
            className="max-w-none"
          />
          <AdminSummaryCard
            title="Prep watchlist"
            rows={[
              {
                label: "Purchase Excess Kg",
                value: metrics.dciPurchaseCoverage < 70 ? "N/A" : formatKg(purchaseExcessKg),
                emphasis: "secondary",
              },
              {
                label: "Margin Drift",
                value: formatAud(metrics.varianceAud),
                emphasis: "primary",
              },
              {
                label: "Purchase Excess Flags",
                value: `${purchaseExcessFlags.length}`,
                emphasis: "secondary",
              },
              {
                label: "Price Alerts",
                value: `${metrics.topMarginDrops.length}`,
                emphasis: "secondary",
              },
            ]}
            footer={{
              label: "Recoverable",
              value: formatAud(metrics.potentialSavingsAud),
              emphasis: "primary",
              valueClassName: "text-(--tone-warning-foreground)",
            }}
            className="max-w-none"
          />
          <AdminRailNote
            icon={<ChefHat className="size-4" />}
            title="Run the prep brief in this order"
            description="Start with the focus list, move through waste and supplier movement, then close on the kitchen briefing as the next run sheet."
          />
        </>
      }
    >
      <section className="flex flex-col gap-4">
        <ReportSectionHeader
          eyebrow="Kitchen"
          title="Kitchen control brief."
          description="Prep priorities, cost alerts and usage drift from the same weekly evidence."
        />
        <ChefActionChecklist initialActions={checklist} />
        <ChefPanel metrics={metrics} narrativeChef={report.narrativeChef} />
      </section>

      {/* E03: verified-invoice attribution review for completed product actions.
          Approval itself stays OWNER-gated at POST price-assessment (D04). */}
      {checklist
        .filter((a) => a.status === "DONE" && a.ingredientId)
        .map((a) => (
          <section key={a.id} className="flex flex-col gap-4">
            <PriceAttributionReview actionId={a.id} />
          </section>
        ))}

      {/* Detector signals relevant to chef: action follow-up, price changes, usage drift */}
      {(metrics.actionFollowUp?.length ||
        metrics.priceVarianceDetails?.length > 0 ||
        metrics.usageVarianceDetails?.length > 0) && (
        <section className="flex flex-col gap-4">
          <ReportSectionHeader
            eyebrow="Signals"
            title="What the engine detected."
            description="Supplier price changes, usage drift, and follow-up on last week's actions."
          />
          <div className="grid gap-4 xl:grid-cols-2">
            {metrics.actionFollowUp && metrics.actionFollowUp.length > 0 && (
              <ActionFollowUpPanel items={metrics.actionFollowUp} />
            )}
            <PriceVariancePanel items={metrics.priceVarianceDetails ?? []} />
            <UsageDriftPanel items={metrics.usageVarianceDetails ?? []} />
          </div>
        </section>
      )}

      {chefInsights.length > 0 ? (
        <section className="flex flex-col gap-4">
          <ReportSectionHeader
            eyebrow="Trends"
            title="What moved since last week."
            description="Supplier pricing and usage shifts that deserve prep-floor attention."
          />
          <ReportTrendCards insights={chefInsights} />
        </section>
      ) : null}
    </ReportPageShell>
  );
}
