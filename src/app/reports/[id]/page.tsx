// src/app/reports/[id]/page.tsx
// ProfitLens — Report detail page (server component)
// Layout: Context → Performance → Analysis → Narratives

import Link from "next/link";
import { notFound } from "next/navigation";
import { ChefHat, FileText } from "lucide-react";
import { AdminRailNote } from "@/components/admin/rail-note";
import { AdminSummaryCard } from "@/components/admin/summary-card";
import { ReportInsightLists } from "@/components/reports/report-insight-lists";
import { ReportKpiGrid } from "@/components/reports/report-kpi-grid";
import { ReportNarratives } from "@/components/reports/report-narratives";
import { ReportPageShell } from "@/components/reports/report-page-shell";
import { ReportSectionHeader } from "@/components/reports/report-section-header";
import { ReportSummary } from "@/components/reports/report-summary";
import { ReportTrendCards } from "@/components/reports/report-trend-cards";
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
        <Button variant="outline" size="sm" asChild>
          <Link href={`/chef/${id}`}>
            <ChefHat data-icon="inline-start" />
            Chef Panel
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
            title="Brief context"
            rows={[
              { label: "Status", value: report.status, emphasis: "secondary" },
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
          title="Commercial result."
          description="Revenue, food cost and recoverable profit in one view."
        />
        <ReportKpiGrid metrics={metrics} />
      </section>

      <section className="flex flex-col gap-4">
        <ReportSectionHeader
          eyebrow="Analysis"
          title="Where profit moved."
          description="Margin pressure, waste exposure and the next operator moves."
        />
        <ReportInsightLists metrics={metrics} />
      </section>

      {insights.filter(
        (i) => i.type !== "variance_summary" && i.type !== "positive_trend",
      ).length > 0 ? (
        <section className="flex flex-col gap-4">
          <ReportSectionHeader
            eyebrow="Intelligence"
            title="Signals worth watching next."
            description="Cross-week patterns, compound issues and ingredient drift derived from the model."
          />
          <ReportTrendCards insights={insights} />
        </section>
      ) : null}

      <section className="flex flex-col gap-4">
        <ReportSectionHeader
          eyebrow="Briefings"
          title="Ownership and kitchen briefings."
          description="Two short narratives: one for commercial direction, one for execution."
        />
        <ReportNarratives
          ownerNarrative={report.narrativeOwner}
          chefNarrative={report.narrativeChef}
        />
      </section>
    </ReportPageShell>
  );
}
