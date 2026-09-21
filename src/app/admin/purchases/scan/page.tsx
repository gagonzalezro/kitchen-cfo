"use client";

// /admin/purchases/scan — Invoice image or PDF → JSON scan page
// Single mode: upload 1 file → AI extracts → review → import.
// Bulk mode: drag up to 15 files → parallel scan → single review panel.
// State + API calls live in `useInvoiceScan` / `useBulkInvoiceScan`.

import { useState } from "react";

import {
  Camera,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  ArrowLeft,
  Smartphone,
} from "lucide-react";
import Link from "next/link";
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
import { FileDropzone } from "@/components/admin/file-dropzone";
import { BulkScanPanel } from "@/app/admin/purchases/scan/components/bulk-scan-panel";
import { useInvoiceScan } from "@/hooks/use-invoice-scan";

export default function InvoiceScanPage() {
  const [mode, setMode] = useState<"single" | "bulk">("bulk");
  const {
    file,
    setFile,
    state,
    extracted,
    provider,
    error,
    scan,
    confirmImport,
    reset,
  } = useInvoiceScan();

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/admin/purchases">
            <ArrowLeft className="mr-1 size-4" />
            Purchases
          </Link>
        </Button>
        <h1 className="text-2xl font-bold tracking-[-0.025em]">Scan Invoice</h1>
        <div className="ml-auto flex gap-1 rounded-lg border border-border/60 bg-secondary/40 p-1">
          <Button
            variant={mode === "single" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setMode("single")}
          >
            Single
          </Button>
          <Button
            variant={mode === "bulk" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setMode("bulk")}
          >
            Bulk ×15
          </Button>
        </div>
      </div>

      {mode === "bulk" ? (
        <BulkScanPanel />
      ) : (
      <>
      {/* Step 1: Upload */}
      {(state === "idle" || state === "error") && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex flex-col gap-5 px-6 py-6">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-2xl bg-background/55 text-primary">
                <Camera className="size-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold">Upload invoice file</h2>
                <p className="text-sm text-muted-foreground">
                  Upload a supplier invoice as PDF or image. The configured AI scan provider will extract items, prices and totals for review before import.
                </p>
              </div>
            </div>

            <FileDropzone
              file={file}
              onSelect={(f) => setFile(f ?? null)}
              accept="application/pdf,image/jpeg,image/png,image/webp,image/gif"
              title="Drop invoice PDF or image here"
              hint="PDF, JPEG, PNG, WebP, or GIF — max 10MB"
              ariaLabel="Upload invoice file"
            />

            <Link
              href="/admin/purchases/scan/mobile"
              className="flex items-center gap-2 self-start text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              <Smartphone className="size-3.5" />
              On mobile? Use the camera-friendly version
            </Link>

            {error && (
              <Alert variant="destructive">
                <AlertTriangle />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <Button onClick={scan} disabled={!file} className="self-end">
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
            <p className="text-sm font-medium">Extracting invoice data from the uploaded file...</p>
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
              <div className="flex items-center gap-2">
                {provider ? (
                  <Badge variant="secondary">
                    {provider === "ollama" ? "Local AI" : "Claude"}
                  </Badge>
                ) : null}
                <Badge variant="outline">{extracted.Items.length} items</Badge>
              </div>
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
              <Table className="w-full text-sm">
                <TableHeader>
                  <TableRow className="border-b border-border/60 text-left text-xs text-muted-foreground">
                    <TableHead className="pb-2 pr-4">Item</TableHead>
                    <TableHead className="pb-2 pr-4 text-right">Qty</TableHead>
                    <TableHead className="pb-2 pr-4">Unit</TableHead>
                    <TableHead className="pb-2 pr-4 text-right">Price</TableHead>
                    <TableHead className="pb-2 text-right">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {extracted.Items.map((item, i) => (
                    <TableRow key={i} className="border-b border-border/30">
                      <TableCell className="py-2 pr-4 font-medium">{item.Name}</TableCell>
                      <TableCell className="py-2 pr-4 text-right tabular-nums">{item.Quantity}</TableCell>
                      <TableCell className="py-2 pr-4">{item.ItemMeasureTypeName}</TableCell>
                      <TableCell className="py-2 pr-4 text-right tabular-nums">${item.Price.toFixed(2)}</TableCell>
                      <TableCell className="py-2 text-right tabular-nums font-medium">${item.Total.toFixed(2)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow className="font-semibold">
                    <TableCell colSpan={4} className="pt-3 text-right">Total:</TableCell>
                    <TableCell className="pt-3 text-right tabular-nums">
                      ${extracted.Items.reduce((s, it) => s + it.Total, 0).toFixed(2)}
                    </TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>

            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={reset}>
                Cancel
              </Button>
              <Button onClick={confirmImport}>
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
              <Button variant="outline" onClick={reset}>Scan another</Button>
              <Button asChild>
                <Link href="/admin/purchases">View purchases</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      </>
      )}
    </div>
  );
}
