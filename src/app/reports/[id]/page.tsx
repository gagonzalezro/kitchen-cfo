// src/app/reports/[id]/page.tsx
// ProfitLens — Report detail page (server component)
// Layout: Decision brief → progressive disclosure

import Link from "next/link";
import { notFound } from "next/navigation";
import { ChefHat, Printer } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CollapsibleSection } from "@/components/reports/collapsible-section";
import { ReportActionPlan } from "@/components/reports/report-action-plan";
import { ReportDisputes } from "@/components/reports/report-disputes";
import { ReportInsightLists } from "@/components/reports/report-insight-lists";
import { ReportKpiGrid } from "@/components/reports/report-kpi-grid";
import { ReportNarratives } from "@/components/reports/report-narratives";
import { ReportPageShell } from "@/components/reports/report-page-shell";
import { ReportQaPanel } from "@/components/reports/report-qa-panel";
import { ReportSectionHeader } from "@/components/reports/report-section-header";
import { ReportSummary } from "@/components/reports/report-summary";
import { ReportTrendCards } from "@/components/reports/report-trend-cards";
import { ReportWhatIfLab } from "@/components/reports/report-what-if-lab";
import {
  ActionFollowUpPanel,
  PrepLossPanel,
  PriceVariancePanel,
  PurchaseAnomalyPanel,
  RecipeDriftPanel,
  UsageDriftPanel,
  VarianceBreakdownPanel,
} from "@/components/reports/report-detector-panels";
import { formatAud } from "@/lib/format";
import { requireTenantRestaurantId } from "@/lib/tenant";
import { resolveFlags } from "@/services/feature-flags/feature-flag-service";
import { getLocalModelAvailability } from "@/services/llm/local-model";
import { getWeeklyReportContext } from "@/services/reports/report-context";
import { buildFirstInsightFromMetrics } from "@/services/reports/report-first-insight";
import { FirstInsightDisplay } from "@/app/admin/intake/components/first-insight-display";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function ReportDetailPage({ params }: PageProps) {
  const { id } = await params;

  let restaurantId: string;
  try {
    ({ restaurantId } = await requireTenantRestaurantId());
  } catch {
    notFound();
    return;
  }

  const reportContext = await getWeeklyReportContext(id, restaurantId);
  if (!reportContext) notFound();
  const { flags } = await resolveFlags(restaurantId);

  const {
    report,
    metrics,
    priorMetrics,
    insights,
    actions,
    ownerEvidence,
    chefEvidence,
    decisionBrief,
  } = reportContext;

  const firstInsight = buildFirstInsightFromMetrics(metrics, priorMetrics);

  const showReportQa = flags["ai.reportQa"] ?? true;
  const localAiAvailability = showReportQa
    ? await getLocalModelAvailability()
    : null;
  const showReportQaSection = Boolean(
    showReportQa && localAiAvailability?.available,
  );
  const hasHealthAndSupplier =
    (metrics.healthcheck?.length ?? 0) > 0 ||
    (metrics.supplierRecommendations?.length ?? 0) > 0;
  const hasDeepDive =
    (metrics.priceVarianceDetails?.length ?? 0) > 0 ||
    (metrics.purchaseAnomalies?.length ?? 0) > 0 ||
    (metrics.usageVarianceDetails?.length ?? 0) > 0 ||
    (metrics.recipeDriftFlags?.length ?? 0) > 0 ||
    (metrics.prepLossSignals?.length ?? 0) > 0 ||
    (metrics.actionFollowUp?.length ?? 0) > 0 ||
    Boolean(metrics.varianceBreakdown);
  const hasTrends =
    insights.filter(
      (item) => item.type !== "variance_summary" && item.type !== "positive_trend",
    ).length > 0;
  const hiddenSections = [
    showReportQaSection,
    true,
    true,
    true,
    true,
    true,
    hasHealthAndSupplier,
    hasDeepDive,
    hasTrends,
    true,
  ];
  const hiddenSectionCount = hiddenSections.filter(Boolean).length;

  return (
    <ReportPageShell
      backHref="/admin/reports"
      backLabel="Back to All Reports"
      actions={
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link
              href={`/api/reports/${id}/pdf`}
              target="_blank"
              rel="noopener noreferrer"
            >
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
      summary={<ReportSummary brief={decisionBrief} />}
    >
      <FirstInsightDisplay insight={firstInsight} reportId={id} />

      <CollapsibleSection
        triggerLabel="View more"
        itemCount={hiddenSectionCount}
        className="rounded-[1.5rem] border border-border/30 bg-card/12 px-4 py-4 md:px-5 md:py-5"
      >
        <div className="flex flex-col gap-10 md:gap-12">
          {showReportQaSection ? (
            <section className="flex flex-col gap-4">
              <ReportSectionHeader
                eyebrow="Q&A"
                title="Ask this report a direct question."
                description="Use the local model to clarify the report without recalculating anything. Answers stay grounded in this report's data only."
              />
              <ReportQaPanel reportId={id} />
            </section>
          ) : null}

          <section className="flex flex-col gap-4">
            <ReportSectionHeader
              eyebrow="Performance"
              title="How did your week land?"
              description="Revenue, food cost and recoverable profit at a glance."
            />
            <ReportKpiGrid metrics={metrics} />
          </section>

          <section className="flex flex-col gap-4">
            <ReportSectionHeader
              eyebrow="Executive Summary"
              title="What happened and what to do next."
              description="Two short briefs: one for ownership decisions, one for kitchen execution."
            />
            <ReportNarratives
              ownerNarrative={report.narrativeOwner}
              chefNarrative={report.narrativeChef}
              ownerEvidence={ownerEvidence}
              chefEvidence={chefEvidence}
              narrativeStatus={report.narrativeStatus}
              narrativeError={report.narrativeError}
            />
          </section>

          <section className="flex flex-col gap-4">
            <ReportSectionHeader
              eyebrow="Action Plan"
              title="What to do next."
              description="Owner and kitchen follow-up translated into structured actions with explicit evidence."
            />
            <ReportActionPlan actions={actions} />
          </section>

          <section className="flex flex-col gap-4">
            <ReportSectionHeader
              eyebrow="What-If"
              title="Stress-test your next move."
              description="Model pricing, yield, target and demand changes on top of this report without changing the report itself."
            />
            <ReportWhatIfLab reportId={id} baselineMetrics={metrics} />
          </section>

          <section className="flex flex-col gap-4">
            <ReportSectionHeader
              eyebrow="Analysis"
              title="Where is margin escaping?"
              description="Margin pressure, waste exposure and recommended next moves."
            />
            <ReportInsightLists metrics={metrics} />
          </section>

          {hasHealthAndSupplier ? (
            <section className="grid gap-4 xl:grid-cols-2">
              {(metrics.healthcheck?.length ?? 0) > 0 ? (
                <Card className="border-border/50 bg-background/45 shadow-none">
                  <CardHeader>
                    <CardTitle className="text-base">Healthcheck</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    {(metrics.healthcheck ?? []).map((alert) => (
                      <div
                        key={alert.code}
                        className="rounded-2xl border border-border/45 bg-secondary/25 px-4 py-3"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-sm font-medium">{alert.title}</p>
                          <Badge
                            variant={
                              alert.severity === "critical" ? "destructive" : "secondary"
                            }
                          >
                            {alert.severity}
                          </Badge>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{alert.detail}</p>
                        <p className="mt-2 text-xs text-muted-foreground">{alert.action}</p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}

              {(metrics.supplierRecommendations?.length ?? 0) > 0 ? (
                <Card className="border-border/50 bg-background/45 shadow-none">
                  <CardHeader>
                    <CardTitle className="text-base">Supplier recommendations</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-3">
                    {(metrics.supplierRecommendations ?? []).map((item) => (
                      <div
                        key={`${item.ingredientId ?? item.ingredientName}:${item.recommendation}`}
                        className="rounded-2xl border border-border/45 bg-secondary/25 px-4 py-3"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-sm font-medium">{item.ingredientName}</p>
                          <Badge variant="secondary">
                            {item.recommendation.replace(/_/g, " ")}
                          </Badge>
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{item.reason}</p>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Estimated impact: {formatAud(item.impactAud)}
                        </p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ) : null}
            </section>
          ) : null}

          {hasDeepDive ? (
            <section className="flex flex-col gap-4">
              <ReportSectionHeader
                eyebrow="Deep Dive"
                title="Evidence behind the numbers."
                description="Supplier price changes, unusual purchases, usage drift, and cost breakdown by ingredient."
              />
              <div className="grid gap-4 xl:grid-cols-2">
                {metrics.actionFollowUp && metrics.actionFollowUp.length > 0 ? (
                  <ActionFollowUpPanel items={metrics.actionFollowUp} />
                ) : null}
                {metrics.varianceBreakdown ? (
                  <VarianceBreakdownPanel
                    breakdown={metrics.varianceBreakdown}
                    totalVarianceAud={metrics.varianceAud}
                  />
                ) : null}
                <PriceVariancePanel items={metrics.priceVarianceDetails ?? []} />
                <PurchaseAnomalyPanel items={metrics.purchaseAnomalies ?? []} />
                <UsageDriftPanel items={metrics.usageVarianceDetails ?? []} />
                <RecipeDriftPanel items={metrics.recipeDriftFlags ?? []} />
                <PrepLossPanel items={metrics.prepLossSignals ?? []} />
              </div>
            </section>
          ) : null}

          {hasTrends ? (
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
        </div>
      </CollapsibleSection>
    </ReportPageShell>
  );
}
