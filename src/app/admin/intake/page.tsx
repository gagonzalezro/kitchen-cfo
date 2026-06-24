// src/app/admin/intake/page.tsx
// /admin/intake — Universal Intake page (Quick Start)
// Server component shell; form/cards are client components.

import { Rocket } from "lucide-react";
import { DailySalesForm } from "./components/daily-sales-form";
import { InvoiceUploadCard } from "./components/invoice-upload-card";
import { CsvUploadCard } from "./components/csv-upload-card";

export const metadata = {
  title: "Quick Start — Kitchen CFO",
  description: "Enter daily sales, upload an invoice, or import a CSV to get your first cost insight.",
};

export default function IntakePage() {
  return (
    <div className="flex flex-col gap-8">
      {/* Header */}
      <div className="flex items-start gap-4">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[var(--soft-green)] text-[var(--success)]">
          <Rocket className="size-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">Quick Start</h1>
          <p className="mt-1 text-sm text-muted-foreground max-w-xl">
            Add your first week of data to unlock your first food cost reading. Start with daily sales totals — you don&apos;t need recipes or invoices to see your first signal.
          </p>
        </div>
      </div>

      {/* Step 1: Daily Sales (primary action) */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <span className="flex size-6 items-center justify-center rounded-full bg-[var(--brand-primary)] text-xs font-bold text-white">
            1
          </span>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Enter weekly sales totals</h2>
          <span className="rounded-full bg-[var(--soft-green)] px-2 py-0.5 text-xs font-medium text-[var(--success)]">
            Recommended first step
          </span>
        </div>
        <DailySalesForm />
      </section>

      {/* Step 2: Invoice / CSV (secondary) */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <span className="flex size-6 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">
            2
          </span>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Add purchase data</h2>
          <span className="text-xs text-muted-foreground">optional but enables cost variance breakdown</span>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <CsvUploadCard />
          <InvoiceUploadCard />
        </div>
      </section>

      {/* Footer note */}
      <p className="text-xs text-muted-foreground border-t border-border pt-4">
        After saving sales data, go to <strong>Reports</strong> to generate your weekly brief and see your first cost signal.
      </p>
    </div>
  );
}
