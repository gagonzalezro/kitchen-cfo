"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  AlertCircle,
  CalendarDays,
  ChevronsUpDown,
  Eye,
  Loader2,
  PenLine,
  Sparkles,
  Trash2,
  Upload,
  UploadCloud,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud, formatDateLabel } from "@/lib/format";
import { AdminEmptyState } from "@/components/admin/empty-state";
import { AdminHistoryPreviewDialog } from "@/components/admin/history-preview-dialog";
import { AdminPageHeader } from "@/components/admin/page-header";
import {
  AdminReadinessCard,
  type ReadinessCheck,
  type ReadinessRow,
} from "@/components/admin/readiness-card";
import { AdminRailNote } from "@/components/admin/rail-note";
import { FileDropzone } from "@/components/admin/file-dropzone";
import { AdminSummaryCard } from "@/components/admin/summary-card";
import { AdminTableCellStack } from "@/components/admin/table-cell-stack";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { TableSkeleton } from "@/components/admin/table-skeleton";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { ErrorState } from "@/components/admin/error-state";
import { ImportReviewPanel } from "@/components/admin/import-review-panel";
import { TableToolbar } from "@/components/admin/table-toolbar";
import {
  TablePagination,
} from "@/components/admin/table-pagination";
import {
  SortableTableHead,
  useTableSort,
} from "@/components/admin/sortable-table-head";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group";
import { toast } from "sonner";


interface SalesBatch {
  id: string;
  weekStart: string;
  weekEnd: string;
  source: string;
  importedAt: string;
  _count: { lines: number };
  totalRevenue: number;
  uniqueItems: number;
  activeDays: number;
}

interface UploadResult {
  ok: boolean;
  linesImported?: number;
  linesRejected?: number;
  format?: string;
  batchId?: string;
  unmappedItems?: Array<{
    posCode: string;
    itemName?: string;
    occurrences?: number;
  }>;
  error?: string;
  detail?: string;
}

interface ValidationResult {
  ok: boolean;
  format?: string;
  totalRows?: number;
  validRows?: number;
  mappedRows?: number;
  linesRejected?: number;
  weekStart?: string;
  weekEnd?: string;
  duplicateBatch?: { id: string; importedAt: string } | null;
  unmappedItems?: Array<{
    posCode: string;
    itemName?: string;
    occurrences?: number;
  }>;
  error?: string;
}

interface SalesBatchDetail {
  id: string;
  weekStart: string;
  weekEnd: string;
  source: string;
  importedAt: string;
  lines: Array<{
    id: string;
    date: string;
    quantity: number;
    revenue: number | string;
    posItem: { name: string; posCode: string };
  }>;
}

type SalesBatchSortKey =
  | "week"
  | "format"
  | "lines"
  | "items"
  | "days"
  | "revenue"
  | "importedAt";

function formatSalesDate(value: string) {
  return formatDateLabel(value);
}

function formatSalesWeekRange(weekStart: string, weekEnd: string) {
  const start = formatSalesDate(weekStart);
  const end = formatSalesDate(weekEnd);
  return start === end ? start : `${start} – ${end}`;
}

type SalesMode = "upload" | "manual";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

/** Returns the Monday of the current ISO week. */
function currentMonday(): string {
  const now = new Date();
  const day = now.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setUTCDate(now.getUTCDate() + diff);
  return monday.toISOString().slice(0, 10);
}

/** Build 7 consecutive YYYY-MM-DD strings from a Monday start. */
function weekDates(weekStart: string): string[] {
  const start = new Date(weekStart + "T00:00:00Z");
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + i);
    return d.toISOString().slice(0, 10);
  });
}

interface ManualResult {
  ok: boolean;
  batchId?: string;
  daysWithSales?: number;
  totalRevenue?: number;
  replaced?: boolean;
  error?: string;
}

