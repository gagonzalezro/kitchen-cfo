"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckSquare,
  DollarSign,
  ListTodo,
  PackageCheck,
  ShoppingCart,
  Tag,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatDateLabel, formatPct } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  FcTrendChart,
  RevenueVarianceChart,
  type TrendDataPoint,
} from "@/components/admin/dashboard-charts";
import { TableSkeleton } from "@/components/admin/table-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

interface ReportSummary {
  id: string;
  weekStart: string;
  weekEnd: string;
  status: string;
  dataConfidence: string;
  savingsEstimated: number;
  salesTotal: number | null;
  foodCostRealPct: number | null;
  varianceAud: number | null;
  recipeCoveragePct: number | null;
  foodCostTargetPct: number | null;
  salesDaysCount?: number | null;
  dciScore?: number | null;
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
        const res = await fetch("/api/reports?view=dashboard");
        if (!cancelled && res.ok) setReports(await res.json());
      } catch {
        // Keep the dashboard in an empty state if the report API fails.
      }
      if (!cancelled) setLoading(false);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [session.isPending, session.data]);

  const reportRows = useMemo(
    () =>
      [...reports]
        .sort(
          (a, b) =>
            new Date(b.weekStart).getTime() - new Date(a.weekStart).getTime(),
        ),
    [reports],
  );

  const latest = reportRows[0] ?? null;
  const metricRows = useMemo(
    () =>
      reportRows.filter(
        (report) =>
          report.salesTotal !== null ||
          report.foodCostRealPct !== null ||
          report.varianceAud !== null ||
          report.recipeCoveragePct !== null,
      ),
    [reportRows],
  );
  const prior = metricRows.find((report) => report.id !== latest?.id) ?? null;
  const trendWeeks = useMemo(() => metricRows.slice(0, 8).reverse(), [metricRows]);

  const chartData: TrendDataPoint[] = useMemo(
    () =>
      trendWeeks.map((week) => ({
        weekLabel: formatDateLabel(week.weekStart),
        fcPct: week.foodCostRealPct ?? 0,
        revenue: week.salesTotal ?? 0,
        variance: Math.abs(week.varianceAud ?? 0),
        savings: Number(week.savingsEstimated),
        id: week.id,
      })),
    [trendWeeks],
  );

  const revTrend =
    latest && prior && prior.salesTotal && prior.salesTotal > 0
      ? (((latest.salesTotal ?? 0) - prior.salesTotal) / prior.salesTotal) * 100
      : null;

  if (loading) {
    return <TableSkeleton columns={4} />;
  }

  if (!latest) {
    return (
      <Card className="rounded-3xl border-border bg-card shadow-[var(--shadow-soft)]">
        <CardContent className="p-0">
          <Empty>
            <EmptyMedia variant="icon">
              <BarChart3 />
            </EmptyMedia>
            <EmptyHeader>
              <EmptyTitle>No weekly report data yet</EmptyTitle>
              <EmptyDescription>
                Generate a report from sales, purchases, recipes and ingredients
                before this dashboard shows business impact.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild>
                <Link href="/admin/reports">
                  <BarChart3 data-icon="inline-start" />
                  Generate weekly brief
                </Link>
              </Button>
            </EmptyContent>
          </Empty>
        </CardContent>
      </Card>
    );
  }

  const salesTotal = latest.salesTotal ?? 0;
  const foodCostPct = latest.foodCostRealPct ?? 0;
  const targetPct = latest.foodCostTargetPct ?? 30;
  const variance = Math.abs(latest.varianceAud ?? 0);
  const savings = Number(latest.savingsEstimated);
  const recipeCoverage = latest.recipeCoveragePct ?? 0;
  const recoverablePct = salesTotal > 0 ? (savings / salesTotal) * 100 : 0;
  const hasMetrics =
    latest.salesTotal !== null ||
    latest.foodCostRealPct !== null ||
    latest.varianceAud !== null ||
    latest.recipeCoveragePct !== null;
  const varianceLabel = latest.varianceAud !== null ? formatWholeAud(variance) : "Metrics pending";
  const savingsLabel =
    Number.isFinite(savings) && savings > 0 ? formatWholeAud(savings) : "Review report";

  return (
    <div className="flex flex-col gap-5">
      <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Sales"
          value={latest.salesTotal !== null ? formatWholeAud(salesTotal) : "—"}
          meta={
            revTrend !== null ? (
              <>
                <span className="font-bold text-[var(--success)]">
                  {revTrend >= 0 ? "▲" : "▼"} {Math.abs(revTrend).toFixed(1)}%
                </span>{" "}
                vs last week
              </>
            ) : (
              "latest report"
            )
          }
          icon={<TrendingUp className="size-7" />}
          tone="teal"
        />
        <MetricCard
          label="Food Cost"
          value={latest.foodCostRealPct !== null ? formatPct(foodCostPct) : "—"}
          meta={
            <>
              <span className="font-bold text-[var(--danger)]">
                ▲ {Math.max(foodCostPct - targetPct, 0).toFixed(1)} pp
              </span>{" "}
              vs target ({formatPct(targetPct)})
            </>
          }
          icon={<Tag className="size-7" />}
          tone="coral"
        />
        <MetricCard
          label="Variance"
          value={latest.varianceAud !== null ? formatWholeAud(variance) : "—"}
          meta={
            latest.varianceAud !== null ? (
              <span className="font-semibold text-[var(--danger)]">Above target</span>
            ) : (
              "metrics snapshot pending"
            )
          }
          icon={<TrendingDown className="size-7" />}
          tone="coral"
        />
        <MetricCard
          label="Recoverable Margin"
          value={Number.isFinite(savings) && savings > 0 ? formatWholeAud(savings) : "—"}
          meta={
            <>
            <span className="font-bold text-[var(--success)]">
                {salesTotal > 0 ? recoverablePct.toFixed(1) : "0.0"}%
              </span>{" "}
              of sales
            </>
          }
          icon={<DollarSign className="size-7" />}
          tone="green"
        />
      </section>

      <section className="flex items-center gap-5 rounded-2xl border border-[rgb(239_90_90_/_0.28)] bg-[#fffaf8] px-6 py-4">
        <div className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[var(--danger)] text-white">
          <AlertCircle className="size-7" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 lg:flex-row lg:items-baseline lg:gap-7">
          <p className="text-xl font-bold text-[var(--text-primary)]">
            {hasMetrics ? `You lost ${varianceLabel} this week` : "Latest report is ready"}
          </p>
          <p className="text-lg text-[var(--text-primary)]">
            {hasMetrics
              ? `Top actions could recover ${savingsLabel}`
              : "Open the report to review its available detail"}
          </p>
        </div>
        <Badge variant="outline">{confidenceLabel(latest.dataConfidence)}</Badge>
        <Button asChild variant="ghost" size="icon" aria-label="Open latest report">
          <Link href={`/reports/${latest.id}`}>
            <ArrowRight />
          </Link>
        </Button>
      </section>

      {chartData.length > 0 ? (
        <section className="grid gap-5 xl:grid-cols-2">
          <RevenueVarianceChart data={chartData} />
          <FcTrendChart data={chartData} targetPct={targetPct} />
        </section>
      ) : (
        <Card className="rounded-3xl border-border bg-card shadow-[var(--shadow-soft)]">
          <CardContent className="p-0">
            <Empty>
              <EmptyMedia variant="icon">
                <BarChart3 />
              </EmptyMedia>
              <EmptyHeader>
                <EmptyTitle>Report found without chart metrics</EmptyTitle>
                <EmptyDescription>
                  This dashboard is reading the report record from the database,
                  but the metrics snapshot is not available for charts yet.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button asChild variant="outline">
                  <Link href={`/reports/${latest.id}`}>Open report</Link>
                </Button>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
      )}

      <section className="grid gap-5 xl:grid-cols-[1fr_1.05fr_1.08fr]">
        <Card className="rounded-3xl border-border bg-white shadow-[var(--shadow-soft)]">
          <CardHeader className="flex flex-row items-center justify-between px-6 py-5">
            <CardTitle className="text-lg font-bold text-[var(--text-primary)]">
              Margin Signals
            </CardTitle>
            <Button asChild variant="outline" size="sm" className="rounded-lg">
              <Link href={`/reports/${latest.id}`}>View all</Link>
            </Button>
          </CardHeader>
          <CardContent className="px-6 pb-6 pt-0">
            <div className="flex flex-col gap-4">
              {[
                [
                  "1",
                  "Food cost variance",
                  latest.foodCostRealPct !== null
                    ? `${formatPct(foodCostPct)} vs target ${formatPct(targetPct)}`
                    : "metrics snapshot pending",
                  latest.varianceAud !== null ? formatWholeAud(variance) : "—",
                  variance > 0 ? "Hot" : "On track",
                  variance > 0 ? "danger" : "success",
                ],
                [
                  "2",
                  "Recoverable margin",
                  latest.salesTotal !== null && salesTotal > 0
                    ? `${recoverablePct.toFixed(1)}% of sales`
                    : "latest report estimate",
                  Number.isFinite(savings) && savings > 0 ? formatWholeAud(savings) : "—",
                  "Recoverable",
                  "success",
                ],
                [
                  "3",
                  "Recipe coverage",
                  "latest report coverage",
                  latest.recipeCoveragePct !== null ? formatPct(recipeCoverage) : "—",
                  recipeCoverage >= 90 ? "High" : "Watch",
                  recipeCoverage >= 90 ? "success" : "warning",
                ],
              ].map(([rank, name, detail, impact, severity, tone]) => (
                <div
                  key={name}
                  className="grid grid-cols-[2rem_1fr_auto_auto] items-center gap-3 border-b border-border pb-3 last:border-0 last:pb-0"
                >
                  <Badge variant={badgeVariant(tone)}>{rank}</Badge>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--text-primary)]">
                      {name}
                    </p>
                    <p className="truncate text-sm text-muted-foreground">{detail}</p>
                  </div>
                  <div
                    className={cn(
                      "text-right font-bold",
                      tone === "danger" && "text-[var(--danger)]",
                      tone === "success" && "text-[var(--success)]",
                      tone === "warning" && "text-[#c56f00]",
                    )}
                  >
                    {impact}
                  </div>
                  <Badge variant={badgeVariant(tone)}>{severity}</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-3xl border-border bg-white shadow-[var(--shadow-soft)]">
          <CardHeader className="flex flex-row items-center justify-between px-6 py-5">
            <CardTitle className="text-lg font-bold text-[var(--text-primary)]">
              Recommended Actions
            </CardTitle>
            <Button asChild variant="outline" size="sm" className="rounded-lg">
              <Link href={`/reports/${latest.id}`}>View all</Link>
            </Button>
          </CardHeader>
          <CardContent className="px-6 pb-6 pt-0">
            <div className="flex flex-col gap-3">
              {[
                [
                  PackageCheck,
                  "Review latest report detail",
                  `Potential recovery ${
                    Number.isFinite(savings) && savings > 0
                      ? formatWholeAud(savings)
                      : "pending"
                  }`,
                  "coral",
                ],
                [
                  ShoppingCart,
                  "Check supplier and purchase variance",
                  `Variance ${latest.varianceAud !== null ? formatWholeAud(variance) : "pending"}`,
                  "amber",
                ],
                [
                  ListTodo,
                  "Prioritize recipe coverage gaps",
                  `Coverage ${
                    latest.recipeCoveragePct !== null ? formatPct(recipeCoverage) : "pending"
                  }`,
                  "teal",
                ],
              ].map(([Icon, title, subtitle, tone]) => {
                const ActionIcon = Icon as typeof PackageCheck;
                return (
                  <div
                    key={title as string}
                    className="flex items-center gap-4 rounded-xl border border-border bg-white px-4 py-3"
                  >
                    <div
                      className={cn(
                        "flex size-11 items-center justify-center rounded-xl",
                        tone === "coral" && "bg-[var(--soft-coral)] text-[var(--danger)]",
                        tone === "amber" && "bg-[var(--soft-amber)] text-[#c56f00]",
                        tone === "teal" && "bg-[var(--soft-teal)] text-[#0a968b]",
                      )}
                    >
                      <ActionIcon className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-[var(--text-primary)]">
                        {title as string}
                      </p>
                      <p className="text-sm text-muted-foreground">{subtitle as string}</p>
                    </div>
                    <CheckSquare className="size-6 text-muted-foreground" />
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-3xl border-border bg-white shadow-[var(--shadow-soft)]">
          <CardHeader className="px-6 py-5">
            <CardTitle className="text-lg font-bold text-[var(--text-primary)]">
              Data Confidence
            </CardTitle>
          </CardHeader>
          <CardContent className="px-6 pb-6 pt-0">
            <div className="flex flex-col gap-5">
              {[
                [
                  "Recipe Coverage",
                  latest.recipeCoveragePct !== null ? formatPct(recipeCoverage) : "—",
                  "latest report recipe mapping",
                  "teal",
                ],
                ["Sales Days", `${latest.salesDaysCount ?? "—"}/7`, "days captured in latest report", "green"],
                [
                  "DCI Score",
                  latest.dciScore !== null && latest.dciScore !== undefined
                    ? `${latest.dciScore}`
                    : confidenceLabel(latest.dataConfidence),
                  "database confidence signal",
                  "navy",
                ],
              ].map(([label, value, detail, tone]) => (
                <div key={label} className="grid grid-cols-[3rem_1fr_auto] items-center gap-4">
                  <div
                    className={cn(
                      "flex size-11 items-center justify-center rounded-lg",
                      tone === "green" && "bg-[var(--soft-green)] text-[var(--success)]",
                      tone === "navy" && "bg-[var(--soft-navy)] text-[#1d6dde]",
                      tone === "teal" && "bg-[var(--soft-teal)] text-[#0a968b]",
                    )}
                  >
                    <BarChart3 className="size-5" />
                  </div>
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">{label}</p>
                    <p className="text-sm text-muted-foreground">{detail}</p>
                  </div>
                  <p
                    className={cn(
                      "text-xl font-bold",
                      tone === "green" && "text-[var(--success)]",
                      tone === "navy" && "text-[#1d6dde]",
                      tone === "teal" && "text-[#0a968b]",
                    )}
                  >
                    {value}
                  </p>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-border pt-4 text-sm">
                <span className="font-medium text-muted-foreground">
                  Overall confidence
                </span>
                <Badge variant="outline">{confidenceLabel(latest.dataConfidence)}</Badge>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      <footer className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
        <span>Data as of {formatDateLabel(latest.weekEnd)}</span>
        <span className="h-4 w-px bg-border" />
        <span>All amounts exclude tax and tip</span>
        <Button asChild variant="outline" size="sm" className="ml-auto rounded-lg">
          <Link href={`/reports/${latest.id}`}>
            View report <ArrowRight className="size-4" />
          </Link>
        </Button>
      </footer>
    </div>
  );
}

function MetricCard({
  label,
  value,
  meta,
  icon,
  tone,
}: {
  label: string;
  value: string;
  meta: React.ReactNode;
  icon: React.ReactNode;
  tone: "teal" | "coral" | "green";
}) {
  return (
    <Card className="rounded-3xl border-border bg-white shadow-[var(--shadow-soft)]">
      <CardContent className="flex items-center justify-between gap-4 p-6">
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">{label}</p>
          <p className="mt-2 text-[2rem] font-bold leading-none text-[var(--brand-primary)]">
            {value}
          </p>
          <p className="mt-3 text-sm text-muted-foreground">{meta}</p>
        </div>
        <div
          className={cn(
            "flex size-16 shrink-0 items-center justify-center rounded-full",
            tone === "teal" && "bg-[var(--soft-teal)] text-[#0a968b]",
            tone === "coral" && "bg-[var(--soft-coral)] text-[var(--danger)]",
            tone === "green" && "bg-[var(--soft-green)] text-[var(--success)]",
          )}
        >
          {icon}
        </div>
      </CardContent>
    </Card>
  );
}

function formatWholeAud(value: number) {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    maximumFractionDigits: 0,
  }).format(value);
}

function confidenceLabel(value: string) {
  return value ? value[0] + value.slice(1).toLowerCase() : "Unknown";
}

function badgeVariant(tone: string) {
  if (tone === "danger") return "destructive";
  if (tone === "success") return "secondary";
  return "outline";
}
