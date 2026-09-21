"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";
import type {
  ExtractedInvoice,
  ScanProvider,
} from "@/hooks/use-invoice-scan";

export type BulkScanState =
  | "idle"
  | "scanning"
  | "review"
  | "importing"
  | "done"
  | "error";

export type BulkScannedInvoice = {
  fileName: string;
  extracted: ExtractedInvoice;
  provider: ScanProvider | null;
  pageCount: number;
  status: "pending" | "imported" | "failed" | "duplicate" | "skipped";
  batchId?: string | null;
  error?: string | null;
};

export type BulkScanFailure = {
  fileName: string;
  error: string;
};

export const MAX_BULK_SCAN_FILES = 15;

/**
 * Bulk invoice scan flow: drag up to 15 PDFs/images → ONE POST to
 * /api/purchases/scan-batch (server parses in parallel) → single review
 * panel → confirm-all imports sequentially via /api/purchases/upload.
 * Scan is parallel (slow LLM part); import stays sequential to avoid
 * ingredient price-update races on the same restaurant.
 */
export function useBulkInvoiceScan() {
  const [files, setFilesState] = useState<File[]>([]);
  const [state, setState] = useState<BulkScanState>("idle");
  const [invoices, setInvoices] = useState<BulkScannedInvoice[]>([]);
  const [failures, setFailures] = useState<BulkScanFailure[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });

  const setFiles = useCallback((next: File[]) => {
    setFilesState(next.slice(0, MAX_BULK_SCAN_FILES));
    setError(null);
  }, []);

  const removeFile = useCallback((index: number) => {
    setFilesState((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const removeInvoice = useCallback((fileName: string) => {
    setInvoices((prev) => prev.filter((inv) => inv.fileName !== fileName));
  }, []);

  const scanAll = useCallback(async () => {
    if (files.length === 0) return;
    setState("scanning");
    setError(null);
    setInvoices([]);
    setFailures([]);
    setProgress({ done: 0, total: files.length });

    try {
      const formData = new FormData();
      for (const file of files) formData.append("files", file);

      const res = await fetch("/api/purchases/scan-batch", {
        method: "POST",
        body: formData,
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? `Batch scan failed (${res.status})`);
        setState("error");
        return;
      }

      const results = (data.results ?? []) as Array<{
        fileName: string;
        status: string;
        extracted?: ExtractedInvoice;
        provider?: ScanProvider;
        pageCount?: number;
        error?: string;
      }>;

      const ok: BulkScannedInvoice[] = [];
      const failed: BulkScanFailure[] = [];
      for (const r of results) {
        if (r.status === "ok" && r.extracted) {
          ok.push({
            fileName: r.fileName,
            extracted: r.extracted,
            provider: r.provider ?? null,
            pageCount: r.pageCount ?? 1,
            status: "pending",
          });
        } else {
          failed.push({ fileName: r.fileName, error: r.error ?? "Scan failed" });
        }
      }

      setInvoices(ok);
      setFailures(failed);
      setProgress({ done: files.length, total: files.length });

      if (ok.length === 0) {
        setError("No invoices could be scanned. Try clearer images or PDFs.");
        setState("error");
        return;
      }
      setState("review");
    } catch {
      setError("Network error. Try again.");
      setState("error");
    }
  }, [files]);

  const confirmAll = useCallback(async () => {
    if (invoices.length === 0) return;
    setState("importing");
    setError(null);

    let imported = 0;
    let failedCount = 0;

    // Sequential import: avoids concurrent ingredient.currentPriceAP races.
    for (let i = 0; i < invoices.length; i++) {
      const inv = invoices[i];
      if (inv.status !== "pending") continue;
      setProgress({ done: i, total: invoices.length });
      try {
        const res = await fetch("/api/purchases/upload", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(inv.extracted),
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 409) {
          failedCount++;
          setInvoices((prev) =>
            prev.map((p) =>
              p.fileName === inv.fileName
                ? { ...p, status: "duplicate" as const, error: data.message ?? "Duplicate file" }
                : p,
            ),
          );
        } else if (res.ok || res.status === 201) {
          imported++;
          setInvoices((prev) =>
            prev.map((p) =>
              p.fileName === inv.fileName
                ? { ...p, status: "imported" as const, batchId: data.batchId ?? null }
                : p,
            ),
          );
        } else {
          failedCount++;
          setInvoices((prev) =>
            prev.map((p) =>
              p.fileName === inv.fileName
                ? { ...p, status: "failed" as const, error: data.error ?? "Import failed" }
                : p,
            ),
          );
        }
      } catch {
        failedCount++;
        setInvoices((prev) =>
          prev.map((p) =>
            p.fileName === inv.fileName
              ? { ...p, status: "failed" as const, error: "Network error" }
              : p,
          ),
        );
      }
    }

    setProgress({ done: invoices.length, total: invoices.length });
    setState("done");
    if (imported > 0) toast.success(`Imported ${imported} invoice${imported > 1 ? "s" : ""}`);
    if (failedCount > 0) toast.error(`${failedCount} failed or duplicate — review below`);
  }, [invoices]);

  const reset = useCallback(() => {
    setFilesState([]);
    setInvoices([]);
    setFailures([]);
    setError(null);
    setProgress({ done: 0, total: 0 });
    setState("idle");
  }, []);

  return {
    files,
    setFiles,
    removeFile,
    removeInvoice,
    state,
    invoices,
    failures,
    error,
    progress,
    scanAll,
    confirmAll,
    reset,
    stats: {
      total: files.length,
      scanned: invoices.length,
      failed: failures.length,
      imported: invoices.filter((i) => i.status === "imported").length,
    },
  };
}
