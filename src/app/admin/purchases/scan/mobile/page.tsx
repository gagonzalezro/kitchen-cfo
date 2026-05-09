"use client";

// /admin/purchases/scan/mobile — Mobile-first invoice scan flow.
// Uses native camera intent (`<input capture="environment">`) for "Take photo".
// Reuses `useInvoiceScan` for state machine and API calls (DRY with desktop page).

import { useEffect, useRef } from "react";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { useInvoiceScan } from "@/hooks/use-invoice-scan";

export default function MobileInvoiceScanPage() {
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

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  // Auto-trigger scan as soon as a file is selected (single-step UX on mobile).
  useEffect(() => {
    if (file && state === "idle") {
      void scan();
    }
  }, [file, state, scan]);

  function handleFile(input: HTMLInputElement | null) {
    const selected = input?.files?.[0];
    if (input) input.value = ""; // allow re-pick of the same file after errors
    if (!selected) return;
    if (state !== "idle") reset(); // clear prior error/result before scanning the new file
    setFile(selected);
  }

  return (
    <div className="flex flex-col gap-4 pb-8">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/admin/purchases">
            <ArrowLeft className="mr-1 size-4" />
            Back
          </Link>
        </Button>
        <h1 className="text-xl font-bold tracking-[-0.025em]">Scan Invoice</h1>
      </div>

      {/* Step 1: Capture or pick */}
      {(state === "idle" || state === "error") && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex flex-col gap-4 px-5 py-5">
            <div className="flex flex-col gap-1">
              <h2 className="text-base font-semibold">Capture an invoice</h2>
              <p className="text-sm text-muted-foreground">
                Take a photo of the invoice or pick an existing image / PDF.
                Your local AI will extract the line items.
              </p>
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              aria-label="Take a photo of the invoice"
              onChange={(e) => handleFile(e.currentTarget)}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
              className="hidden"
              aria-label="Choose an invoice from the gallery"
              onChange={(e) => handleFile(e.currentTarget)}
            />

            <Button
              size="lg"
              className="h-14 w-full text-base"
              onClick={() => cameraInputRef.current?.click()}
            >
              <Camera className="mr-2 size-5" />
              Take photo
            </Button>

            <Button
              size="lg"
              variant="outline"
              className="h-14 w-full text-base"
              onClick={() => galleryInputRef.current?.click()}
            >
              <ImagePlus className="mr-2 size-5" />
              Choose image or PDF
            </Button>

            {error && (
              <Alert variant="destructive">
                <AlertTriangle />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
      )}

      {/* Scanning */}
      {state === "scanning" && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex flex-col items-center justify-center gap-3 px-6 py-12">
            <Loader2 className="size-6 animate-spin text-primary" />
            <p className="text-center text-sm font-medium">
              Analyzing invoice...
            </p>
            <p className="text-center text-xs text-muted-foreground">
              This can take 20–60 seconds on local AI.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Review */}
      {state === "review" && extracted && (
        <div className="flex flex-col gap-4">
          <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
            <CardContent className="flex flex-col gap-3 px-5 py-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold">Review</h2>
                <div className="flex items-center gap-2">
                  {provider ? (
                    <Badge variant="secondary">
                      {provider === "ollama" ? "Local AI" : "Claude"}
                    </Badge>
                  ) : null}
                  <Badge variant="outline">{extracted.Items.length} items</Badge>
                </div>
              </div>

              <dl className="grid grid-cols-1 gap-2 rounded-lg border border-border/40 bg-background/50 px-3 py-3 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-xs text-muted-foreground">Supplier</dt>
                  <dd className="text-right font-medium">
                    {extracted.Doc.VendorName}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-xs text-muted-foreground">Invoice #</dt>
                  <dd className="text-right font-medium">
                    {extracted.Doc.Number ?? "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-xs text-muted-foreground">Date</dt>
                  <dd className="text-right font-medium">
                    {extracted.Doc.Date}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          <ul className="flex flex-col gap-2">
            {extracted.Items.map((item, i) => (
              <li
                key={i}
                className="rounded-xl border border-border/40 bg-background/40 px-4 py-3"
              >
                <p className="text-sm font-semibold">{item.Name}</p>
                <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                  <span className="tabular-nums">
                    {item.Quantity} {item.ItemMeasureTypeName} ·{" "}
                    ${item.Price.toFixed(2)}
                  </span>
                  <span className="tabular-nums font-medium text-foreground">
                    ${item.Total.toFixed(2)}
                  </span>
                </div>
              </li>
            ))}
          </ul>

          <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
            <CardContent className="flex items-center justify-between px-5 py-4">
              <span className="text-sm font-semibold">Total</span>
              <span className="text-base tabular-nums font-bold">
                $
                {extracted.Items.reduce((s, it) => s + it.Total, 0).toFixed(2)}
              </span>
            </CardContent>
          </Card>

          <div className="flex flex-col gap-2">
            <Button
              size="lg"
              className="h-12 w-full text-base"
              onClick={confirmImport}
            >
              <CheckCircle2 className="mr-2 size-5" />
              Confirm & import
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 w-full text-base"
              onClick={reset}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Importing */}
      {state === "importing" && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex items-center justify-center gap-3 px-6 py-12">
            <Loader2 className="size-5 animate-spin text-primary" />
            <p className="text-sm font-medium">Importing invoice...</p>
          </CardContent>
        </Card>
      )}

      {/* Done */}
      {state === "done" && (
        <Card className="rounded-xl border border-(--tone-success-border) bg-(--tone-success-bg)/20 shadow-none">
          <CardContent className="flex flex-col items-center gap-4 px-6 py-10">
            <CheckCircle2 className="size-10 text-(--tone-success-foreground)" />
            <div className="text-center">
              <p className="text-base font-semibold text-(--tone-success-foreground)">
                Invoice imported
              </p>
              <p className="text-sm text-muted-foreground">
                The purchase batch was created.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2">
              <Button
                size="lg"
                className="h-12 w-full text-base"
                onClick={reset}
              >
                Scan another
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="h-12 w-full text-base"
                asChild
              >
                <Link href="/admin/purchases">View purchases</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
