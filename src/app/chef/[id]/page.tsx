// src/app/chef/[id]/page.tsx
// ProfitLens — Chef Control Panel (server component)
// Auth-protected: user must be logged in and own the restaurant.

import Link from "next/link";
import { notFound } from "next/navigation";
import { ChefHat, ClipboardList } from "lucide-react";
import { AdminRailNote } from "@/components/admin/rail-note";
import { AdminSummaryCard } from "@/components/admin/summary-card";
import { ChefPanel } from "@/components/reports/chef-panel";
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
import type { WeeklyMetricsJSON } from "@/domain/types";
import { prisma } from "@/lib/db";
import { formatAud, formatPct } from "@/lib/format";
import { requireTenantRestaurantId } from "@/lib/tenant";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function ChefPanelPage({ params }: PageProps) {
  const { id } = await params;

  // Auth: verify user owns this report's restaurant
  let restaurantId: string;
  try {
    ({ restaurantId } = await requireTenantRestaurantId());
  } catch {
    notFound();
    return;
  }

  const report = await prisma.weeklyReport.findUnique({
    where: { id },
  });

  if (!report || report.restaurantId !== restaurantId) notFound();

  const metrics = report.metricsJson as unknown as WeeklyMetricsJSON;

  const priorReports = await prisma.weeklyReport.findMany({
    where: {
      restaurantId: report.restaurantId,
      weekStart: { lt: report.weekStart },
      status: { in: ["GENERATED", "SENT"] },
    },
    orderBy: { weekStart: "desc" },
    take: 4,
    select: { metricsJson: true },
  });

  const priorMetrics = priorReports[0]?.metricsJson
    ? (priorReports[0].metricsJson as unknown as WeeklyMetricsJSON)
    : null;
  const priorWeeks = priorReports
    .slice(1)
    .map((r) => r.metricsJson as unknown as WeeklyMetricsJSON);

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
      summary={
        <ReportSummary
          restaurant={metrics.restaurant}
          weekStart={metrics.weekStart}
          weekEnd={metrics.weekEnd}
          dci={metrics.dci}
          dciScore={metrics.dciScore}
          status={report.status}
          foodCostTargetPct={metrics.foodCostTargetPct}
          recipeCoveragePct={metrics.recipeCoveragePct}
          salesDaysCount={metrics.salesDaysCount}
          dciReasons={metrics.dciReasons}
        />
      }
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
              { label: "Variance", value: formatAud(metrics.varianceAud) },
              {
                label: "Waste",
                value: metrics.dciPurchaseCoverage < 70 ? "N/A" : formatAud(metrics.totalWasteAud),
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
                label: "Waste Kg",
                value: metrics.dciPurchaseCoverage < 70 ? "N/A" : `${metrics.totalWaste_kg.toFixed(1)} kg`,
                emphasis: "secondary",
              },
              {
                label: "Margin Drift",
                value: formatAud(metrics.varianceAud),
                emphasis: "primary",
              },
              {
                label: "Top Waste Flags",
                value: `${metrics.wasteFlags.length}`,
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
        <ChefPanel metrics={metrics} narrativeChef={report.narrativeChef} />
      </section>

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
