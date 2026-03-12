"use client";

import { useEffect, useMemo, useState } from "react";
import { BarChart3, ExternalLink, Loader2, Sparkles, Star, Zap, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useSession } from "@/lib/auth-client";
import { formatAud, formatPct } from "@/lib/format";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { TablePagination, useTablePagination } from "@/components/admin/table-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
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

interface Report {
  id: string;
  weekStart: string;
  weekEnd: string;
  status: string;
  dataConfidence: string;
  savingsEstimated: number;
  generatedAt: string;
}

interface GenerateResult {
  ok: boolean;
  reportId?: string;
  status?: string;
  dci?: string;
  salesTotal?: number;
  foodCostRealPct?: number;
  varianceAud?: number;
  potentialSavingsAud?: number;
  error?: string;
  code?: string;
}

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  DRAFT: "secondary",
  GENERATED: "default",
  SENT: "default",
  FAILED: "destructive",
};

const DCI_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  HIGH: "default",
  MEDIUM: "secondary",
  LOW: "destructive",
};

export default function ReportsPage() {
  const session = useSession();
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Generate form state
  const [generateOpen, setGenerateOpen] = useState(false);
  const [weekStart, setWeekStart] = useState("");
  const [weekEnd, setWeekEnd] = useState("");
  const [sendEmail, setSendEmail] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genResult, setGenResult] = useState<GenerateResult | null>(null);

  // Feedback form state
  const [selectedReport, setSelectedReport] = useState<string | null>(null);
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [feedbackSaving, setFeedbackSaving] = useState(false);

  async function load() {
    setLoading(true);
    const res = await fetch("/api/reports");
    if (res.ok) {
      setReports(await res.json());
    }
    setLoading(false);
  }

  useEffect(() => {
    if (!session.isPending && session.data) {
      void load();
    }
  }, [session.isPending, session.data]);

  async function handleGenerate() {
    if (!weekStart || !weekEnd) {
      setGenResult({ ok: false, error: "Set week start and end dates before running the report." });
      return;
    }

    setGenerating(true);
    setGenResult(null);

    const res = await fetch("/api/reports/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weekStart, weekEnd, sendEmail }),
    });

    const data = await res.json();

    if (res.ok || res.status === 207 || res.status === 201) {
      setGenResult({ ok: true, ...data });
      void load();
    } else {
      setGenResult({ ok: false, error: data.error, code: data.code });
    }

    setGenerating(false);
  }

  async function handleFeedback() {
    if (!selectedReport) return;

    setFeedbackSaving(true);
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
    }

    setFeedbackSaving(false);
  }

  function openGenerateForm() {
    setGenResult(null);
    setWeekStart("");
    setWeekEnd("");
    setSendEmail(false);
    setGenerateOpen(true);
  }

  function openFeedback(reportId: string) {
    setRating("5");
    setComment("");
    setSelectedReport(reportId);
  }

  const filteredReports = useMemo(() => {
    if (!search.trim()) return reports;
    const q = search.toLowerCase();
    return reports.filter((report) => {
      const weekLabel = `${new Date(report.weekStart).toLocaleDateString()} ${new Date(report.weekEnd).toLocaleDateString()}`;
      return (
        weekLabel.toLowerCase().includes(q) ||
        report.status.toLowerCase().includes(q) ||
        report.dataConfidence.toLowerCase().includes(q)
      );
    });
  }, [reports, search]);
  const reportsPagination = useTablePagination(filteredReports);

  const { latestReport, totalSavings } = useMemo(() => ({
    latestReport: reports[0],
    totalSavings: reports.reduce((sum, report) => sum + Number(report.savingsEstimated), 0),
  }), [reports]);

  const selectedReportData = useMemo(
    () => reports.find((r) => r.id === selectedReport) ?? null,
    [reports, selectedReport]
  );

  return (
    <div className="flex flex-col gap-8">
      {/* Page header */}
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            <p className="eyebrow">Weekly Intelligence</p>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Reports</h1>
            <p className="text-sm text-muted-foreground">
              Run the full kitchen finance pipeline. Metrics, confidence scoring, narratives and email delivery — one controlled flow per week.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Reports</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{reports.length}</div>
              <p className="text-xs text-muted-foreground">generated so far</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Latest DCI</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{latestReport?.dataConfidence ?? "—"}</div>
              <p className="text-xs text-muted-foreground">
                {latestReport ? latestReport.status : "no report generated yet"}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Tracked Savings</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatAud(totalSavings)}</div>
              <p className="text-xs text-muted-foreground">cumulative estimated opportunity</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Last Generated</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {latestReport ? new Date(latestReport.generatedAt).toLocaleDateString() : "—"}
              </div>
              <p className="text-xs text-muted-foreground">
                {latestReport ? "most recent report date" : "awaiting first run"}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Inline generate report form */}
      {generateOpen ? (
        <Card>
          <CardHeader>
            <CardTitle>Generate Weekly Report</CardTitle>
            <CardDescription>
              Select the reporting window, optionally trigger email delivery, and run the metrics engine plus narrative layer.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {genResult?.ok ? (
              <div className="flex flex-col gap-5">
                <Alert>
                  <Sparkles className="h-4 w-4" />
                  <AlertTitle>Report generated · {genResult.status ?? "READY"}</AlertTitle>
                  <AlertDescription>
                    DCI {genResult.dci ?? "—"} · ref {genResult.reportId?.slice(0, 8) ?? "pending"}…
                  </AlertDescription>
                </Alert>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border border-border/70 bg-secondary/50 px-4 py-4">
                    <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Sales</p>
                    <p className="mt-1 text-xl font-semibold tracking-[-0.03em] text-foreground">{formatAud(genResult.salesTotal ?? 0)}</p>
                    <p className="text-xs text-muted-foreground">weekly revenue</p>
                  </div>
                  <div className="rounded-xl border border-border/70 bg-secondary/50 px-4 py-4">
                    <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Real FC%</p>
                    <p className="mt-1 text-xl font-semibold tracking-[-0.03em] text-foreground">{formatPct(genResult.foodCostRealPct ?? 0)}</p>
                    <p className="text-xs text-muted-foreground">cost ratio</p>
                  </div>
                  <div className="rounded-xl border border-border/70 bg-secondary/50 px-4 py-4">
                    <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Savings</p>
                    <p className="mt-1 text-xl font-semibold tracking-[-0.03em] text-foreground">{formatAud(genResult.potentialSavingsAud ?? 0)}</p>
                    <p className="text-xs text-muted-foreground">recoverable</p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => { setGenerateOpen(false); setGenResult(null); }}
                  >
                    Close
                  </Button>
                  {genResult.reportId ? (
                    <Button asChild className="flex-1">
                      <Link href={`/reports/${genResult.reportId}`}>
                        <ExternalLink data-icon="inline-start" />
                        View Full Report
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-5">
                {genResult && !genResult.ok ? (
                  <Alert variant="destructive">
                    <Sparkles className="h-4 w-4" />
                    <AlertTitle>Report generation failed</AlertTitle>
                    <AlertDescription>
                      {genResult.error ?? "The report pipeline did not complete successfully."}
                      {genResult.code ? (
                        <p className="mt-1 font-mono text-xs text-current/75">{genResult.code}</p>
                      ) : null}
                    </AlertDescription>
                  </Alert>
                ) : null}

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

                <div className="rounded-xl border border-border/70 bg-secondary/50 flex items-center justify-between gap-4 px-4 py-4">
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-semibold text-foreground">Send report email</p>
                    <p className="text-sm leading-6 text-muted-foreground">
                      Pipeline will attempt email delivery immediately after generation.
                    </p>
                  </div>
                  <Switch
                    checked={sendEmail}
                    onCheckedChange={setSendEmail}
                    aria-label="Toggle report email delivery"
                  />
                </div>

                <div className="flex gap-3">
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => { setGenerateOpen(false); setGenResult(null); }}
                  >
                    Cancel
                  </Button>
                  <Button className="flex-1" onClick={handleGenerate} disabled={generating}>
                    {generating ? (
                      <>
                        <Loader2 data-icon="inline-start" className="animate-spin" />
                        Generating Report
                      </>
                    ) : (
                      <>
                        <Zap data-icon="inline-start" />
                        Generate Report
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(20rem,0.75fr)]">
        {/* History card */}
        <Card>
          <CardHeader>
            <div className="flex items-start gap-4">
              <div className="flex flex-1 flex-col gap-1">
                <p className="eyebrow">History</p>
                <CardTitle>Report History</CardTitle>
                <CardDescription>
                  Track generated weeks, confidence levels and estimated savings. Jump directly to the full report or leave accuracy feedback.
                </CardDescription>
              </div>
              <Button size="sm" onClick={openGenerateForm} className="shrink-0 mt-0.5">
                <Zap data-icon="inline-start" className="size-3.5" />
                Generate Report
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {!loading && reports.length > 0 && (
              <TableToolbar
                searchPlaceholder="Filter by week, status or DCI..."
                searchValue={search}
                onSearch={(term) => {
                  setSearch(term);
                  reportsPagination.resetPage();
                }}
                count={filteredReports.length}
              />
            )}

            {loading ? (
              <div className="space-y-4">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : reports.length === 0 ? (
              <div className="py-8">
                <Empty>
                  <EmptyHeader>
                    <EmptyMedia variant="icon"><BarChart3 /></EmptyMedia>
                    <EmptyTitle>No reports generated yet</EmptyTitle>
                    <EmptyDescription>
                      When the weekly engine finishes a run, each result appears here with DCI, status, savings and direct access to the full report.
                    </EmptyDescription>
                  </EmptyHeader>
                  <EmptyContent>
                    <Button onClick={openGenerateForm}>
                      <Zap data-icon="inline-start" />
                      Generate first report
                    </Button>
                  </EmptyContent>
                </Empty>
              </div>
            ) : filteredReports.length === 0 ? (
              <div className="py-8 text-center text-sm text-muted-foreground">
                No reports match your filter.
              </div>
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Week</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>DCI</TableHead>
                      <TableHead>Est. Savings</TableHead>
                      <TableHead>Generated</TableHead>
                      <TableHead className="w-28 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reportsPagination.pageItems.map((report) => (
                      <TableRow key={report.id}>
                        <TableCell className="font-medium tabular-nums">
                          {new Date(report.weekStart).toLocaleDateString()} –{" "}
                          {new Date(report.weekEnd).toLocaleDateString()}
                        </TableCell>
                        <TableCell>
                          <Badge variant={STATUS_VARIANT[report.status] ?? "outline"}>{report.status}</Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={DCI_VARIANT[report.dataConfidence] ?? "outline"}>
                            {report.dataConfidence}
                          </Badge>
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatAud(Number(report.savingsEstimated))}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {new Date(report.generatedAt).toLocaleDateString()}
                        </TableCell>
                        <TableCell className="text-right">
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
                            <Button variant="ghost" size="icon-sm" asChild title="View report">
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

        {/* Latest result preview card */}
        <Card>
          <CardHeader>
            <p className="eyebrow">Preview</p>
            <CardTitle>Latest Result</CardTitle>
            <CardDescription>Quick preview of the most recently generated week.</CardDescription>
          </CardHeader>
          <CardContent>
            {latestReport ? (
              <div className="flex flex-col gap-6">
                <div className="flex flex-col gap-1">
                  <p className="text-xl font-semibold tracking-[-0.03em] text-foreground">
                    {new Date(latestReport.weekStart).toLocaleDateString()} – {new Date(latestReport.weekEnd).toLocaleDateString()}
                  </p>
                  <div className="flex items-center gap-2">
                    <Badge variant={STATUS_VARIANT[latestReport.status] ?? "outline"}>{latestReport.status}</Badge>
                    <Badge variant={DCI_VARIANT[latestReport.dataConfidence] ?? "outline"}>DCI {latestReport.dataConfidence}</Badge>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[0.9rem] border border-border/80 bg-secondary/50 p-4">
                    <p className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Est. Savings</p>
                    <p className="mt-1 text-lg font-semibold tracking-[-0.03em] text-foreground">{formatAud(Number(latestReport.savingsEstimated))}</p>
                  </div>
                  <div className="rounded-[0.9rem] border border-border/80 bg-secondary/50 p-4">
                    <p className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Generated</p>
                    <p className="mt-1 text-lg font-semibold tracking-[-0.03em] text-foreground">{new Date(latestReport.generatedAt).toLocaleDateString()}</p>
                  </div>
                </div>

                <Button asChild className="w-full">
                  <Link href={`/reports/${latestReport.id}`}>
                    Open Full Report
                    <ArrowRight data-icon="inline-end" className="size-4" />
                  </Link>
                </Button>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
                <div className="flex size-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
                  <Sparkles className="size-5" />
                </div>
                <p className="text-sm font-medium text-foreground">Awaiting First Run</p>
                <p className="max-w-[200px] text-xs text-muted-foreground">
                  Your first weekly report preview will appear here.
                </p>
                <Button variant="outline" size="sm" onClick={openGenerateForm} className="mt-2">
                  Generate Now
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Inline feedback form */}
      {selectedReport ? (
        <Card>
          <CardHeader>
            <CardTitle>Rate Report Accuracy</CardTitle>
            <CardDescription>
              {selectedReportData
                ? `${new Date(selectedReportData.weekStart).toLocaleDateString()} – ${new Date(selectedReportData.weekEnd).toLocaleDateString()} · `
                : ""}
              Capture whether the numbers and narrative matched what actually happened in the kitchen.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-5">
              <div className="grid gap-4 sm:grid-cols-2">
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

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => { setSelectedReport(null); setComment(""); setRating("5"); }}
                >
                  Cancel
                </Button>
                <Button className="flex-1" onClick={handleFeedback} disabled={feedbackSaving}>
                  {feedbackSaving ? (
                    <>
                      <Loader2 data-icon="inline-start" className="animate-spin" />
                      Saving Feedback
                    </>
                  ) : (
                    "Submit Feedback"
                  )}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