export default function SalesPage() {
  const session = useSession();
  const router = useRouter();
  const [mode, setMode] = useState<SalesMode>("upload");
  const [batches, setBatches] = useState<SalesBatch[]>([]);
  const [page, setPage] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const [salesSummary, setSalesSummary] = useState({ totalLines: 0, totalRevenueImported: 0, fullWeekCount: 0, latestDays: null as number | null });
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [validating, setValidating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);
  const [validationResult, setValidationResult] =
    useState<ValidationResult | null>(null);
  const [previewBatchId, setPreviewBatchId] = useState<string | null>(null);
  const [previewBatch, setPreviewBatch] = useState<SalesBatchDetail | null>(
    null,
  );
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const { sort, toggleSort } = useTableSort<SalesBatchSortKey>({
    key: "week",
    direction: "desc",
  });

  // ─── Manual entry state ───
  const [manualWeekStart, setManualWeekStart] = useState(currentMonday);
  const [dailyRevenues, setDailyRevenues] = useState<string[]>(Array(7).fill(""));
  const [submittingManual, setSubmittingManual] = useState(false);
  const [manualResult, setManualResult] = useState<ManualResult | null>(null);

  const manualTotal = useMemo(
    () => dailyRevenues.reduce((sum, v) => sum + (parseFloat(v) || 0), 0),
    [dailyRevenues],
  );

  function handleDayChange(index: number, value: string) {
    setDailyRevenues((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
    setManualResult(null);
  }

  function handleWeekStartChange(value: string) {
    setManualWeekStart(value);
    setManualResult(null);
  }

  async function handleManualSubmit() {
    // Client-side Monday check
    const d = new Date(manualWeekStart + "T00:00:00Z");
    if (d.getUTCDay() !== 1) {
      setManualResult({ ok: false, error: "Week start must be a Monday." });
      return;
    }

    const dates = weekDates(manualWeekStart);
    const entries = dates.map((date, i) => ({
      date,
      revenue: parseFloat(dailyRevenues[i]) || 0,
    }));

    setSubmittingManual(true);
    setManualResult(null);

    try {
      const res = await fetch("/api/sales/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekStart: manualWeekStart, entries }),
      });

      const data = await res.json().catch(() => ({ error: `Server error (${res.status})` }));

      if (res.ok || res.status === 201) {
        setManualResult({ ok: true, ...data });
        setDailyRevenues(Array(7).fill(""));
        toast.success(
          data.replaced
            ? `Week updated — ${data.daysWithSales} days, $${data.totalRevenue.toFixed(2)}`
            : `Saved — ${data.daysWithSales} days, $${data.totalRevenue.toFixed(2)}`
        );
        void refresh();
      } else {
        setManualResult({ ok: false, error: data.error ?? "Failed to save" });
      }
    } catch {
      setManualResult({ ok: false, error: "Network error" });
    } finally {
      setSubmittingManual(false);
    }
  }

  const refresh = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), sort: sort.key, direction: sort.direction });
    const res = await fetch(`/api/sales?${params}`);
    if (!res.ok) return;
    const data = await res.json() as { items: SalesBatch[]; totalItems: number; summary: typeof salesSummary };
    const lastPage = Math.max(1, Math.ceil(data.totalItems / 20));
    if (page > lastPage) { setPage(lastPage); return; }
    setBatches(data.items);
    setTotalItems(data.totalItems);
    setSalesSummary(data.summary);
  }, [page, sort.key, sort.direction]);

  useEffect(() => {
    if (session.isPending || !session.data) return;
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), sort: sort.key, direction: sort.direction });
    void fetch(`/api/sales?${params}`).then(async (res) => {
      if (!res.ok) return;
      const data = await res.json() as { items: SalesBatch[]; totalItems: number; summary: typeof salesSummary };
      if (cancelled) return;
      const lastPage = Math.max(1, Math.ceil(data.totalItems / 20));
      if (page > lastPage) { setPage(lastPage); return; }
      setBatches(data.items);
      setTotalItems(data.totalItems);
      setSalesSummary(data.summary);
    }).catch(() => {}).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [session.isPending, session.data, page, sort.key, sort.direction]);

  useEffect(() => {
    if (!previewBatchId) return;

    let cancelled = false;

    async function loadPreview() {
      setPreviewLoading(true);
      setPreviewError(null);
      setPreviewBatch(null);

      try {
        const res = await fetch(`/api/sales/${previewBatchId}`);
        if (!res.ok) {
          throw new Error("Could not load this batch preview.");
        }

        const data = (await res.json()) as SalesBatchDetail;

        if (cancelled) return;

        setPreviewBatch(data);
      } catch (error) {
        if (cancelled) return;

        setPreviewError(
          error instanceof Error
            ? error.message
            : "Could not load this batch preview.",
        );
      } finally {
        if (!cancelled) {
          setPreviewLoading(false);
        }
      }
    }

    void loadPreview();

    return () => {
      cancelled = true;
    };
  }, [previewBatchId]);

  function handleFileSelect(selected: File | null | undefined) {
    if (selected) {
      setFile(selected);
      setResult(null);
      setValidationResult(null);
    }
  }

  async function handleValidate() {
    if (!file) {
      setValidationResult({ ok: false, error: "Select a file before validating." });
      return;
    }

    setValidating(true);
    setValidationResult(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/sales/upload/validate", {
        method: "POST",
        body: formData,
      });

      const data = await res
        .json()
        .catch(() => ({ error: `Server error (${res.status})` }));

      if (res.ok) {
        setValidationResult({ ok: true, ...data });
      } else {
        setValidationResult({ ok: false, ...data });
      }
    } catch {
      setValidationResult({ ok: false, error: "Network error. Please try again." });
    } finally {
      setValidating(false);
    }
  }

  async function handleUpload() {
    if (!file) {
      setResult({ ok: false, error: "Select a file before uploading." });
      return;
    }

    setUploading(true);
    setResult(null);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/sales/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res
        .json()
        .catch(() => ({ error: `Server error (${res.status})` }));

      if (res.ok || res.status === 201) {
        setResult({ ok: true, ...data });
        setValidationResult(null);
        void refresh();
      } else if (res.status === 409) {
        toast.error(data.message || "This file was already uploaded");
        setResult(null);
      } else {
        setResult({ ok: false, ...data });
      }
    } catch {
      setResult({ ok: false, error: "Network error. Please try again." });
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(batchId: string) {
    setDeleting(batchId);
    try {
      const res = await fetch(`/api/sales/${batchId}`, { method: "DELETE" });
      if (res.ok) {
        await refresh();
        toast.success("Batch deleted");
      } else {
        const data = await res.json().catch(() => ({ error: "Delete failed" }));
        toast.error(data.error ?? "Delete failed");
      }
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setDeleting(null);
    }
  }

  function handlePreviewChange(open: boolean) {
    if (open) return;
    setPreviewBatchId(null);
    setPreviewBatch(null);
    setPreviewError(null);
  }

  function openPreview(batchId: string) {
    setPreviewBatch(null);
    setPreviewError(null);
    setPreviewBatchId(batchId);
  }

  const { totalLines, totalRevenueImported, fullWeekCount, latestDays } = salesSummary;
  const batchesPagination = {
    page, pageSize: 20, totalItems, totalPages: Math.max(1, Math.ceil(totalItems / 20)),
    startItem: totalItems ? (page - 1) * 20 + 1 : 0,
    endItem: Math.min(page * 20, totalItems), setPage, pageItems: batches,
  };
  const unmappedCount = result?.unmappedItems?.length ?? 0;
  const coveragePct =
    result?.ok && (result.linesImported ?? 0) + (result.linesRejected ?? 0) > 0
      ? Math.round(
          ((result.linesImported ?? 0) /
            ((result.linesImported ?? 0) + (result.linesRejected ?? 0))) *
            100,
        )
      : null;
  const uploadRows = useMemo<ReadinessRow[]>(
    () =>
      result?.ok
        ? [
            {
              label: "Format",
              value: result.format?.toUpperCase() ?? "Detected",
              emphasis: "secondary",
            },
            { label: "Imported", value: result.linesImported ?? 0 },
            {
              label: "Coverage",
              value: coveragePct !== null ? `${coveragePct}%` : "—",
              emphasis: "primary",
            },
            {
              label: "Unmapped",
              value: result.linesRejected ?? 0,
              valueClassName:
                unmappedCount > 0
                  ? "text-(--tone-warning-foreground)"
                  : undefined,
            },
          ]
        : [
            {
              label: "Selected file",
              value: file?.name ?? "No file selected",
              emphasis: "secondary",
              valueClassName: file
                ? "text-foreground text-base leading-6"
                : "text-muted-foreground text-base leading-6",
            },
            { label: "Imported", value: "—" },
            { label: "Coverage", value: "—", emphasis: "primary" },
            { label: "Unmapped", value: "—" },
          ],
    [coveragePct, file, result, unmappedCount],
  );
  const uploadChecks = useMemo<ReadinessCheck[]>(
    () => [
      {
        label: "File staged",
        detail: file
          ? `${file.name} is ready for intake.`
          : "Choose a CSV or JSON export to stage the next sales batch.",
        status: file ? "complete" : "pending",
      },
      {
        label: "Batch intake",
        detail: result?.ok
          ? `${result.linesImported ?? 0} lines were imported into sales history.`
          : (result?.error ?? "Upload a POS export to create a new batch."),
        status: result?.ok ? "complete" : result ? "attention" : "pending",
      },
      {
        label: "Mapping coverage",
        detail: result?.ok
          ? unmappedCount === 0
            ? "All detected POS codes mapped cleanly."
            : `${unmappedCount} code${unmappedCount === 1 ? "" : "s"} still need mapping before full coverage.`
          : "Coverage and unmapped codes will appear after the next upload.",
        status: result?.ok
          ? unmappedCount === 0
            ? "complete"
            : "attention"
          : "pending",
      },
      {
        label: "Report confidence",
        detail: result?.ok
          ? `${coveragePct ?? 0}% of the latest upload is usable for downstream reporting.`
          : "A clean upload improves recipe coverage and report confidence.",
        status: result?.ok ? "complete" : "pending",
      },
    ],
    [coveragePct, file, result, unmappedCount],
  );
  const previewMeta = useMemo(
    () => batches.find((batch) => batch.id === previewBatchId) ?? null,
    [batches, previewBatchId],
  );
  const previewSummary = useMemo(() => {
    if (!previewBatch) return null;

    let totalRevenue = 0;
    let totalQty = 0;
    const items = new Map<
      string,
      { posCode: string; name: string; quantity: number; revenue: number }
    >();

    for (const line of previewBatch.lines) {
      const revenue = Number(line.revenue);
      totalRevenue += revenue;
      totalQty += line.quantity;

      const current = items.get(line.posItem.posCode);
      if (current) {
        current.quantity += line.quantity;
        current.revenue += revenue;
      } else {
        items.set(line.posItem.posCode, {
          posCode: line.posItem.posCode,
          name: line.posItem.name,
          quantity: line.quantity,
          revenue,
        });
      }
    }

    return {
      totalRevenue,
      totalQty,
      uniqueItems: items.size,
      topItems: Array.from(items.values())
        .sort(
          (left, right) =>
            right.revenue - left.revenue || right.quantity - left.quantity,
        )
        .slice(0, 5),
    };
  }, [previewBatch]);
  const previewSummaryCard = previewMeta ? (
    <AdminSummaryCard
      title="Batch Summary"
      rows={
        previewSummary
          ? [
              {
                label: "Line items",
                value: previewBatch?.lines.length ?? 0,
                emphasis: "secondary",
              },
              {
                label: "Unique POS items",
                value: previewSummary.uniqueItems,
                emphasis: "secondary",
              },
              { label: "Qty sold", value: previewSummary.totalQty },
            ]
          : [
              { label: "Saved lines", value: previewMeta._count.lines },
              {
                label: "Format",
                value: previewMeta.source.toUpperCase(),
                emphasis: "secondary",
              },
            ]
      }
      footer={
        previewSummary
          ? {
              label: "Revenue",
              value: formatAud(previewSummary.totalRevenue),
              emphasis: "primary",
            }
          : undefined
      }
      className="max-w-none"
    />
  ) : null;
  const previewTitle = previewBatch
    ? formatSalesWeekRange(previewBatch.weekStart, previewBatch.weekEnd)
    : previewMeta
      ? formatSalesWeekRange(previewMeta.weekStart, previewMeta.weekEnd)
      : "Sales preview";
  const previewDescription = previewBatch
    ? `Imported ${formatSalesDate(previewBatch.importedAt)} · ${previewBatch.lines.length} sales lines in this batch.`
    : previewMeta
      ? `Loading quick summary for ${previewMeta._count.lines} imported lines.`
      : "Loading batch summary.";

  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Revenue Intake"
        title="Sales Upload"
        description="Bring weekly POS data into the operating model. This is the revenue layer the engine uses to measure recipe coverage, food cost and report confidence."
        metrics={[
          {
            label: "Upload Batches",
            value: totalItems,
            description: "saved imports",
            emphasis: "secondary",
          },
          {
            label: "Revenue Imported",
            value: formatAud(totalRevenueImported),
            description: `${totalLines} sales lines now inside the revenue layer`,
          },
          {
            label: "Full Weeks",
            value: fullWeekCount,
            description: latestDays !== null
              ? `${latestDays}/7 days in the latest batch`
              : "no uploads yet",
            emphasis: "secondary",
          },
          {
            label: "Current Coverage",
            value: coveragePct !== null ? `${coveragePct}%` : "—",
            description: result?.ok
              ? "from latest upload result"
              : "awaiting fresh import",
            emphasis: "primary",
          },
        ]}
      />

      <ToggleGroup
        type="single"
        value={mode}
        onValueChange={(v) => { if (v) setMode(v as SalesMode); }}
        className="self-start"
      >
        <ToggleGroupItem value="upload" className="gap-2">
          <Upload className="size-4" />
          Upload POS Export
        </ToggleGroupItem>
        <ToggleGroupItem value="manual" className="gap-2">
          <PenLine className="size-4" />
          Enter Daily Totals
        </ToggleGroupItem>
      </ToggleGroup>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.18fr)_minmax(20rem,0.82fr)]">
        {mode === "upload" ? (
        <Card
          id="upload"
          className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm"
        >
          <CardHeader className="gap-3 px-6 py-6">
            <CardTitle className="text-lg">Upload POS Export</CardTitle>
            <CardDescription className="max-w-2xl text-sm leading-6">
              Drop a daily or weekly POS export and the system detects the date
              range automatically. Discounts and negative-value promo lines are
              filtered during intake.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5 px-6 pb-6 pt-0">
            <FileDropzone
              file={file}
              onSelect={handleFileSelect}
              accept=".csv,.json"
              title="Drop your POS export here"
              hint="Click to browse or drop a .csv / .json file"
              ariaLabel="Upload POS export file"
              className="px-5 py-7"
            />

            <div className="flex flex-col gap-1">
              <p className="text-sm font-medium text-foreground">
                What happens next
              </p>
              <p className="text-sm leading-6 text-muted-foreground">
                The importer detects the source format, groups sales into a
                dated batch and flags unmapped POS codes before reports rely on
                the revenue.
              </p>
            </div>
          </CardContent>
        </Card>
        ) : (
        <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
          <CardHeader className="gap-3 px-6 py-6">
            <CardTitle className="text-lg">Enter Daily Totals</CardTitle>
            <CardDescription className="max-w-2xl text-sm leading-6">
              No POS export? Enter total daily revenue for the week.
              Days without sales can be left at 0.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5 px-6 pb-6 pt-0">
            <div className="flex flex-col gap-2">
              <Label htmlFor="manual-week-start">Week starting (Monday)</Label>
              <Input
                id="manual-week-start"
                type="date"
                value={manualWeekStart}
                onChange={(e) => handleWeekStartChange(e.target.value)}
                className="w-48"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {DAY_LABELS.map((day, i) => {
                const dates = weekDates(manualWeekStart);
                return (
                  <div key={day} className="flex flex-col gap-1.5">
                    <Label htmlFor={`day-${i}`} className="text-xs text-muted-foreground">
                      {day} · {dates[i]?.slice(5) ?? ""}
                    </Label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
                      <Input
                        id={`day-${i}`}
                        type="number"
                        min={0}
                        step={0.01}
                        placeholder="0.00"
                        value={dailyRevenues[i]}
                        onChange={(e) => handleDayChange(i, e.target.value)}
                        className="pl-7 tabular-nums"
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between rounded-[1.35rem] border border-border/45 bg-card/56 px-5 py-3">
              <span className="text-sm font-medium text-muted-foreground">Weekly total</span>
              <span className="text-lg font-semibold tabular-nums">
                {formatAud(manualTotal)}
              </span>
            </div>

            {manualResult && !manualResult.ok ? (
              <Alert
                variant="destructive"
                className="rounded-[1.35rem] border-destructive/35 bg-destructive/6 shadow-none"
              >
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Save failed</AlertTitle>
                <AlertDescription>{manualResult.error}</AlertDescription>
              </Alert>
            ) : null}

            <Button
              onClick={handleManualSubmit}
              disabled={submittingManual || manualTotal <= 0}
              className="w-full sm:w-auto sm:self-end"
            >
              {submittingManual ? (
                <>
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                  Saving
                </>
              ) : (
                <>
                  <CalendarDays data-icon="inline-start" />
                  Save weekly sales
                </>
              )}
            </Button>
          </CardContent>
        </Card>
        )}

        <div className="flex flex-col gap-4 xl:sticky xl:top-24 xl:self-start">
          {mode === "upload" ? (
          <>
          <AdminReadinessCard
            title="Upload status"
            description="Use this rail to confirm whether the next sales file is staged, imported and safe to trust in reporting."
            rows={uploadRows}
            checks={uploadChecks}
            action={
              result?.ok && result.batchId ? (
                <Button
                  className="w-full"
                  onClick={() => router.push(`/admin/sales/${result.batchId}`)}
                >
                  Open imported batch
                  <ArrowUpRight data-icon="inline-end" />
                </Button>
              ) : (
                <div className="flex w-full flex-col gap-2">
                  <Button
                    variant="outline"
                    onClick={handleValidate}
                    disabled={validating || uploading || !file}
                    className="w-full"
                  >
                    {validating ? (
                      <>
                        <Loader2
                          data-icon="inline-start"
                          className="animate-spin"
                        />
                        Validating file
                      </>
                    ) : (
                      "Validate file"
                    )}
                  </Button>
                  <Button
                    onClick={handleUpload}
                    disabled={uploading || validating || !file}
                    className="w-full"
                  >
                    {uploading ? (
                      <>
                        <Loader2
                          data-icon="inline-start"
                          className="animate-spin"
                        />
                        Uploading sales
                      </>
                    ) : (
                      <>
                        <Upload data-icon="inline-start" />
                        Upload file
                      </>
                    )}
                  </Button>
                </div>
              )
            }
          />

          {validationResult?.ok && !result?.ok ? (
            <ImportReviewPanel
              accepted={validationResult.mappedRows ?? 0}
              rejected={validationResult.linesRejected ?? 0}
              warnings={
                validationResult.duplicateBatch
                  ? [
                      `Duplicate of ${validationResult.duplicateBatch.importedAt.slice(0, 10)}.`,
                    ]
                  : []
              }
              assumptions={[
                `${validationResult.format?.toUpperCase() ?? "POS export"}${validationResult.weekStart && validationResult.weekEnd ? ` · ${formatSalesWeekRange(validationResult.weekStart, validationResult.weekEnd)}` : ""}`,
              ]}
              canContinue
              nextAction="Upload the file when the unmapped rows are acceptable, or fix the POS export and validate again."
            />
          ) : null}

          {validationResult && !validationResult.ok ? (
            <ErrorState
              title="Validation failed"
              description={
                validationResult.error ?? "The server rejected the file."
              }
              dataSaved="unknown"
              action={{
                label: "Validate again",
                onClick: () => {
                  void handleValidate();
                },
              }}
            />
          ) : null}

          {result && !result.ok ? (
            <ErrorState
              title="Upload failed"
              description={
                result.detail
                  ? `${result.error ?? "The server rejected the file."} ${result.detail.slice(0, 220)}`
                  : (result.error ?? "The server rejected the file.")
              }
              dataSaved={false}
              action={{
                label: "Try upload again",
                onClick: () => {
                  void handleUpload();
                },
              }}
            />
          ) : null}

          {result?.ok && unmappedCount > 0 ? (
            <Collapsible
              key={result.batchId ?? `unmapped-${unmappedCount}`}
              defaultOpen={unmappedCount <= 4}
              className="rounded-[1.35rem] border border-(--tone-warning-border) bg-(--tone-warning-bg)"
            >
              <div className="flex items-start justify-between gap-3 px-5 py-4">
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="text-sm font-semibold text-(--tone-warning-foreground)">
                    {unmappedCount} unmapped POS{" "}
                    {unmappedCount === 1 ? "code" : "codes"}
                  </p>
                  <p className="text-sm leading-6 text-(--tone-warning-foreground)/80">
                    These codes are excluded from recipe coverage and food cost
                    calculations until mapped.
                  </p>
                </div>
                <CollapsibleTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-(--tone-warning-foreground)"
                  >
                    Show codes
                    <ChevronsUpDown data-icon="inline-end" />
                  </Button>
                </CollapsibleTrigger>
              </div>
              <CollapsibleContent>
                <Separator className="bg-(--tone-warning-border)" />
                <div className="flex flex-wrap gap-2 px-5 py-4">
                  {result.unmappedItems?.map((item) => (
                    <Badge
                      key={item.posCode}
                      variant="outline"
                      className="font-mono text-xs"
                    >
                      {item.posCode}
                      {item.occurrences ? ` ×${item.occurrences}` : ""}
                    </Badge>
                  ))}
                </div>
              </CollapsibleContent>
            </Collapsible>
          ) : (
            <AdminRailNote
              icon={<Sparkles className="size-4" />}
              title={
                result?.ok ? "Revenue layer ready" : "Weekly intake guidance"
              }
              description={
                result?.ok
                  ? "A clean sales upload strengthens recipe coverage, food-cost accuracy and the confidence of the next report run."
                  : "Bring one clean sales batch in at a time so the reporting layer reflects the latest mapped revenue."
              }
            />
          )}
          </>
          ) : (
          <AdminRailNote
            icon={<PenLine className="size-4" />}
            title={manualResult?.ok ? "Sales saved" : "Manual entry"}
            description={
              manualResult?.ok
                ? `${manualResult.daysWithSales} days with revenue saved. The reporting engine will use these totals for food cost calculations.`
                : "Enter daily revenue totals for restaurants without a POS export. Days with zero sales can be left blank."
            }
          />
          )}
        </div>
      </div>

      <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
        <CardHeader className="gap-3 px-6 py-6">
          <CardTitle className="text-lg">Upload History</CardTitle>
          <CardDescription className="max-w-3xl text-sm leading-6">
            Confirm which weeks already have a saved sales batch before
            generating reports. Use the eye icon for a quick read, or open the
            full detail from the row.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-6 pb-6 pt-0">
          {loading ? (
            <TableSkeleton columns={5} rows={3} />
          ) : batches.length === 0 ? (
            <div className="py-8">
              <AdminEmptyState
                icon={<UploadCloud />}
                title="No sales uploads yet"
                description="Drop a CSV or JSON export to bring weekly POS data into the operating model."
                reason="No sales week has been saved."
                impact="Food cost percentage, recoverable margin and WoW comparison stay unavailable until sales coverage exists."
                action={{ label: "Upload POS export", href: "#upload" }}
                className="border-0 bg-transparent py-2"
              />
            </div>
          ) : (
            <>
              <TableToolbar
                title="Saved batches"
                count={totalItems}
              />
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
                        column="format"
                        label="Format"
                        sort={sort}
                        onSort={toggleSort}
                        className="hidden md:table-cell"
                      >
                        Format
                      </SortableTableHead>
                      <SortableTableHead
                        column="lines"
                        label="Lines"
                        sort={sort}
                        onSort={toggleSort}
                        className="hidden md:table-cell"
                      >
                        Lines
                      </SortableTableHead>
                      <SortableTableHead
                        column="items"
                        label="Items"
                        sort={sort}
                        onSort={toggleSort}
                        className="hidden lg:table-cell"
                      >
                        Items
                      </SortableTableHead>
                      <SortableTableHead
                        column="days"
                        label="Days"
                        sort={sort}
                        onSort={toggleSort}
                        className="hidden xl:table-cell"
                      >
                        Days
                      </SortableTableHead>
                      <SortableTableHead
                        column="revenue"
                        label="Revenue"
                        sort={sort}
                        onSort={toggleSort}
                        align="right"
                      >
                        Revenue
                      </SortableTableHead>
                      <SortableTableHead
                        column="importedAt"
                        label="Imported At"
                        sort={sort}
                        onSort={toggleSort}
                        className="hidden lg:table-cell"
                      >
                        Imported At
                      </SortableTableHead>
                      <TableHead className="w-24" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {batchesPagination.pageItems.map((batch) => {
                      const avgDailyRevenue =
                        batch.activeDays > 0
                          ? batch.totalRevenue / batch.activeDays
                          : 0;
                      const linesPerDay =
                        batch.activeDays > 0
                          ? batch._count.lines / batch.activeDays
                          : 0;
                      const revenuePerItem =
                        batch.uniqueItems > 0
                          ? batch.totalRevenue / batch.uniqueItems
                          : 0;
                      const isPartialWeek = batch.activeDays < 7;

                      return (
                        <TableRow
                          key={batch.id}
                          className="cursor-pointer"
                          tabIndex={0}
                          onClick={() => router.push(`/admin/sales/${batch.id}`)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              router.push(`/admin/sales/${batch.id}`);
                            }
                          }}
                        >
                        <TableCell className="font-medium tabular-nums">
                          <div className="flex flex-col gap-1">
                            <span>
                              {formatSalesWeekRange(
                                batch.weekStart,
                                batch.weekEnd,
                              )}
                            </span>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground md:hidden">
                              <Badge
                                variant="outline"
                                className="font-mono text-[0.65rem] uppercase"
                              >
                                {batch.source}
                              </Badge>
                              <span>{batch._count.lines} lines</span>
                              <span>{batch.uniqueItems} items</span>
                              <span>{batch.activeDays} days</span>
                              <span>{formatAud(batch.totalRevenue)}</span>
                              <span>Avg/day {formatAud(avgDailyRevenue)}</span>
                              <span>Rev/item {formatAud(revenuePerItem)}</span>
                              <span>
                                Imported {formatSalesDate(batch.importedAt)}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <AdminTableCellStack
                            title={
                              <Badge
                                variant="outline"
                                className="w-fit font-mono uppercase"
                              >
                                {batch.source}
                              </Badge>
                            }
                            description={
                              isPartialWeek
                                ? `${batch.activeDays}/7 days captured`
                                : "Full 7-day week"
                            }
                          />
                        </TableCell>
                        <TableCell className="hidden tabular-nums md:table-cell">
                          <AdminTableCellStack
                            title={batch._count.lines}
                            description={`${linesPerDay.toFixed(1)} lines/day`}
                            titleClassName="tabular-nums"
                          />
                        </TableCell>
                        <TableCell className="hidden tabular-nums text-muted-foreground lg:table-cell">
                          <AdminTableCellStack
                            title={batch.uniqueItems}
                            description={
                              revenuePerItem > 0
                                ? `${formatAud(revenuePerItem)} / item`
                                : "No mapped revenue"
                            }
                            titleClassName="tabular-nums"
                          />
                        </TableCell>
                        <TableCell className="hidden xl:table-cell">
                          <AdminTableCellStack
                            title={`${batch.activeDays}/7`}
                            description={isPartialWeek ? "Partial week" : "Full week"}
                            titleClassName="tabular-nums text-muted-foreground text-right"
                            descriptionClassName="text-right"
                            className="items-end"
                          />
                        </TableCell>
                        <TableCell className="text-right">
                          <AdminTableCellStack
                            title={formatAud(batch.totalRevenue)}
                            description={`Avg/day ${formatAud(avgDailyRevenue)}`}
                            meta={
                              <span>
                                {isPartialWeek ? "Partial week" : "Full week"} ·{" "}
                                {formatAud(revenuePerItem)} per item
                              </span>
                            }
                            titleClassName="tabular-nums font-semibold text-right"
                            descriptionClassName="text-right"
                            metaClassName="justify-end text-right"
                            className="items-end"
                          />
                        </TableCell>
                        <TableCell className="hidden text-muted-foreground lg:table-cell">
                          {formatSalesDate(batch.importedAt)}
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="text-muted-foreground hover:text-foreground"
                              onClick={(event) => {
                                event.stopPropagation();
                                openPreview(batch.id);
                              }}
                              aria-label={`Preview batch ${formatSalesWeekRange(batch.weekStart, batch.weekEnd)}`}
                            >
                              <Eye />
                            </Button>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  className="text-muted-foreground hover:text-destructive"
                                  disabled={deleting === batch.id}
                                  onClick={(event) => event.stopPropagation()}
                                  aria-label={`Delete batch ${batch.id.slice(0, 8)}`}
                                >
                                  {deleting === batch.id ? (
                                    <Loader2 className="animate-spin" />
                                  ) : (
                                    <Trash2 />
                                  )}
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>
                                    Delete sales upload?
                                  </AlertDialogTitle>
                                  <AlertDialogDescription>
                                    This removes the batch for{" "}
                                    {formatSalesWeekRange(
                                      batch.weekStart,
                                      batch.weekEnd,
                                    )}{" "}
                                    and all imported sales lines inside it.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                    onClick={() => {
                                      void handleDelete(batch.id);
                                    }}
                                    disabled={deleting === batch.id}
                                  >
                                    {deleting === batch.id ? (
                                      <Loader2
                                        data-icon="inline-start"
                                        className="animate-spin"
                                      />
                                    ) : null}
                                    Delete batch
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                    })}
                  </TableBody>
                </Table>
                <TablePagination pagination={batchesPagination} />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <AdminHistoryPreviewDialog
        open={previewBatchId !== null}
        onOpenChange={handlePreviewChange}
        title={previewTitle}
        description={previewDescription}
        badge={
          previewMeta ? (
            <Badge variant="outline" className="font-mono uppercase">
              {(previewBatch?.source ?? previewMeta.source).toUpperCase()}
            </Badge>
          ) : null
        }
        summary={previewSummaryCard}
        loading={previewLoading}
        error={previewError}
        footer={
          previewBatchId ? (
            <>
              <Button
                variant="outline"
                onClick={() => handlePreviewChange(false)}
              >
                Close
              </Button>
              <Button
                onClick={() => {
                  const targetId = previewBatchId;
                  if (!targetId) return;
                  handlePreviewChange(false);
                  router.push(`/admin/sales/${targetId}`);
                }}
              >
                Open full batch
                <ArrowUpRight data-icon="inline-end" />
              </Button>
            </>
          ) : null
        }
      >
        {previewSummary?.topItems.length ? (
          <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none">
            <CardHeader>
              <CardTitle className="text-base">Top Revenue Items</CardTitle>
              <CardDescription>
                The strongest contributors inside this batch before you open the
                full detail.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="table-shell-muted overflow-x-auto">
                <Table className="min-w-[520px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead className="text-right">Qty</TableHead>
                      <TableHead className="text-right">Revenue</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {previewSummary.topItems.map((item) => (
                      <TableRow key={item.posCode}>
                        <TableCell className="font-medium">
                          <div className="flex flex-col gap-1">
                            <span>{item.name}</span>
                            <Badge
                              variant="secondary"
                              className="w-fit font-mono text-[0.65rem]"
                            >
                              {item.posCode}
                            </Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {item.quantity}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-semibold">
                          {formatAud(item.revenue)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        ) : (
          <AdminEmptyState
            icon={<Sparkles />}
            title="No sales lines in this batch"
            description="The upload exists, but there are no sales rows available for preview."
            reason="The saved batch did not return mapped sales rows."
            impact="Revenue coverage for this week is incomplete until the source file is corrected."
            className="border-0 bg-transparent py-8"
          />
        )}
      </AdminHistoryPreviewDialog>
    </div>
  );
}
