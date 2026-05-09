"use client";

import { useCallback, useState } from "react";
import { toast } from "sonner";

export type ExtractedInvoiceItem = {
  Name: string;
  Quantity: number;
  ReceiveQuantity: number;
  Price: number;
  Total: number;
  ItemMeasureTypeName: string;
  ConversionRatioByReceiveType: Record<string, number> | null;
  ReceiveTypeSelectedID: number | null;
};

export type ExtractedInvoice = {
  Doc: { VendorName: string; Number: string | null; Date: string };
  Items: ExtractedInvoiceItem[];
};

export type ScanState =
  | "idle"
  | "scanning"
  | "review"
  | "importing"
  | "done"
  | "error";

export type ScanProvider = "anthropic" | "ollama";

/**
 * Shared state machine + API calls for the invoice scan flow.
 * Used by both `/admin/purchases/scan` (desktop) and `/admin/purchases/scan/mobile`.
 */
export function useInvoiceScan() {
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<ScanState>("idle");
  const [extracted, setExtracted] = useState<ExtractedInvoice | null>(null);
  const [provider, setProvider] = useState<ScanProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [batchId, setBatchId] = useState<string | null>(null);

  const scan = useCallback(async () => {
    if (!file) return;
    setState("scanning");
    setError(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/purchases/scan", {
        method: "POST",
        body: formData,
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? `Scan failed (${res.status})`);
        setState("error");
        return;
      }

      setExtracted(data.extracted as ExtractedInvoice);
      setProvider((data.provider as ScanProvider | undefined) ?? null);
      setState("review");
    } catch {
      setError("Network error. Try again.");
      setState("error");
    }
  }, [file]);

  const confirmImport = useCallback(async () => {
    if (!extracted) return;
    setState("importing");

    try {
      const res = await fetch("/api/purchases/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(extracted),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? `Import failed (${res.status})`);
        setState("error");
        return;
      }

      setBatchId(data.batchId ?? null);
      setState("done");
      toast.success(`Invoice imported: ${data.batchId ?? "success"}`);
    } catch {
      setError("Import failed. Try again.");
      setState("error");
    }
  }, [extracted]);

  const reset = useCallback(() => {
    setFile(null);
    setExtracted(null);
    setProvider(null);
    setError(null);
    setBatchId(null);
    setState("idle");
  }, []);

  return {
    file,
    setFile,
    state,
    extracted,
    provider,
    error,
    batchId,
    scan,
    confirmImport,
    reset,
  };
}
