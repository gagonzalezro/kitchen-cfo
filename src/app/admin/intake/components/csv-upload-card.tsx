"use client";

// src/app/admin/intake/components/csv-upload-card.tsx
// Links to the existing CSV/XLSX/JSON import flow.

import Link from "next/link";
import { ArrowRight, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export function CsvUploadCard() {
  return (
    <Card className="border-border bg-card shadow-[var(--shadow-soft)]">
      <CardHeader className="px-6 py-5">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-[var(--soft-teal)] text-[#0a968b]">
            <FileSpreadsheet className="size-5" />
          </div>
          <div>
            <CardTitle className="text-base font-bold text-[var(--text-primary)]">
              Import Purchase CSV
            </CardTitle>
            <CardDescription className="mt-0.5 text-sm">
              Upload a MarketMan or custom supplier CSV / XLSX file
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 px-6 pb-6">
        <p className="text-sm text-muted-foreground">
          Import purchase invoices exported from your supplier or POS system. Supported formats: JSON (MarketMan), CSV, XLSX.
        </p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild variant="outline" className="flex-1">
            <Link href="/admin/purchases">
              <FileSpreadsheet className="size-4" />
              Upload invoice CSV
              <ArrowRight className="size-4" />
            </Link>
          </Button>
          <Button asChild variant="ghost" className="flex-1">
            <Link href="/admin/import">
              Import from MarketMan
              <ArrowRight className="size-4" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
