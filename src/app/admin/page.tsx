"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  ChefHat,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud, formatPct, formatDateLabel } from "@/lib/format";
import { AdminPageHeader } from "@/components/admin/page-header";
import { AdminRailNote } from "@/components/admin/rail-note";
import { AdminSummaryCard } from "@/components/admin/summary-card";
import { InsightPulse } from "@/components/admin/insight-pulse";
import { FcTrendChart, RevenueVarianceChart, type TrendDataPoint } from "@/components/admin/dashboard-charts";
import type { MetricHealth } from "@/components/admin/metric-card";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { TableSkeleton } from "@/components/admin/table-skeleton";
import { DataHealthDashboard } from "@/components/admin/data-health-dashboard";

interface ReportSummary {
  id: string;
  weekStart: string;
  weekEnd: string;
  status: string;
  dataConfidence: string;
  savingsEstimated: number;
  salesTotal: number;
  foodCostRealPct: number;
  varianceAud: number;
  recipeCoveragePct: number;
  foodCostTargetPct: number | null;
}

export default function DashboardPage() {
  const session = useSession();
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (session.isPending || !session.data) return;
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/reports");
        if (!cancelled && res.ok) setReports(await res.json());
      } catch {
        // Fetch failed — reports stays empty, dashboard shows empty state
      }
      if (!cancelled) setLoading(false);
    }
    void load();
    return () => { cancelled = true; };
  }, [session.isPending, session.data]);

  // Sort by weekStart desc for trends
  const sorted = useMemo(
    () =>
      [...reports].sort(
        (a, b) => new Date(b.weekStart).getTime() - new Date(a.weekStart).getTime(),
      ),
    [reports],
  );

  const latest = sorted[0] ?? null;
  const prior = sorted[1] ?? null;

  // Multi-week trend data (most recent 8 weeks)
  const trendWeeks = useMemo(() => sorted.slice(0, 8).reverse(), [sorted]);

  // Chart-ready data points
  const chartData: TrendDataPoint[] = useMemo(
    () => trendWeeks.map((w) => ({
      weekLabel: formatDateLabel(w.weekStart),
      fcPct: w.foodCostRealPct,
      revenue: w.salesTotal,
      variance: Math.abs(w.varianceAud),
      savings: Number(w.savingsEstimated),
      id: w.id,
    })),
    [trendWeeks],
  );

  const totalSavings = useMemo(
    () => reports.reduce((sum, r) => sum + Number(r.savingsEstimated), 0),
    [reports],
  );

  const avgFcPct = useMemo(() => {
    if (sorted.length === 0) return 0;
    const recent = sorted.slice(0, 4);
    return recent.reduce((sum, r) => sum + r.foodCostRealPct, 0) / recent.length;
  }, [sorted]);

  const fcTrend = latest && prior ? latest.foodCostRealPct - prior.foodCostRealPct : null;
  const revTrend = latest && prior && prior.salesTotal > 0
    ? ((latest.salesTotal - prior.salesTotal) / prior.salesTotal) * 100
    : null;

  // Health indicators for metric cards
  const fcHealth: MetricHealth | undefined = latest
    ? latest.foodCostRealPct <= (latest.foodCostTargetPct ?? 30)
      ? "healthy"
      : latest.foodCostRealPct <= (latest.foodCostTargetPct ?? 30) + 3
        ? "watch"
        : "critical"
    : undefined;

  const savingsHealth: MetricHealth | undefined = totalSavings > 0
    ? "watch"
    : reports.length > 0
      ? "healthy"
      : undefined;

  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Kitchen Intelligence"
        title="Dashboard"
        description="Multi-week trends, financial trajectory and operational health across all generated reports."
        action={
          <Button asChild>
            <Link href="/admin/reports">
              <BarChart3 data-icon="inline-start" />
              All Reports
            </Link>
          </Button>
        }
        metrics={[
          {
            label: "Reports",
            value: reports.length,
            description: "total weeks analysed",
            emphasis: "secondary",
          },
          {
            label: "Avg FC% (4wk)",
            value: reports.length > 0 ? formatPct(avgFcPct) : "—",
            description: "rolling 4-week food cost average",
            emphasis: "primary",
            health: fcHealth,
            ...(fcTrend !== null && Math.abs(fcTrend) >= 0.5 && {
              trend: {
                label: `${fcTrend > 0 ? "+" : ""}${fcTrend.toFixed(1)}pp`,
                direction: fcTrend > 0 ? "up" as const : "down" as const,
                positiveDirection: "down" as const,
              },
            }),
          },
          {
            label: "Cumulative Savings",
            value: formatAud(totalSavings),
            description: totalSavings > 0
              ? `~${formatAud(totalSavings * 4)} projected monthly if sustained`
              : "total recoverable identified",
            health: savingsHealth,
          },
          {
            label: "Latest DCI",
            value: latest?.dataConfidence ?? "—",
            description: latest ? `week of ${formatDateLabel(latest.weekStart)}` : "no reports yet",
            emphasis: "secondary",
            health: latest?.dataConfidence === "HIGH" ? "healthy" : latest?.dataConfidence === "MEDIUM" ? "watch" : latest ? "critical" : undefined,
          },
        ]}
      />

      {/* Insight pulse — contextual one-liner about the latest week */}
      {latest && !loading && (
        <InsightPulse
          salesTotal={latest.salesTotal}
          foodCostRealPct={latest.foodCostRealPct}
          foodCostTargetPct={latest.foodCostTargetPct ?? 30}
          varianceAud={latest.varianceAud}
          varianceDirection={latest.varianceAud > 0 ? "OVER" : "UNDER"}
          potentialSavingsAud={Number(latest.savingsEstimated)}
          priorFcPct={prior?.foodCostRealPct ?? null}
          priorSalesTotal={prior?.salesTotal ?? null}
        />
      )}

      {loading ? (
        <TableSkeleton columns={4} />
      ) : reports.length === 0 ? (
        <>
          <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
            <CardContent className="flex flex-col items-center gap-4 py-12">
              <BarChart3 className="size-10 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">Generate your first report to see trends here.</p>
              <Button asChild>
                <Link href="/admin/reports">
                  <Zap data-icon="inline-start" />
                  Go to Reports
                </Link>
              </Button>
            </CardContent>
          </Card>
          <DataHealthDashboard />
        </>
      ) : (
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1.18fr)_minmax(20rem,0.82fr)]">
          {/* Main: Multi-week trend charts */}
          <div className="flex flex-col gap-6">
            <FcTrendChart data={chartData} targetPct={latest?.foodCostTargetPct ?? undefined} />
            <RevenueVarianceChart data={chartData} />

            {/* Revenue + Variance Table */}
            <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
              <CardHeader className="gap-3 px-6 py-6">
                <p className="eyebrow">Detail</p>
                <CardTitle className="text-lg">Weekly Financial Summary</CardTitle>
              </CardHeader>
              <CardContent className="px-6 pb-6 pt-0">
                <div className="grid gap-px overflow-hidden rounded-lg border border-border/40">
                  <div className="grid grid-cols-5 gap-px bg-muted/30 px-4 py-2.5 text-xs font-medium text-muted-foreground">
                    <span>Week</span>
                    <span className="text-right">Revenue</span>
                    <span className="text-right">FC%</span>
                    <span className="text-right">Variance</span>
                    <span className="text-right">Savings</span>
                  </div>
                  {trendWeeks.map((week) => (
                    <Link
                      key={week.id}
                      href={`/reports/${week.id}`}
                      className="grid grid-cols-5 gap-px px-4 py-2.5 text-sm tabular-nums transition-colors hover:bg-muted/20"
                    >
                      <span className="text-muted-foreground">{formatDateLabel(week.weekStart)}</span>
                      <span className="text-right">{formatAud(week.salesTotal)}</span>
                      <span className="text-right">{formatPct(week.foodCostRealPct)}</span>
                      <span className={`text-right ${week.varianceAud > 0 ? "text-red-400" : "text-emerald-400"}`}>
                        {week.varianceAud > 0 ? "+" : ""}{formatAud(week.varianceAud)}
                      </span>
                      <span className="text-right text-muted-foreground">{formatAud(Number(week.savingsEstimated))}</span>
                    </Link>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Rail: Latest Report + Trends */}
          <div className="flex flex-col gap-4 xl:sticky xl:top-24 xl:self-start">
            {latest && (
              <AdminSummaryCard
                title="Latest week"
                rows={[
                  {
                    label: "Week",
                    value: `${formatDateLabel(latest.weekStart)} – ${formatDateLabel(latest.weekEnd)}`,
                    emphasis: "secondary",
                  },
                  {
                    label: "Revenue",
                    value: formatAud(latest.salesTotal),
                    emphasis: "primary",
                  },
                  {
                    label: "Food Cost",
                    value: formatPct(latest.foodCostRealPct),
                    emphasis: "primary",
                  },
                  {
                    label: "Variance",
                    value: formatAud(latest.varianceAud),
                  },
                ]}
                footer={{
                  label: "Recoverable",
                  value: formatAud(Number(latest.savingsEstimated)),
                  emphasis: "primary",
                  valueClassName: "text-(--tone-warning-foreground)",
                }}
                className="max-w-none"
              />
            )}

            {(fcTrend !== null || revTrend !== null) && (
              <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
                <CardHeader className="gap-3 px-6 py-5">
                  <p className="eyebrow">Week-over-week</p>
                  <CardTitle className="text-base">Movement</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-3 px-6 pb-5 pt-0">
                  {revTrend !== null && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-muted-foreground">Revenue</span>
                      <div className="flex items-center gap-1.5">
                        {revTrend > 0 ? (
                          <TrendingUp className="size-3.5 text-emerald-400" />
                        ) : (
                          <TrendingDown className="size-3.5 text-red-400" />
                        )}
                        <span className={`text-sm font-medium tabular-nums ${revTrend > 0 ? "text-emerald-400" : "text-red-400"}`}>
                          {revTrend > 0 ? "+" : ""}{revTrend.toFixed(1)}%
                        </span>
                      </div>
                    </div>
                  )}
                  {fcTrend !== null && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-muted-foreground">Food Cost</span>
                      <div className="flex items-center gap-1.5">
                        {fcTrend < 0 ? (
                          <TrendingDown className="size-3.5 text-emerald-400" />
                        ) : (
                          <TrendingUp className="size-3.5 text-red-400" />
                        )}
                        <span className={`text-sm font-medium tabular-nums ${fcTrend < 0 ? "text-emerald-400" : "text-red-400"}`}>
                          {fcTrend > 0 ? "+" : ""}{fcTrend.toFixed(1)}pp
                        </span>
                      </div>
                    </div>
                  )}
                  <Separator className="bg-border/40" />
                  <Button asChild variant="outline" size="sm" className="w-full">
                    <Link href={`/reports/${latest?.id}`}>
                      Open latest report
                      <ArrowRight data-icon="inline-end" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* Monthly projection card */}
            {latest && Number(latest.savingsEstimated) > 0 && (
              <Card className="gap-0 py-0 rounded-xl border-amber-500/20 bg-amber-500/5 shadow-none backdrop-blur-sm">
                <CardContent className="flex flex-col gap-2 px-5 py-4">
                  <p className="eyebrow text-amber-400/80">If you fix it</p>
                  <p className="text-sm leading-6 text-amber-200/90">
                    Closing this week&apos;s leaks would save{" "}
                    <span className="font-semibold tabular-nums">{formatAud(Number(latest.savingsEstimated) * 4)}/month</span>{" "}
                    based on current patterns.
                  </p>
                </CardContent>
              </Card>
            )}

            {latest && (
              <Button asChild variant="outline" className="w-full">
                <Link href={`/chef/${latest.id}`}>
                  <ChefHat data-icon="inline-start" />
                  Chef Panel
                </Link>
              </Button>
            )}

            <AdminRailNote
              icon={<BarChart3 className="size-4" />}
              title="How to read trends"
              description="Watch food cost trajectory across weeks — a sustained rise signals structural issues (supplier pricing, portioning drift), not single-week noise."
            />
            <DataHealthDashboard />
          </div>
        </div>
      )}
    </div>
  );
}
