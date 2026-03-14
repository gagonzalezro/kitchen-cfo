// src/app/reports/[id]/page.tsx
// ProfitLens — Report detail page (server component)
// Layout: Context → Performance → Analysis → Narratives

import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChefHat } from "lucide-react";
import { AppTopNav } from "@/components/brand/app-top-nav";
import { prisma } from "@/lib/db";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { Button } from "@/components/ui/button";
import { ReportSummary } from "@/components/reports/report-summary";
import { ReportKpiGrid } from "@/components/reports/report-kpi-grid";
import { ReportInsightLists } from "@/components/reports/report-insight-lists";
import { ReportNarratives } from "@/components/reports/report-narratives";

type PageProps = {
  params: Promise<{ id: string }>;
};

const navItems = [
  { href: "/admin/ingredients", label: "Ingredients", matchPrefixes: ["/admin/ingredients"] },
  { href: "/admin/recipes", label: "Recipes" },
  { href: "/admin/sales", label: "Sales" },
  { href: "/admin/purchases", label: "Purchases", matchPrefixes: ["/admin/purchases"] },
  { href: "/admin/reports", label: "Reports", matchPrefixes: ["/admin/reports", "/reports"] },
  { href: "/admin/import", label: "Import" },
  { href: "/admin/suppliers", label: "Suppliers" },
];

function SectionHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="text-lg font-semibold tracking-[-0.02em] text-foreground">{title}</h2>
      <p className="max-w-3xl text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

export default async function ReportDetailPage({ params }: PageProps) {
  const { id } = await params;

  const report = await prisma.weeklyReport.findUnique({
    where: { id },
  });

  if (!report) notFound();

  const metrics = report.metricsJson as unknown as WeeklyMetricsJSON;

  return (
    <div className="min-h-screen bg-background">
      <AppTopNav navItems={navItems} />

      <main className="container mx-auto px-4 py-6 md:px-8 md:py-8 max-w-7xl">
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between gap-3">
            <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground -ml-2" asChild>
              <Link href="/admin/reports">
                <ArrowLeft data-icon="inline-start" className="size-4" />
                Back to All Reports
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/chef/${id}`}>
                <ChefHat data-icon="inline-start" className="size-4" />
                Chef Panel
              </Link>
            </Button>
          </div>

          <ReportSummary
            restaurant={metrics.restaurant}
            weekStart={metrics.weekStart}
            weekEnd={metrics.weekEnd}
            dci={metrics.dci}
            dciScore={metrics.dciScore}
            status={report.status}
            foodCostTargetPct={metrics.foodCostTargetPct}
            recipeCoveragePct={metrics.recipeCoveragePct}
            salesDaysCount={metrics.salesDaysCount}
            dciReasons={metrics.dciReasons}
          />

          <section className="flex flex-col gap-4">
            <SectionHeader
              eyebrow="Performance"
              title="Financial outcome at a glance."
              description="Trading result, cost behaviour, and recoverable margin."
            />
            <ReportKpiGrid metrics={metrics} />
          </section>

          <section className="flex flex-col gap-4">
            <SectionHeader
              eyebrow="Analysis"
              title="What drove the result."
              description="Margin leaks, waste signals, and recommended actions."
            />
            <ReportInsightLists metrics={metrics} />
          </section>

          <section className="flex flex-col gap-4">
            <SectionHeader
              eyebrow="Briefings"
              title="Two narratives, same evidence."
              description="Commercial framing for ownership. Execution focus for the kitchen."
            />
            <ReportNarratives
              ownerNarrative={report.narrativeOwner}
              chefNarrative={report.narrativeChef}
            />
          </section>
        </div>
      </main>
    </div>
  );
}
