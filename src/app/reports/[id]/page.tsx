// src/app/reports/[id]/page.tsx
// ProfitLens — Report detail page (server component)
// Layout: Context → Performance → Analysis → Narratives

import Link from "next/link";
import { notFound } from "next/navigation";
import { ChefHat, FileText, Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AdminRailNote } from "@/components/admin/rail-note";
import { AdminSummaryCard } from "@/components/admin/summary-card";
import { ReportInsightLists } from "@/components/reports/report-insight-lists";
import { ReportKpiGrid } from "@/components/reports/report-kpi-grid";
import { ReportNarratives } from "@/components/reports/report-narratives";
import { ReportPageShell } from "@/components/reports/report-page-shell";
import { ReportSectionHeader } from "@/components/reports/report-section-header";
import { ReportSummary } from "@/components/reports/report-summary";
import { ReportTrendCards } from "@/components/reports/report-trend-cards";
import {
  PriceVariancePanel,
  PurchaseAnomalyPanel,
  UsageDriftPanel,
  RecipeDriftPanel,
  ActionFollowUpPanel,
  VarianceBreakdownPanel,
  PrepLossPanel,
} from "@/components/reports/report-detector-panels";
import { CollapsibleSection } from "@/components/reports/collapsible-section";
import { ReportDisputes } from "@/components/reports/report-disputes";
import { Button } from "@/components/ui/button";
import { deriveInsights } from "@/domain/insights/derive";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { prisma } from "@/lib/db";
import { formatAud, formatPct } from "@/lib/format";
import { requireTenantRestaurantId, TenantError } from "@/lib/tenant";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function ReportDetailPage({ params }: PageProps) {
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

  // Fetch prior reports for trend context (newest-first, max 4)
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

  const insights = deriveInsights(metrics, priorMetrics, priorWeeks);

  return (
    <ReportPageShell
      backHref="/admin/reports"
      backLabel="Back to All Reports"
      actions={
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/api/reports/${id}/pdf`} target="_blank" rel="noopener noreferrer">
              <Printer data-icon="inline-start" />
              PDF
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/chef/${id}`}>
              <ChefHat data-icon="inline-start" />
              Chef Panel
            </Link>
          </Button>
        </div>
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
            title="Brief context"
            rows={[
              { label: "Status", value: report.status, emphasis: "secondary" },
              {
                label: "Engine Mode",
                value: metrics.engineMode?.replace(/_/g, " ") ?? "FULL VARIANCE",
                emphasis: "secondary",
              },
              {
                label: "Confidence",
                value: `DCI ${metrics.dciScore}% · ${metrics.dci}`,
              },
              {
                label: "Food Cost",
                value: formatPct(metrics.foodCostRealPct),
                emphasis: "primary",
              },
              {
                label: "Recipe Coverage",
                value: formatPct(metrics.recipeCoveragePct),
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
          <AdminSummaryCard
            title="Evidence base"
            rows={[
              {
                label: "Sales Days",
                value: `${metrics.salesDaysCount}/7`,
                emphasis: "secondary",
              },
              {
                label: "Variance",
                value: formatAud(metrics.varianceAud),
                emphasis: "primary",
              },
              {
                label: "Waste",
                value: metrics.dciPurchaseCoverage < 70 ? "N/A" : formatAud(metrics.totalWasteAud),
                emphasis: metrics.dciPurchaseCoverage < 70 ? "secondary" : undefined,
              },
              {
                label: "Waste Kg",
                value: metrics.dciPurchaseCoverage < 70 ? "N/A" : `${metrics.totalWaste_kg.toFixed(1)} kg`,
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
          <AdminRailNote
            icon={<FileText className="size-4" />}
            title="How to read this brief"
            description="Start with the commercial frame, move through the operating signals, then end on the ownership and kitchen narratives."
          />
        </>
      }
    >
      <section className="flex flex-col gap-4">
        <ReportSectionHeader
          eyebrow="Performance"
          title="How did your week land?"
          description="Revenue, food cost and recoverable profit at a glance."
        />
        <ReportKpiGrid metrics={metrics} />
      </section>

      {/* Narratives first — the story before the evidence */}
      <section className="flex flex-col gap-4">
        <ReportSectionHeader
          eyebrow="Executive Summary"
          title="What happened and what to do next."
          description="Two short briefs: one for ownership decisions, one for kitchen execution."
        />
        <ReportNarratives
          ownerNarrative={report.narrativeOwner}
          chefNarrative={report.narrativeChef}
        />
      </section>

      <section className="flex flex-col gap-4">
        <ReportSectionHeader
          eyebrow="Analysis"
          title="Where is margin escaping?"
          description="Margin pressure, waste exposure and recommended next moves."
        />
        <ReportInsightLists metrics={metrics} />
      </section>

      {/* Detector Panels: progressive disclosure — evidence behind the story */}
      {(metrics.priceVarianceDetails?.length > 0 ||
        metrics.purchaseAnomalies?.length > 0 ||
        metrics.usageVarianceDetails?.length > 0 ||
        metrics.recipeDriftFlags?.length > 0 ||
        metrics.prepLossSignals?.length > 0 ||
        metrics.actionFollowUp?.length ||
        metrics.varianceBreakdown) && (
        <section className="flex flex-col gap-4">
          <ReportSectionHeader
            eyebrow="Deep Dive"
            title="Evidence behind the numbers."
            description="Supplier price changes, unusual purchases, usage drift, and cost breakdown by ingredient."
          />
          <CollapsibleSection
            triggerLabel="Show detailed detection panels"
            itemCount={
              (metrics.priceVarianceDetails?.length ?? 0) +
              (metrics.purchaseAnomalies?.length ?? 0) +
              (metrics.usageVarianceDetails?.length ?? 0) +
              (metrics.recipeDriftFlags?.length ?? 0) +
              (metrics.prepLossSignals?.length ?? 0)
            }
          >
            <div className="grid gap-4 xl:grid-cols-2">
              {metrics.actionFollowUp && metrics.actionFollowUp.length > 0 && (
                <ActionFollowUpPanel items={metrics.actionFollowUp} />
              )}
              {metrics.varianceBreakdown && (
                <VarianceBreakdownPanel
                  breakdown={metrics.varianceBreakdown}
                  totalVarianceAud={metrics.varianceAud}
                />
              )}
              <PriceVariancePanel items={metrics.priceVarianceDetails ?? []} />
              <PurchaseAnomalyPanel items={metrics.purchaseAnomalies ?? []} />
              <UsageDriftPanel items={metrics.usageVarianceDetails ?? []} />
              <RecipeDriftPanel items={metrics.recipeDriftFlags ?? []} />
              <PrepLossPanel items={metrics.prepLossSignals ?? []} />
            </div>
          </CollapsibleSection>
        </section>
      )}

      {insights.filter(
        (i) => i.type !== "variance_summary" && i.type !== "positive_trend",
      ).length > 0 ? (
        <section className="flex flex-col gap-4">
          <ReportSectionHeader
            eyebrow="Trends"
            title="Patterns worth watching."
            description="Cross-week signals and compound issues the engine detected across your recent data."
          />
          <ReportTrendCards insights={insights} />
        </section>
      ) : null}

      <section className="flex flex-col gap-4">
        <ReportSectionHeader
          eyebrow="Corrections"
          title="Flag something wrong?"
          description="Report data issues or field-level corrections you spot in this report."
        />
        <ReportDisputes reportId={id} />
      </section>
    </ReportPageShell>
  );
}
