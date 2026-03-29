"use client";

// /admin/purchases/scan — Invoice photo → JSON scan page
// Upload photo → Claude Vision extracts → user reviews → confirms import

import { useState } from "react";
import { Camera, CheckCircle2, Loader2, AlertTriangle, ArrowLeft } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FileDropzone } from "@/components/admin/file-dropzone";

type ExtractedInvoice = {
  Doc: { VendorName: string; Number: string | null; Date: string };
  Items: {
    Name: string;
    Quantity: number;
    ReceiveQuantity: number;
    Price: number;
    Total: number;
    ItemMeasureTypeName: string;
    ConversionRatioByReceiveType: Record<string, number> | null;
    ReceiveTypeSelectedID: number | null;
  }[];
};

type ScanState = "idle" | "scanning" | "review" | "importing" | "done" | "error";

export default function InvoiceScanPage() {
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<ScanState>("idle");
  const [extracted, setExtracted] = useState<ExtractedInvoice | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleScan() {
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

      const data = await res.json();

      if (!res.ok) {
        setError(data.error ?? "Scan failed");
        setState("error");
        return;
      }

      setExtracted(data.extracted as ExtractedInvoice);
      setState("review");
    } catch (err) {
      setError("Network error. Try again.");
      setState("error");
    }
  }

  async function handleConfirmImport() {
    if (!extracted) return;
    setState("importing");

    try {
      const res = await fetch("/api/purchases/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(extracted),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error ?? "Import failed");
        setState("error");
        return;
      }

      setState("done");
      toast.success(`Invoice imported: ${data.batchId ?? "success"}`);
    } catch {
      setError("Import failed. Try again.");
      setState("error");
    }
  }

  function handleReset() {
    setFile(null);
    setExtracted(null);
    setError(null);
    setState("idle");
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/admin/purchases">
            <ArrowLeft className="mr-1 size-4" />
            Purchases
          </Link>
        </Button>
        <h1 className="text-2xl font-bold tracking-[-0.025em]">Scan Invoice</h1>
      </div>

      {/* Step 1: Upload */}
      {(state === "idle" || state === "error") && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex flex-col gap-5 px-6 py-6">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-2xl bg-background/55 text-primary">
                <Camera className="size-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold">Upload invoice photo</h2>
                <p className="text-sm text-muted-foreground">
                  Take a photo of a supplier invoice. Claude Vision will extract items, prices, and totals.
                </p>
              </div>
            </div>

            <FileDropzone
              file={file}
              onSelect={(f) => setFile(f ?? null)}
              accept="image/jpeg,image/png,image/webp,image/gif"
              title="Drop invoice photo here"
              hint="JPEG, PNG, WebP, or GIF — max 10MB"
              ariaLabel="Upload invoice photo"
            />

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-(--tone-danger-border) bg-(--tone-danger-bg)/30 px-3 py-2">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-(--tone-danger-foreground)" />
                <p className="text-sm text-(--tone-danger-foreground)">{error}</p>
              </div>
            )}

            <Button onClick={handleScan} disabled={!file} className="self-end">
              {state === "error" ? "Retry Scan" : "Scan Invoice"}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Scanning state */}
      {state === "scanning" && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex items-center justify-center gap-3 px-6 py-12">
            <Loader2 className="size-5 animate-spin text-primary" />
            <p className="text-sm font-medium">Extracting invoice data with Claude Vision...</p>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Review */}
      {state === "review" && extracted && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex flex-col gap-5 px-6 py-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold">Review extracted data</h2>
                <p className="text-sm text-muted-foreground">
                  Verify the data below before importing.
                </p>
              </div>
              <Badge variant="outline">{extracted.Items.length} items</Badge>
            </div>

            {/* Invoice header */}
            <div className="grid grid-cols-3 gap-4 rounded-lg border border-border/40 bg-background/50 px-4 py-3">
              <div>
                <p className="text-xs text-muted-foreground">Supplier</p>
                <p className="text-sm font-medium">{extracted.Doc.VendorName}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Invoice #</p>
                <p className="text-sm font-medium">{extracted.Doc.Number ?? "—"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Date</p>
                <p className="text-sm font-medium">{extracted.Doc.Date}</p>
              </div>
            </div>

            {/* Line items */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border/60 text-left text-xs text-muted-foreground">
                    <th className="pb-2 pr-4">Item</th>
                    <th className="pb-2 pr-4 text-right">Qty</th>
                    <th className="pb-2 pr-4">Unit</th>
                    <th className="pb-2 pr-4 text-right">Price</th>
                    <th className="pb-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {extracted.Items.map((item, i) => (
                    <tr key={i} className="border-b border-border/30">
                      <td className="py-2 pr-4 font-medium">{item.Name}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">{item.Quantity}</td>
                      <td className="py-2 pr-4">{item.ItemMeasureTypeName}</td>
                      <td className="py-2 pr-4 text-right tabular-nums">${item.Price.toFixed(2)}</td>
                      <td className="py-2 text-right tabular-nums font-medium">${item.Total.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="font-semibold">
                    <td colSpan={4} className="pt-3 text-right">Total:</td>
                    <td className="pt-3 text-right tabular-nums">
                      ${extracted.Items.reduce((s, it) => s + it.Total, 0).toFixed(2)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={handleReset}>
                Cancel
              </Button>
              <Button onClick={handleConfirmImport}>
                <CheckCircle2 className="mr-1 size-4" />
                Confirm & Import
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Importing state */}
      {state === "importing" && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex items-center justify-center gap-3 px-6 py-12">
            <Loader2 className="size-5 animate-spin text-primary" />
            <p className="text-sm font-medium">Importing invoice...</p>
          </CardContent>
        </Card>
      )}

      {/* Done state */}
      {state === "done" && (
        <Card className="rounded-xl border border-(--tone-success-border) bg-(--tone-success-bg)/20 shadow-none">
          <CardContent className="flex flex-col items-center gap-4 px-6 py-10">
            <CheckCircle2 className="size-10 text-(--tone-success-foreground)" />
            <div className="text-center">
              <p className="text-base font-semibold text-(--tone-success-foreground)">Invoice imported</p>
              <p className="text-sm text-muted-foreground">
                The purchase batch has been created. Items will be matched to ingredients.
              </p>
            </div>
            <div className="flex gap-3">
              <Button variant="outline" onClick={handleReset}>Scan another</Button>
              <Button asChild>
                <Link href="/admin/purchases">View purchases</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
