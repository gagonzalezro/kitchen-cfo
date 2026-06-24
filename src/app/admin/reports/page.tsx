"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  BarChart3,
  ChefHat,
  Download,
  ExternalLink,
  Loader2,
  Sparkles,
  Star,
  Zap,
  ArrowRight,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/auth-client";
import { formatAud, formatDateLabel, formatPct } from "@/lib/format";
import { AdminEmptyState } from "@/components/admin/empty-state";
import { AdminPageHeader } from "@/components/admin/page-header";
import {
  AdminReadinessCard,
  type ReadinessCheck,
} from "@/components/admin/readiness-card";
import { AdminRailNote } from "@/components/admin/rail-note";
import { EngineHealthCard } from "@/components/admin/engine-health-card";
import { AdminSavedViews } from "@/components/admin/saved-views";
import { AdminSummaryCard } from "@/components/admin/summary-card";
import { AdminTableCellStack } from "@/components/admin/table-cell-stack";
import {
  ConfidenceBadge,
  type ConfidenceLevel,
} from "@/components/reports/confidence-badge";
import { TableToolbar } from "@/components/admin/table-toolbar";
import {
  TablePagination,
  useTablePagination,
} from "@/components/admin/table-pagination";
import {
  SortableTableHead,
  useTableSort,
} from "@/components/admin/sortable-table-head";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TableSkeleton } from "@/components/admin/table-skeleton";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { DataQualityPanel } from "@/components/admin/data-quality-panel";
import { sortItems } from "@/lib/table-sort";

interface Report {
  id: string;
  weekStart: string;
  weekEnd: string;
  status: string;
  narrativeStatus: string;
  dataConfidence: string;
  savingsEstimated: number;
  generatedAt: string;
  dciScore: number;
  salesTotal: number;
  salesDaysCount: number;
  foodCostRealPct: number;
  varianceAud: number;
  recipeCoveragePct: number;
  feedbackCount: number;
  feedbackAverage: number | null;
}

interface GenerateResult {
  ok: boolean;
  reportId?: string;
  status?: string;
  narrativeStatus?: string;
  narrativeError?: string | null;
  dci?: string;
  salesTotal?: number;
  foodCostRealPct?: number;
  varianceAud?: number;
  potentialSavingsAud?: number;
  error?: string;
  code?: string;
}

const STATUS_VARIANT: Record<
  string,
  "default" | "secondary" | "destructive" | "outline"
> = {
  DRAFT: "secondary",
  GENERATED: "default",
  SENT: "default",
  FAILED: "destructive",
};

const DCI_SORT_ORDER: Record<string, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
};

function asConfidenceLevel(value: string | undefined | null): ConfidenceLevel | null {
  if (value === "HIGH" || value === "MEDIUM" || value === "LOW") return value;
  return null;
}

const STATUS_FILTERS = [
  { value: "all", label: "All" },
  { value: "GENERATED", label: "Generated" },
  { value: "SENT", label: "Sent" },
  { value: "FAILED", label: "Failed" },
] as const;

type ReportFilter = (typeof STATUS_FILTERS)[number]["value"];
type ReportSortKey = "week" | "status" | "dci" | "savings" | "generated";

