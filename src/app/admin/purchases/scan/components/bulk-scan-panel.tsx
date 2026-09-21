"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Files,
  Loader2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BulkFileDropzone } from "@/components/admin/bulk-file-dropzone";
import {
  MAX_BULK_SCAN_FILES,
  useBulkInvoiceScan,
} from "@/hooks/use-bulk-invoice-scan";

/**
 * Bulk invoice scan panel: drag up to 15 PDFs/images → one parallel scan →
 * single review panel with per-invoice totals → one Confirm All import.
 */
export function BulkScanPanel() {
  const {
    files,
    setFiles,
    removeInvoice,
    state,
    invoices,
    failures,
    error,
    progress,
    scanAll,
    confirmAll,
    reset,
    stats,
  } = useBulkInvoiceScan();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  function toggle(fileName: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(fileName)) next.delete(fileName);
      else next.add(fileName);
      return next;
    });
  }

  const grandTotal = invoices.reduce(
    (sum, inv) =>
      sum + inv.extracted.Items.reduce((s, it) => s + it.Total, 0),
    0,
  );

  return (
    <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
      <CardContent className="flex flex-col gap-5 px-6 py-6">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-2xl bg-background/55 text-primary">
            <Files className="size-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold">
              Bulk upload — up to {MAX_BULK_SCAN_FILES} invoices
            </h2>
            <p className="text-sm text-muted-foreground">
              Drop 15 PDFs or photos. They are parsed in parallel, then you
              review everything once before importing.
            </p>
          </div>
        </div>

        {(state === "idle" || state === "error") && (
          <>
            <BulkFileDropzone
              files={files}
              onFilesChange={setFiles}
              accept="application/pdf,image/jpeg,image/png,image/webp,image/gif"
              title="Drop invoice PDFs or images here"
              hint={`PDF, JPEG, PNG, WebP, GIF — max 10MB each, max ${MAX_BULK_SCAN_FILES} files`}
              ariaLabel="Upload invoice files in bulk"
            />
            {files.length >= MAX_BULK_SCAN_FILES && (
              <p className="text-xs text-muted-foreground">
                Batch limit reached ({MAX_BULK_SCAN_FILES}). Import this batch,
                then start another.
              </p>
            )}
            {error && (
              <Alert variant="destructive">
                <AlertTriangle />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <Button
              onClick={scanAll}
              disabled={files.length === 0}
              className="self-end"
            >
              Scan {files.length > 0 ? `${files.length} invoice${files.length > 1 ? "s" : ""}` : "invoices"}
            </Button>
          </>
        )}

        {state === "scanning" && (
          <div className="flex items-center justify-center gap-3 px-6 py-12">
            <Loader2 className="size-5 animate-spin text-primary" />
            <p className="text-sm font-medium">
              Scanning {progress.total} invoices in parallel…
            </p>
          </div>
        )}

        {(state === "review" || state === "importing" || state === "done") && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{stats.scanned} scanned</Badge>
              {stats.failed > 0 && (
                <Badge variant="destructive">{stats.failed} failed</Badge>
              )}
              {stats.imported > 0 && (
                <Badge variant="outline">{stats.imported} imported</Badge>
              )}
              <span className="ml-auto text-sm font-semibold tabular-nums">
                Batch total: ${grandTotal.toFixed(2)}
              </span>
            </div>

            {failures.length > 0 && (
              <Alert variant="destructive">
                <AlertTriangle />
                <AlertDescription>
                  {failures.length} file{failures.length > 1 ? "s" : ""} could
                  not be scanned:{" "}
                  {failures.map((f) => `${f.fileName} (${f.error})`).join("; ")}
                </AlertDescription>
              </Alert>
            )}

            <div className="flex flex-col gap-3">
              {invoices.map((inv) => {
                const total = inv.extracted.Items.reduce(
                  (s, it) => s + it.Total,
                  0,
                );
                const isOpen = expanded.has(inv.fileName);
                return (
                  <div
                    key={inv.fileName}
                    className="rounded-lg border border-border/40 bg-background/50"
                  >
                    <div className="flex items-center gap-3 px-4 py-3">
                      <button
                        type="button"
                        onClick={() => toggle(inv.fileName)}
                        className="min-w-0 flex-1 text-left"
                        aria-expanded={isOpen}
                      >
                        <p className="truncate text-sm font-semibold">
                          {inv.extracted.Doc.VendorName} —{" "}
                          {inv.extracted.Doc.Number ?? "no #"} —{" "}
                          {inv.extracted.Doc.Date}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {inv.fileName} · {inv.extracted.Items.length} items ·{" "}
                          ${total.toFixed(2)}
                        </p>
                      </button>
                      <Badge
                        variant={
                          inv.status === "imported"
                            ? "secondary"
                            : inv.status === "failed" ||
                                inv.status === "duplicate"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {inv.status === "pending"
                          ? "to review"
                          : inv.status === "imported"
                            ? "imported"
                            : inv.status === "duplicate"
                              ? "duplicate"
                              : inv.status === "skipped"
                                ? "skipped"
                                : "failed"}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggle(inv.fileName)}
                      >
                        {isOpen ? "Hide" : "Review"}
                      </Button>
                      {state === "review" && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="rounded-full"
                          onClick={() => removeInvoice(inv.fileName)}
                          aria-label={`Remove ${inv.fileName}`}
                        >
                          <X className="size-3.5" />
                        </Button>
                      )}
                    </div>
                    {isOpen && (
                      <div className="overflow-x-auto border-t border-border/30 px-4 py-3">
                        {inv.error && (
                          <p className="mb-2 text-xs text-destructive">
                            {inv.error}
                          </p>
                        )}
                        <Table className="w-full text-sm">
                          <TableHeader>
                            <TableRow className="border-b border-border/60 text-left text-xs text-muted-foreground">
                              <TableHead className="pb-2 pr-4">Item</TableHead>
                              <TableHead className="pb-2 pr-4 text-right">
                                Qty
                              </TableHead>
                              <TableHead className="pb-2 pr-4">Unit</TableHead>
                              <TableHead className="pb-2 pr-4 text-right">
                                Price
                              </TableHead>
                              <TableHead className="pb-2 text-right">
                                Total
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {inv.extracted.Items.map((item, i) => (
                              <TableRow
                                key={i}
                                className="border-b border-border/30"
                              >
                                <TableCell className="py-2 pr-4 font-medium">
                                  {item.Name}
                                </TableCell>
                                <TableCell className="py-2 pr-4 text-right tabular-nums">
                                  {item.Quantity}
                                </TableCell>
                                <TableCell className="py-2 pr-4">
                                  {item.ItemMeasureTypeName}
                                </TableCell>
                                <TableCell className="py-2 pr-4 text-right tabular-nums">
                                  ${item.Price.toFixed(2)}
                                </TableCell>
                                <TableCell className="py-2 text-right tabular-nums font-medium">
                                  ${item.Total.toFixed(2)}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                          <TableFooter>
                            <TableRow className="font-semibold">
                              <TableCell colSpan={4} className="pt-3 text-right">
                                Total:
                              </TableCell>
                              <TableCell className="pt-3 text-right tabular-nums">
                                ${total.toFixed(2)}
                              </TableCell>
                            </TableRow>
                          </TableFooter>
                        </Table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {state === "importing" && (
              <div className="flex items-center justify-center gap-3 py-6">
                <Loader2 className="size-5 animate-spin text-primary" />
                <p className="text-sm font-medium">
                  Importing {progress.done + 1}/{progress.total}…
                </p>
              </div>
            )}

            <div className="flex justify-end gap-3">
              {state === "review" && (
                <>
                  <Button variant="outline" onClick={reset}>
                    Cancel
                  </Button>
                  <Button onClick={confirmAll} disabled={invoices.length === 0}>
                    <CheckCircle2 className="mr-1 size-4" />
                    Confirm & Import {invoices.length} invoice
                    {invoices.length > 1 ? "s" : ""}
                  </Button>
                </>
              )}
              {state === "done" && (
                <>
                  <Button variant="outline" onClick={reset}>
                    Scan more
                  </Button>
                  <Button asChild>
                    <Link href="/admin/purchases">View purchases</Link>
                  </Button>
                </>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
