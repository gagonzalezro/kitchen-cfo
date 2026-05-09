"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  CheckCircle2,
  AlertCircle,
  Copy,
  Loader2,
  UploadCloud,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { AdminPageHeader } from "@/components/admin/page-header";
import { BulkFileDropzone } from "@/components/admin/bulk-file-dropzone";
import {
  useBulkUpload,
  type BulkFileEntry,
  type BulkFileStatus,
} from "@/hooks/use-bulk-upload";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";

/* ── Status rendering helpers ──────────────────────────────── */

const STATUS_CONFIG: Record<
  BulkFileStatus,
  { label: string; variant: "default" | "secondary" | "outline" | "destructive"; icon?: React.ReactNode }
> = {
  pending: { label: "Pending", variant: "outline" },
  uploading: {
    label: "Uploading",
    variant: "secondary",
    icon: <Loader2 className="size-3 animate-spin" />,
  },
  success: {
    label: "Done",
    variant: "default",
    icon: <CheckCircle2 className="size-3" />,
  },
  error: {
    label: "Failed",
    variant: "destructive",
    icon: <AlertCircle className="size-3" />,
  },
  duplicate: {
    label: "Duplicate",
    variant: "outline",
    icon: <Copy className="size-3" />,
  },
};

function StatusBadge({ status }: { status: BulkFileStatus }) {
  const cfg = STATUS_CONFIG[status];
  return (
    <Badge
      variant={cfg.variant}
      className="h-auto gap-1 rounded-full px-2.5 py-0.5 text-[0.68rem]"
    >
      {cfg.icon}
      {cfg.label}
    </Badge>
  );
}

function formatResultSummary(entry: BulkFileEntry, type: "sales" | "purchases"): string | null {
  if (entry.status !== "success" || !entry.result) return null;

  if (type === "sales") {
    const r = entry.result;
    const imported = r.linesImported as number | undefined;
    const format = (r.format as string | undefined)?.toUpperCase();
    const week = r.weekStart as string | undefined;
    return [
      imported != null ? `${imported} lines` : null,
      format,
      week ? `week ${week}` : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }

  const r = entry.result;
  const created = r.linesCreated as number | undefined;
  const supplier = r.supplier as string | undefined;
  const total = r.totalCost as number | undefined;
  return [
    supplier,
    created != null ? `${created} lines` : null,
    total != null ? `$${total.toFixed(2)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/* ── Section component (DRY for both Sales and Purchases) ── */

type BulkSectionProps = {
  type: "sales" | "purchases";
  title: string;
  description: string;
  accept: string;
  dropzoneTitle: string;
  dropzoneHint: string;
  endpoint: string;
  disabled: boolean;
};

function BulkSection({
  type,
  title,
  description,
  accept,
  dropzoneTitle,
  dropzoneHint,
  endpoint,
  disabled,
}: BulkSectionProps) {
  const bulk = useBulkUpload(endpoint);

  // Sync files from dropzone → hook
  function handleFilesChange(files: File[]) {
    bulk.setFiles(files);
  }

  // When done, show summary toast (ref avoids setState-in-effect lint error)
  const justFinished =
    !bulk.isProcessing &&
    bulk.stats.total > 0 &&
    bulk.stats.pending === 0 &&
    bulk.stats.uploading === 0;

  const toastedRef = useRef(false);

  useEffect(() => {
    if (justFinished && !toastedRef.current) {
      toastedRef.current = true;
      const msg =
        bulk.stats.error > 0 || bulk.stats.duplicate > 0
          ? `${title}: ${bulk.stats.success} uploaded, ${bulk.stats.error + bulk.stats.duplicate} issues`
          : `${title}: ${bulk.stats.success} files uploaded successfully`;
      toast(msg);
    }
    if (bulk.stats.total === 0) toastedRef.current = false;
  }, [justFinished, bulk.stats, title]);

  const files = useMemo(
    () => bulk.entries.map((e) => e.file),
    [bulk.entries],
  );

  const hasResults = bulk.entries.some((e) => e.status !== "pending");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <BulkFileDropzone
          files={files}
          onFilesChange={handleFilesChange}
          accept={accept}
          title={dropzoneTitle}
          hint={dropzoneHint}
          ariaLabel={`Select ${type} files for bulk upload`}
          disabled={bulk.isProcessing || disabled}
        />

        {bulk.entries.length > 0 && (
          <>
            <Separator />

            {/* File queue with status */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-foreground">
                  {bulk.stats.total} file{bulk.stats.total !== 1 ? "s" : ""} queued
                </p>
                {hasResults && !bulk.isProcessing && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={bulk.reset}
                  >
                    Clear
                  </Button>
                )}
              </div>

              <ul className="flex flex-col gap-1.5">
                {bulk.entries.map((entry, i) => {
                  const summary = formatResultSummary(entry, type);
                  return (
                    <li
                      key={`${entry.file.name}-${i}`}
                      className="flex items-center justify-between gap-3 rounded-lg border border-border/50 bg-secondary/20 px-3 py-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">
                          {entry.file.name}
                        </p>
                        {entry.error && (
                          <p className="text-xs text-destructive">{entry.error}</p>
                        )}
                        {summary && (
                          <p className="text-xs text-muted-foreground">{summary}</p>
                        )}
                      </div>
                      <StatusBadge status={entry.status} />
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* Action buttons */}
            {bulk.stats.pending > 0 && (
              <div className="flex items-center gap-3">
                <Button
                  onClick={bulk.processAll}
                  disabled={bulk.isProcessing || disabled}
                >
                  {bulk.isProcessing ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Uploading {bulk.stats.uploading > 0 ? `(${bulk.stats.success + 1}/${bulk.stats.total})` : "..."}
                    </>
                  ) : (
                    <>
                      <UploadCloud className="size-4" />
                      Upload {bulk.stats.pending} file{bulk.stats.pending !== 1 ? "s" : ""}
                    </>
                  )}
                </Button>
              </div>
            )}

            {/* Summary when done */}
            {justFinished && (
              <div className="rounded-lg border border-border/50 bg-secondary/30 px-4 py-3">
                <p className="text-sm font-medium text-foreground">
                  Bulk upload complete
                </p>
                <p className="text-sm text-muted-foreground">
                  {bulk.stats.success} succeeded
                  {bulk.stats.error > 0 ? `, ${bulk.stats.error} failed` : ""}
                  {bulk.stats.duplicate > 0 ? `, ${bulk.stats.duplicate} duplicates skipped` : ""}
                </p>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* ── Main page ─────────────────────────────────────────────── */

export default function BulkUploadPage() {
  const session = useSession();
  const ready = !session.isPending && !!session.data;

  return (
    <>
      <AdminPageHeader
        eyebrow="Data ingestion"
        title="Bulk Upload"
        description="Upload multiple sales or purchase files in one go. Files are processed sequentially against your existing data pipeline."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <BulkSection
          type="sales"
          title="Sales Files"
          description="POS transaction exports — JSON or CSV. Each file creates a separate sales batch."
          accept=".json,.csv,.xlsx"
          dropzoneTitle="Drop sales files here"
          dropzoneHint="JSON, CSV, or XLSX — select multiple"
          endpoint="/api/sales/upload"
          disabled={!ready}
        />

        <BulkSection
          type="purchases"
          title="Purchase Invoices"
          description="MarketMan invoice JSONs. Each file creates a separate purchase batch."
          accept=".json"
          dropzoneTitle="Drop invoice files here"
          dropzoneHint="JSON invoice exports — select multiple"
          endpoint="/api/purchases/upload"
          disabled={!ready}
        />
      </div>
    </>
  );
}