export default function ReportsPage() {
  const session = useSession();
  const router = useRouter();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<ReportFilter>("all");
  const { sort, toggleSort } = useTableSort<ReportSortKey>({
    key: "week",
    direction: "desc",
  });

  // Smart date defaults — pre-fill last completed week (Mon–Sun)
  const defaultWeek = useMemo(() => {
    const now = new Date();
    const day = now.getDay(); // 0=Sun, 1=Mon, ...
    // Go back to last Monday: if today is Mon, go back 7 days
    const daysToLastMon = day === 0 ? 6 : day - 1 + 7;
    const lastMon = new Date(now);
    lastMon.setDate(now.getDate() - daysToLastMon);
    const lastSun = new Date(lastMon);
    lastSun.setDate(lastMon.getDate() + 6);
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    return { start: fmt(lastMon), end: fmt(lastSun) };
  }, []);

  // Generate form state
  const [generateOpen, setGenerateOpen] = useState(false);
  const [weekStart, setWeekStart] = useState(defaultWeek.start);
  const [weekEnd, setWeekEnd] = useState(defaultWeek.end);
  const [sendEmail, setSendEmail] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genResult, setGenResult] = useState<GenerateResult | null>(null);

  // Feedback form state
  const [selectedReport, setSelectedReport] = useState<string | null>(null);
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [feedbackSaving, setFeedbackSaving] = useState(false);

  const refresh = useCallback(async () => {
    const res = await fetch("/api/reports");
    if (res.ok) setReports(await res.json());
  }, []);

  useEffect(() => {
    if (session.isPending || !session.data) return;

    let cancelled = false;

    async function loadInitial() {
      const res = await fetch("/api/reports");
      const data = res.ok ? await res.json() : null;

      if (cancelled) return;

      if (data) {
        setReports(data);
      }

      setLoading(false);
    }

    void loadInitial();

    return () => {
      cancelled = true;
    };
  }, [session.isPending, session.data]);

  async function handleGenerate() {
    if (!weekStart || !weekEnd) {
      setGenResult({
        ok: false,
        error: "Set week start and end dates before running the report.",
      });
      return;
    }

    if (new Date(weekEnd) < new Date(weekStart)) {
      setGenResult({
        ok: false,
        error: "Week end must be on or after week start.",
      });
      return;
    }

    setGenerating(true);
    setGenResult(null);

    try {
      const res = await fetch("/api/reports/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekStart, weekEnd, sendEmail }),
      });

      const data = await res.json();

      if (res.ok || res.status === 207 || res.status === 201) {
        setGenResult({ ok: true, ...data });
        void refresh();
      } else {
        setGenResult({ ok: false, error: data.error, code: data.code });
      }
    } catch {
      setGenResult({ ok: false, error: "Network error. Please try again." });
    } finally {
      setGenerating(false);
    }
  }

  async function handleFeedback() {
    if (!selectedReport) return;

    setFeedbackSaving(true);
    try {
      const res = await fetch("/api/report-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weeklyReportId: selectedReport,
          accuracyRating: Number(rating),
          comment,
        }),
      });

      if (res.ok) {
        setSelectedReport(null);
        setComment("");
        setRating("5");
        toast.success("Feedback saved");
        void refresh();
      } else {
        toast.error("Failed to save feedback");
      }
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setFeedbackSaving(false);
    }
  }

  function openGenerateForm() {
    setGenResult(null);
    setWeekStart(defaultWeek.start);
    setWeekEnd(defaultWeek.end);
    setSendEmail(false);
    setGenerateOpen(true);
  }

  function openFeedback(reportId: string) {
    setRating("5");
    setComment("");
    setSelectedReport(reportId);
  }

  const filteredReports = useMemo(() => {
    // 1. Status filter
    const byStatus =
      filter === "all" ? reports : reports.filter((r) => r.status === filter);

    // 2. Search filter
    if (!search.trim()) return byStatus;
    const q = search.toLowerCase();
    return byStatus.filter((report) => {
      const weekLabel = `${new Date(report.weekStart).toLocaleDateString("en-AU")} ${new Date(report.weekEnd).toLocaleDateString("en-AU")}`;
      return (
        weekLabel.toLowerCase().includes(q) ||
        report.status.toLowerCase().includes(q) ||
        report.dataConfidence.toLowerCase().includes(q)
      );
    });
  }, [reports, filter, search]);
  const sortedReports = useMemo(
    () =>
      sortItems(filteredReports, sort, {
        week: (report) => new Date(report.weekStart),
        status: (report) => report.status,
        dci: (report) => DCI_SORT_ORDER[report.dataConfidence] ?? 0,
        savings: (report) => Number(report.savingsEstimated),
        generated: (report) => new Date(report.generatedAt),
      }),
    [filteredReports, sort],
  );
  const reportsPagination = useTablePagination(sortedReports);

  const { latestReport, totalSavings } = useMemo(() => {
    const sorted = [...reports].sort(
      (a, b) =>
        new Date(b.weekStart).getTime() - new Date(a.weekStart).getTime(),
    );
    return {
      latestReport: sorted[0] ?? null,
      totalSavings: reports.reduce(
        (sum, report) => sum + Number(report.savingsEstimated),
        0,
      ),
    };
  }, [reports]);
  const reportFilterOptions = useMemo(
    () =>
      STATUS_FILTERS.map((option) => ({
        value: option.value,
        label: option.label,
        description:
          option.value === "all"
            ? "Every weekly report already generated by the engine."
            : option.value === "GENERATED"
              ? "Reports generated successfully and ready to review."
              : option.value === "SENT"
                ? "Reports already delivered through the email flow."
                : "Runs that need review because generation did not complete cleanly.",
        count:
          option.value === "all"
            ? reports.length
            : reports.filter((report) => report.status === option.value).length,
      })),
    [reports],
  );
  const latestReportChecks = useMemo<ReadinessCheck[]>(
    () =>
      latestReport
        ? [
            {
              label: "Delivery status",
              detail:
                latestReport.status === "SENT"
                  ? "This report completed generation and email delivery."
                  : latestReport.status === "GENERATED"
                    ? "This report is generated and available to review in the app."
                    : "This report needs review before it can be trusted or delivered.",
              status:
                latestReport.status === "FAILED" ? "attention" : "complete",
            },
            {
              label: "Narrative layer",
              detail:
                latestReport.narrativeStatus === "FAILED"
                  ? "Metrics are valid, but the narrative layer failed. Use the action plan and evidence in the full report."
                  : "Narrative layer completed cleanly for the latest report.",
              status:
                latestReport.narrativeStatus === "FAILED"
                  ? "attention"
                  : "complete",
            },
            {
              label: "Confidence quality",
              detail:
                latestReport.dataConfidence === "HIGH"
                  ? "Confidence is strong enough to trust the action plan and weekly recommendations."
                  : latestReport.dataConfidence === "MEDIUM"
                    ? "Confidence is usable, but there may still be missing mappings or data gaps."
                    : "Confidence is low enough to require manual review before acting on the story.",
              status:
                latestReport.dataConfidence === "HIGH"
                  ? "complete"
                  : latestReport.dataConfidence === "MEDIUM"
                    ? "pending"
                    : "attention",
            },
            {
              label: "Savings signal",
              detail:
                Number(latestReport.savingsEstimated) > 0
                  ? `${formatAud(Number(latestReport.savingsEstimated))} of recoverable opportunity was identified in this week.`
                  : "No material recoverable savings signal was detected in this run.",
              status:
                Number(latestReport.savingsEstimated) > 0
                  ? "complete"
                  : "pending",
            },
          ]
        : [],
    [latestReport],
  );

  const selectedReportData = useMemo(
    () => reports.find((r) => r.id === selectedReport) ?? null,
    [reports, selectedReport],
  );

  const latestReportQualityGaps = useMemo(() => {
    if (!latestReport || latestReport.dataConfidence === "HIGH") {
      return { gaps: [], unavailable: [] };
    }
    const gaps: Array<{ label: string; impact: string; unlockAction: string }> = [];
    if (latestReport.salesDaysCount < 7) {
      gaps.push({
        label: "Sales coverage",
        impact: `Only ${latestReport.salesDaysCount} of 7 trading days have captured sales data.`,
        unlockAction: "Upload the missing days' sales data via Quick Start.",
      });
    }
    if (latestReport.recipeCoveragePct < 0.87) {
      gaps.push({
        label: "Recipe coverage",
        impact: `${formatPct(latestReport.recipeCoveragePct)} of revenue is mapped to recipes.`,
        unlockAction: "Add recipe compositions for the top-selling menu items in Recipes.",
      });
    }
    const unavailable: Array<{ label: string; reason: string; nextAction: string }> = [];
    if (latestReport.dataConfidence === "LOW") {
      unavailable.push({
        label: "Week-on-week comparison",
        reason: "Prior-week data is insufficient for a reliable comparison.",
        nextAction: "Generate more weekly reports to enable trend analysis.",
      });
    }
    return { gaps, unavailable };
  }, [latestReport]);

  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Weekly Intelligence"
        title="Reports"
        description="Run the full kitchen finance pipeline. Metrics, confidence scoring, narratives and email delivery, one controlled flow per week."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" asChild>
              <Link href="/api/admin/export?type=reports">
                <Download data-icon="inline-start" />
                Export CSV
              </Link>
            </Button>
            <Button onClick={openGenerateForm}>
              <Zap data-icon="inline-start" />
              Generate Report
            </Button>
          </div>
        }
        metrics={[
          {
            label: "Reports",
            value: reports.length,
            description: "generated so far",
            emphasis: "secondary",
          },
          {
            label: "Latest DCI",
            value: latestReport ? (
              <ConfidenceBadge
                level={asConfidenceLevel(latestReport.dataConfidence) ?? "LOW"}
              />
            ) : undefined,
            description: latestReport
              ? latestReport.status
              : "no report generated yet",
            unavailable: latestReport
              ? undefined
              : {
                  reason: "No weekly report has been generated yet.",
                  nextAction: "Generate a report after sales and purchase data are ready.",
                },
          },
          {
            label: "Tracked Savings",
            value: formatAud(totalSavings),
            description: "cumulative estimated opportunity",
            emphasis: "primary",
          },
          {
            label: "Last Generated",
            value: latestReport
              ? new Date(latestReport.generatedAt).toLocaleDateString("en-AU")
              : "—",
            description: latestReport
              ? "most recent report date"
              : "awaiting first run",
            emphasis: "secondary",
          },
        ]}
      />

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.18fr)_minmax(20rem,0.82fr)]">
        <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
          <CardHeader className="gap-3 px-6 py-6">
            <p className="eyebrow">History</p>
            <CardTitle className="text-lg">Report History</CardTitle>
            <CardDescription className="max-w-3xl text-sm leading-6">
              Track generated weeks, confidence levels and estimated savings.
              Jump directly to the full report or leave accuracy feedback.
            </CardDescription>
          </CardHeader>
          <CardContent className="px-6 pb-6 pt-0">
            {!loading && reports.length > 0 && (
              <TableToolbar
                title="Saved reports"
                searchPlaceholder="Filter by week, status or DCI..."
                searchValue={search}
                onSearch={(term) => {
                  setSearch(term);
                  reportsPagination.resetPage();
                }}
                count={filteredReports.length}
                filters={
                  <AdminSavedViews
                    label="Views"
                    value={filter}
                    onValueChange={(value) => {
                      setFilter(value);
                      reportsPagination.resetPage();
                    }}
                    options={reportFilterOptions}
                  />
                }
              />
            )}

            {loading ? (
              <TableSkeleton columns={6} />
            ) : reports.length === 0 ? (
              <div className="py-8">
                <AdminEmptyState
                  icon={<BarChart3 />}
                  title="No reports generated yet"
                  description="Generate the first Weekly Decision Brief after sales and purchase data are ready."
                  reason="There is no completed report run for this restaurant yet."
                  impact="Lost margin, recoverable margin, confidence, and the action plan are not available until the first report is generated."
                  action={{
                    label: "Generate first report",
                    onClick: openGenerateForm,
                  }}
                />
              </div>
            ) : filteredReports.length === 0 ? (
              <div className="py-8">
                <AdminEmptyState
                  icon={<BarChart3 />}
                  title="No reports match your filter"
                  description="Try another search term or reset the report filter."
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setSearch("");
                        setFilter("all");
                        reportsPagination.resetPage();
                      }}
                    >
                      Clear filters
                    </Button>
                  }
                  className="border-0 bg-transparent py-2"
                />
              </div>
            ) : (
              <div className="table-shell-muted overflow-x-auto">
                <Table className="min-w-[760px]">
                  <TableHeader>
                    <TableRow>
                      <SortableTableHead
                        column="week"
                        label="Week"
                        sort={sort}
                        onSort={toggleSort}
                      >
                        Week
                      </SortableTableHead>
                      <SortableTableHead
                        column="status"
                        label="Status"
                        sort={sort}
                        onSort={toggleSort}
                      >
                        Status
                      </SortableTableHead>
                      <SortableTableHead
                        column="dci"
                        label="DCI"
                        sort={sort}
                        onSort={toggleSort}
                      >
                        DCI
                      </SortableTableHead>
                      <SortableTableHead
                        column="savings"
                        label="Estimated Savings"
                        sort={sort}
                        onSort={toggleSort}
                        align="right"
                      >
                        Est. Savings
                      </SortableTableHead>
                      <SortableTableHead
                        column="generated"
                        label="Generated"
                        sort={sort}
                        onSort={toggleSort}
                      >
                        Generated
                      </SortableTableHead>
                      <TableHead className="w-28 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reportsPagination.pageItems.map((report) => (
                      <TableRow
                        key={report.id}
                        className="cursor-pointer"
                        tabIndex={0}
                        onClick={() => router.push(`/reports/${report.id}`)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            router.push(`/reports/${report.id}`);
                          }
                        }}
                      >
                        <TableCell>
                          <AdminTableCellStack
                            title={`${formatDateLabel(report.weekStart)} – ${formatDateLabel(report.weekEnd)}`}
                            description={`${report.salesDaysCount}/7 sales days · ${formatPct(report.recipeCoveragePct)} recipe coverage`}
                            titleClassName="tabular-nums"
                          />
                        </TableCell>
                        <TableCell>
                          <AdminTableCellStack
                            title={
                              <Badge
                                variant={STATUS_VARIANT[report.status] ?? "outline"}
                              >
                                {report.status}
                              </Badge>
                            }
                            description={
                              report.feedbackCount > 0
                                ? `${report.feedbackCount} feedback entr${report.feedbackCount === 1 ? "y" : "ies"}`
                                : "No feedback captured yet"
                            }
                            titleClassName="w-fit"
                          />
                        </TableCell>
                        <TableCell>
                          <AdminTableCellStack
                            title={
                              <ConfidenceBadge
                                level={asConfidenceLevel(report.dataConfidence) ?? "LOW"}
                              />
                            }
                            description={
                              report.dataConfidence === "HIGH"
                                ? `Score ${Math.round(report.dciScore)} · FC ${formatPct(report.foodCostRealPct)}`
                                : `${report.dataConfidence === "LOW" ? "Low confidence" : "Some data is incomplete"} · Score ${Math.round(report.dciScore)}`
                            }
                            titleClassName="w-fit"
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <AdminTableCellStack
                            title={formatAud(Number(report.savingsEstimated))}
                            description={`Sales ${formatAud(report.salesTotal)} · Variance ${formatAud(report.varianceAud)}`}
                            titleClassName="tabular-nums"
                            className="items-end"
                            descriptionClassName="text-right"
                          />
                        </TableCell>
                        <TableCell>
                          <AdminTableCellStack
                            title={formatDateLabel(report.generatedAt)}
                            description={
                              report.feedbackCount > 0 && report.feedbackAverage != null
                                ? `Accuracy ${report.feedbackAverage.toFixed(1)}/5`
                                : "Awaiting accuracy feedback"
                            }
                            titleClassName="text-muted-foreground"
                          />
                        </TableCell>
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openFeedback(report.id)}
                              title="Rate report accuracy"
                              aria-label={`Rate report ${report.id}`}
                            >
                              <Star />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              asChild
                              title="Chef panel"
                            >
                              <Link href={`/chef/${report.id}`}>
                                <ChefHat />
                              </Link>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              asChild
                              title="View report"
                            >
                              <Link href={`/reports/${report.id}`}>
                                <ExternalLink />
                              </Link>
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <TablePagination pagination={reportsPagination} />
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-4 xl:sticky xl:top-24 xl:self-start">
          {latestReport ? (
            <AdminReadinessCard
              title="Latest result"
              description="Quick read of the most recent weekly report before you open the full analysis."
              rows={[
                {
                  label: "Week",
                  value: `${new Date(latestReport.weekStart).toLocaleDateString("en-AU")} – ${new Date(latestReport.weekEnd).toLocaleDateString("en-AU")}`,
                  emphasis: "secondary",
                  valueClassName: "text-base leading-6",
                },
                {
                  label: "Status",
                  value: latestReport.status,
                  emphasis: "secondary",
                },
                {
                  label: "DCI",
                  value: (
                    <ConfidenceBadge
                      level={asConfidenceLevel(latestReport.dataConfidence) ?? "LOW"}
                    />
                  ),
                  emphasis: "primary",
                },
                {
                  label: "Generated",
                  value: new Date(
                    latestReport.generatedAt,
                  ).toLocaleDateString("en-AU"),
                  emphasis: "secondary",
                },
              ]}
              checks={latestReportChecks}
              action={
                <div className="flex w-full flex-col gap-2">
                  <Button asChild className="w-full">
                    <Link href={`/reports/${latestReport.id}`}>
                      Open full report
                      <ArrowRight data-icon="inline-end" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" className="w-full">
                    <Link href={`/chef/${latestReport.id}`}>
                      <ChefHat data-icon="inline-start" />
                      Chef panel
                    </Link>
                  </Button>
                </div>
              }
            />
          ) : (
            <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
              <CardHeader className="gap-3 px-6 py-6">
                <p className="eyebrow">Preview</p>
                <CardTitle className="text-lg">Latest Result</CardTitle>
                <CardDescription className="text-sm leading-6">
                  The newest weekly report summary will appear here after the
                  first run.
                </CardDescription>
              </CardHeader>
              <CardContent className="px-6 pb-6 pt-0">
                <AdminEmptyState
                  icon={<Sparkles />}
                  title="Awaiting first run"
                  description="Generate the first weekly report to unlock the preview rail and review flow."
                  reason="There is no latest report yet."
                  impact="Current confidence, lost margin, and recoverable margin cannot be reviewed from this rail."
                  action={{
                    label: "Generate now",
                    onClick: openGenerateForm,
                  }}
                  className="border-0 bg-transparent py-2"
                />
              </CardContent>
            </Card>
          )}

          {latestReport && latestReport.dataConfidence !== "HIGH" && (
            latestReportQualityGaps.gaps.length > 0 || latestReportQualityGaps.unavailable.length > 0
          ) ? (
            <DataQualityPanel
              coverageGaps={latestReportQualityGaps.gaps}
              unavailableCalculations={latestReportQualityGaps.unavailable}
            />
          ) : null}

          <AdminRailNote
            icon={<Sparkles className="size-4" />}
            title="Why this matters"
            description={
              latestReport
                ? "Use the latest report as the operating baseline, then capture accuracy feedback so the narrative layer keeps getting sharper week after week."
                : "A clean weekly run gives you one reliable operating narrative across revenue, food cost and recoverable savings."
            }
          />

          <EngineHealthCard />
        </div>
      </div>

      {/* Generate Report Dialog */}
      <Dialog
        open={generateOpen}
        onOpenChange={(open) => {
          if (!open) {
            setGenerateOpen(false);
            setGenResult(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Generate Weekly Report</DialogTitle>
            <DialogDescription>
              Select the reporting window, optionally trigger email delivery,
              and run the metrics engine plus narrative layer.
            </DialogDescription>
          </DialogHeader>

          {genResult?.ok ? (
            <>
              <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
                <div className="flex flex-col gap-4">
                  <Alert className="rounded-[1.35rem] border-border/55 bg-card/42 shadow-none">
                    <Sparkles className="h-4 w-4" />
                    <AlertTitle>
                      Report generated · {genResult.status ?? "READY"}
                    </AlertTitle>
                    <AlertDescription>
                      DCI {genResult.dci ?? "—"} · ref{" "}
                      {genResult.reportId?.slice(0, 8) ?? "pending"}…
                    </AlertDescription>
                  </Alert>
                  {genResult.narrativeStatus === "FAILED" ? (
                    <Alert className="rounded-[1.35rem] border-border/55 bg-background/34 shadow-none">
                      <Sparkles className="h-4 w-4" />
                      <AlertTitle>Narrative layer unavailable for this run</AlertTitle>
                      <AlertDescription>
                        {genResult.narrativeError ??
                          "The metrics and action plan were generated correctly, but the narrative layer failed."}
                      </AlertDescription>
                    </Alert>
                  ) : null}
                  <AdminRailNote
                    icon={<Sparkles className="size-4" />}
                    title="Next step"
                    description="Open the full report to review the action plan, evidence and narrative status, or leave it in history if you only needed the weekly batch recorded."
                  />
                </div>
                <AdminSummaryCard
                  title="Run summary"
                  rows={[
                    {
                      label: "Sales",
                      value: formatAud(genResult.salesTotal ?? 0),
                      emphasis: "secondary",
                    },
                    {
                      label: "Real FC%",
                      value: formatPct(genResult.foodCostRealPct ?? 0),
                      emphasis: "primary",
                    },
                    {
                      label: "Savings",
                      value: formatAud(genResult.potentialSavingsAud ?? 0),
                    },
                  ]}
                  footer={{
                    label: "DCI",
                    value: genResult.dci ? (
                      <ConfidenceBadge
                        level={asConfidenceLevel(genResult.dci) ?? "LOW"}
                      />
                    ) : (
                      "Not available"
                    ),
                    emphasis: "primary",
                  }}
                  className="max-w-none"
                />
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => {
                    setGenerateOpen(false);
                    setGenResult(null);
                  }}
                >
                  Close
                </Button>
                {genResult.reportId ? (
                  <Button asChild>
                    <Link href={`/reports/${genResult.reportId}`}>
                      <ExternalLink data-icon="inline-start" />
                      View Full Report
                    </Link>
                  </Button>
                ) : null}
              </DialogFooter>
            </>
          ) : (
            <>
              <div className="flex flex-col gap-4">
                {genResult && !genResult.ok ? (
                  <Alert
                    variant="destructive"
                    className="rounded-[1.35rem] border-destructive/35 bg-destructive/6 shadow-none"
                  >
                    <Sparkles className="h-4 w-4" />
                    <AlertTitle>Report generation failed</AlertTitle>
                    <AlertDescription>
                      {genResult.error ??
                        "The report pipeline did not complete successfully."}
                      {genResult.code ? (
                        <p className="mt-1 font-mono text-xs text-current/75">
                          {genResult.code}
                        </p>
                      ) : null}
                    </AlertDescription>
                  </Alert>
                ) : null}

                <div className="shell-card-muted px-5 py-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="report-week-start">Week start</Label>
                      <Input
                        id="report-week-start"
                        type="date"
                        value={weekStart}
                        onChange={(event) => setWeekStart(event.target.value)}
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="report-week-end">Week end</Label>
                      <Input
                        id="report-week-end"
                        type="date"
                        value={weekEnd}
                        onChange={(event) => setWeekEnd(event.target.value)}
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-[1.35rem] border border-border/55 bg-background/38 px-5 py-5">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-semibold text-foreground">
                        Send report email
                      </p>
                      <p className="text-sm leading-6 text-muted-foreground">
                        Pipeline will attempt email delivery immediately after
                        generation.
                      </p>
                    </div>
                    <Switch
                      checked={sendEmail}
                      onCheckedChange={setSendEmail}
                      aria-label="Toggle report email delivery"
                    />
                  </div>
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => {
                    setGenerateOpen(false);
                    setGenResult(null);
                  }}
                >
                  Cancel
                </Button>
                <Button onClick={handleGenerate} disabled={generating}>
                  {generating ? (
                    <>
                      <Loader2
                        data-icon="inline-start"
                        className="animate-spin"
                      />
                      Generating Report
                    </>
                  ) : (
                    <>
                      <Zap data-icon="inline-start" />
                      Generate Report
                    </>
                  )}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Feedback Dialog */}
      <Dialog
        open={!!selectedReport}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedReport(null);
            setComment("");
            setRating("5");
          }
        }}
      >
        <DialogContent className="sm:max-w-115">
          <DialogHeader>
            <DialogTitle>Rate Report Accuracy</DialogTitle>
            <DialogDescription>
              {selectedReportData
                ? `${new Date(selectedReportData.weekStart).toLocaleDateString("en-AU")} – ${new Date(selectedReportData.weekEnd).toLocaleDateString("en-AU")} · `
                : ""}
              Capture whether the numbers and narrative matched what actually
              happened in the kitchen.
            </DialogDescription>
          </DialogHeader>

          <div className="shell-card-muted px-5 py-5">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="feedback-rating">Accuracy rating</Label>
                <Select value={rating} onValueChange={setRating}>
                  <SelectTrigger id="feedback-rating">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectItem value="1">1 · Poor</SelectItem>
                      <SelectItem value="2">2 · Weak</SelectItem>
                      <SelectItem value="3">3 · Fair</SelectItem>
                      <SelectItem value="4">4 · Strong</SelectItem>
                      <SelectItem value="5">5 · Excellent</SelectItem>
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="feedback-comment">Comment</Label>
                <Textarea
                  id="feedback-comment"
                  rows={4}
                  value={comment}
                  onChange={(event) => setComment(event.target.value)}
                  placeholder="Anything the narrative or numbers missed…"
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setSelectedReport(null);
                setComment("");
                setRating("5");
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleFeedback} disabled={feedbackSaving}>
              {feedbackSaving ? (
                <>
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                  Saving Feedback
                </>
              ) : (
                "Submit Feedback"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
