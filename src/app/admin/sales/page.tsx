"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  UploadCloud,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { MetricCard } from "@/components/admin/metric-card";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia } from "@/components/ui/empty";
import { TableSkeleton } from "@/components/admin/table-skeleton";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { TablePagination, useTablePagination } from "@/components/admin/table-pagination";
import { SortableTableHead, useTableSort } from "@/components/admin/sortable-table-head";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { sortItems } from "@/lib/table-sort";

interface SalesBatch {
  id: string;
  weekStart: string;
  weekEnd: string;
  source: string;
  importedAt: string;
  _count: { lines: number };
}

interface UploadResult {
  ok: boolean;
  linesImported?: number;
  linesRejected?: number;
  format?: string;
  batchId?: string;
  unmappedItems?: Array<{ posCode: string; itemName?: string; occurrences?: number }>;
  error?: string;
  detail?: string;
}

type SalesBatchSortKey = "week" | "format" | "lines" | "importedAt";

export default function SalesPage() {
  const session = useSession();
  const router = useRouter();
  const [batches, setBatches] = useState<SalesBatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [result, setResult] = useState<UploadResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { sort, toggleSort } = useTableSort<SalesBatchSortKey>({
    key: "week",
    direction: "desc",
  });

  async function load() {
    setLoading(true);
    const res = await fetch("/api/sales");
    if (res.ok) {
      setBatches(await res.json());
    }
    setLoading(false);
  }

  useEffect(() => {
    if (!session.isPending && session.data) {
      void load();
    }
  }, [session.isPending, session.data]);

  function handleFileSelect(selected: File | null | undefined) {
    if (selected) {
      setFile(selected);
      setResult(null);
    }
  }

  function handleDrop(event: React.DragEvent) {
    event.preventDefault();
    setIsDragging(false);
    handleFileSelect(event.dataTransfer.files[0]);
  }

  async function handleUpload() {
    if (!file) {
      setResult({ ok: false, error: "Select a file before uploading." });
      return;
    }

    setUploading(true);
    setResult(null);
    const formData = new FormData();
    formData.append("file", file);

    const res = await fetch("/api/sales/upload", {
      method: "POST",
      body: formData,
    });

    const data = await res.json().catch(() => ({ error: `Server error (${res.status})` }));

    if (res.ok || res.status === 201) {
      setResult({ ok: true, ...data });
      void load();
    } else if (res.status === 409) {
      toast.error(data.message || "This file was already uploaded");
      setResult(null);
    } else {
      setResult({ ok: false, ...data });
    }

    setUploading(false);
  }

  async function handleDelete(batchId: string) {
    setDeleting(batchId);
    const res = await fetch(`/api/sales/${batchId}`, { method: "DELETE" });
    if (res.ok) {
      setBatches((prev) => prev.filter((b) => b.id !== batchId));
      toast.success("Batch deleted");
    } else {
      const data = await res.json().catch(() => ({ error: "Delete failed" }));
      toast.error(data.error ?? "Delete failed");
    }
    setDeleting(null);
  }

  const { totalLines, latestBatch } = useMemo(() => ({
    totalLines: batches.reduce((sum, b) => sum + b._count.lines, 0),
    latestBatch: batches[0],
  }), [batches]);
  const sortedBatches = useMemo(
    () =>
      sortItems(batches, sort, {
        week: (batch) => new Date(batch.weekStart),
        format: (batch) => batch.source,
        lines: (batch) => batch._count.lines,
        importedAt: (batch) => new Date(batch.importedAt),
      }),
    [batches, sort]
  );
  const batchesPagination = useTablePagination(sortedBatches);
  const unmappedCount = result?.unmappedItems?.length ?? 0;
  const coveragePct =
    result?.ok && (result.linesImported ?? 0) + (result.linesRejected ?? 0) > 0
      ? Math.round(
          ((result.linesImported ?? 0) /
            ((result.linesImported ?? 0) + (result.linesRejected ?? 0))) *
            100
        )
      : null;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Sales Upload</h1>
            <p className="text-sm text-muted-foreground">Bring weekly POS data into the operating model. This is the revenue layer the engine uses to measure recipe coverage, food cost and report confidence.</p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Upload Batches" value={batches.length} description="saved imports" />
          <MetricCard label="Imported Lines" value={totalLines} description="across all batches" />
          <MetricCard label="Latest Upload" value={latestBatch ? `${latestBatch._count.lines}` : "0"} description={latestBatch ? new Date(latestBatch.importedAt).toLocaleDateString() : "no uploads yet"} />
          <MetricCard label="Current Coverage" value={coveragePct !== null ? `${coveragePct}%` : "—"} description={result?.ok ? "from latest upload result" : "awaiting fresh import"} />
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(22rem,0.8fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Upload POS Export</CardTitle>
            <CardDescription>Drop a daily or weekly POS export and the system detects the date range automatically.</CardDescription>
          </CardHeader>
          <CardContent>
          <div className="flex flex-col gap-5">
            {/* Dropzone */}
            <div
              role="button"
              tabIndex={0}
              aria-label="Upload POS export file"
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-8 transition-colors",
                isDragging
                  ? "border-primary/60 bg-primary/5"
                  : file
                    ? "border-border bg-secondary/50"
                    : "border-border/70 bg-secondary/30 hover:border-border hover:bg-secondary/50"
              )}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") fileInputRef.current?.click();
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
            >
              <div
                className={cn(
                  "flex size-12 items-center justify-center rounded-xl",
                  isDragging ? "bg-primary/10 text-primary" : "bg-secondary text-muted-foreground"
                )}
              >
                <UploadCloud className="size-6" />
              </div>
              {file ? (
                <div className="text-center">
                  <p className="text-sm font-semibold text-foreground">{file.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {(file.size / 1024).toFixed(1)} KB · Click or drop to replace
                  </p>
                </div>
              ) : (
                <div className="text-center">
                  <p className="text-sm font-semibold text-foreground">
                    Drop your POS export here
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Click to browse · supports .csv and .json
                  </p>
                </div>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.json"
                className="hidden"
                onChange={(event) => handleFileSelect(event.target.files?.[0])}
              />
            </div>

            <p className="text-xs text-muted-foreground">
              Discounts and negative-value promo lines are filtered automatically during import.
            </p>

            <Button onClick={handleUpload} disabled={uploading} className="w-full sm:w-auto">
              {uploading ? (
                <>
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                  Uploading Sales
                </>
              ) : (
                <>
                  <Upload data-icon="inline-start" />
                  Upload File
                </>
              )}
            </Button>
          </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Ingestion Result</CardTitle>
            <CardDescription>What the upload outcome means for your next report run.</CardDescription>
          </CardHeader>
          <CardContent>
          <div className="flex flex-col gap-4">
            {result ? (
              result.ok ? (
                <>
                  <Alert>
                    <CheckCircle2 className="h-4 w-4 text-green-500" />
                    <AlertTitle>Upload completed</AlertTitle>
                    <AlertDescription>Format {result.format?.toUpperCase() ?? "unknown"} · Batch {result.batchId?.slice(0, 8) ?? "pending"}…</AlertDescription>
                  </Alert>
                  <div className="grid gap-3 grid-cols-3">
                    <div className="rounded-xl border border-border/70 bg-secondary/50 px-4 py-4">
                      <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Imported</p>
                      <p className="mt-1 text-xl font-semibold tracking-[-0.03em] text-foreground">{result.linesImported ?? 0}</p>
                      <p className="text-xs text-muted-foreground">kept in batch</p>
                    </div>
                    <div className="rounded-xl border border-border/70 bg-secondary/50 px-4 py-4">
                      <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Unmapped</p>
                      <p className="mt-1 text-xl font-semibold tracking-[-0.03em] text-foreground">{result.linesRejected ?? 0}</p>
                      <p className="text-xs text-muted-foreground">need POS map</p>
                    </div>
                    <div className="rounded-xl border border-border/70 bg-secondary/50 px-4 py-4">
                      <p className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Coverage</p>
                      <p className="mt-1 text-xl font-semibold tracking-[-0.03em] text-foreground">{coveragePct ?? 0}%</p>
                      <p className="text-xs text-muted-foreground">usable revenue</p>
                    </div>
                  </div>
                  {unmappedCount > 0 && (
                    <div className="flex flex-col gap-3 rounded-xl border border-(--tone-warning-border) bg-(--tone-warning-bg) px-4 py-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-semibold text-(--tone-warning-foreground)">
                          {unmappedCount} unmapped POS {unmappedCount === 1 ? "code" : "codes"}
                        </p>
                        <Badge variant="outline" className="font-mono text-xs">
                          needs mapping
                        </Badge>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {result.unmappedItems?.map((item) => (
                          <Badge key={item.posCode} variant="outline" className="font-mono text-xs">
                            {item.posCode}
                            {item.occurrences ? ` ×${item.occurrences}` : ""}
                          </Badge>
                        ))}
                      </div>
                      <p className="text-xs text-(--tone-warning-foreground)/80">
                        These codes are excluded from recipe coverage and food cost calculations until mapped.
                      </p>
                    </div>
                  )}
                  {unmappedCount === 0 && result.ok && (
                    <div className="flex items-center gap-2.5 rounded-xl border border-green-500/20 bg-green-500/10 px-4 py-3">
                      <CheckCircle2 className="size-4 shrink-0 text-green-600 dark:text-green-400" />
                      <p className="text-sm font-medium text-green-600 dark:text-green-400">
                        All codes mapped — full revenue captured.
                      </p>
                    </div>
                  )}
                </>
              ) : (
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertTitle>Upload failed</AlertTitle>
                  <AlertDescription>
                    {result.error ?? "The server rejected the file."}
                    {result.detail ? (
                      <p className="mt-2 break-all font-mono text-xs text-current/75">
                        {result.detail.slice(0, 220)}
                      </p>
                    ) : null}
                  </AlertDescription>
                </Alert>
              )
            ) : (
              <Alert>
                <Sparkles className="h-4 w-4" />
                <AlertTitle>Ready for weekly intake</AlertTitle>
                <AlertDescription>A strong sales upload raises recipe coverage, sharpens DCI and makes the narrative layer more trustworthy.</AlertDescription>
              </Alert>
            )}
          </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Upload History</CardTitle>
          <CardDescription>Confirm which weeks already have a saved sales batch before generating reports.</CardDescription>
        </CardHeader>
        <CardContent>
        {loading ? (
          <TableSkeleton columns={5} rows={3} />
        ) : batches.length === 0 ? (
          <div className="py-8">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><UploadCloud /></EmptyMedia>
                <EmptyTitle>No sales uploads yet</EmptyTitle>
                <EmptyDescription>Drop a CSV or JSON export to bring weekly POS data into the operating model.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </div>
        ) : (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead column="week" label="Week" sort={sort} onSort={toggleSort}>
                    Week
                  </SortableTableHead>
                  <SortableTableHead column="format" label="Format" sort={sort} onSort={toggleSort}>
                    Format
                  </SortableTableHead>
                  <SortableTableHead column="lines" label="Lines" sort={sort} onSort={toggleSort}>
                    Lines
                  </SortableTableHead>
                  <SortableTableHead column="importedAt" label="Imported At" sort={sort} onSort={toggleSort}>
                    Imported At
                  </SortableTableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {batchesPagination.pageItems.map((batch) => (
                  <TableRow
                    key={batch.id}
                    className="cursor-pointer"
                    tabIndex={0}
                    role="link"
                    onClick={() => router.push(`/admin/sales/${batch.id}`)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(`/admin/sales/${batch.id}`); } }}
                  >
                    <TableCell className="font-medium tabular-nums">
                      {batch.weekStart === batch.weekEnd
                        ? new Date(batch.weekStart).toLocaleDateString()
                        : `${new Date(batch.weekStart).toLocaleDateString()} – ${new Date(batch.weekEnd).toLocaleDateString()}`}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="font-mono uppercase">
                        {batch.source}
                      </Badge>
                    </TableCell>
                    <TableCell className="tabular-nums">{batch._count.lines}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(batch.importedAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      {deleteConfirm === batch.id ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <span className="text-xs text-muted-foreground whitespace-nowrap">Delete?</span>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => { void handleDelete(batch.id); setDeleteConfirm(null); }}
                            disabled={deleting === batch.id}
                          >
                            {deleting === batch.id ? <Loader2 className="size-3 animate-spin" /> : "Confirm"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setDeleteConfirm(null)}
                            disabled={deleting === batch.id}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="float-right text-muted-foreground hover:text-destructive"
                          disabled={deleting === batch.id}
                          onClick={() => setDeleteConfirm(batch.id)}
                          aria-label={`Delete batch ${batch.id.slice(0, 8)}`}
                        >
                          {deleting === batch.id ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Trash2 className="size-4" />
                          )}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <TablePagination pagination={batchesPagination} />
          </div>
        )}
        </CardContent>
      </Card>
    </div>
  );
}
