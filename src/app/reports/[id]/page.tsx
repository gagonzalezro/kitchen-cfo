// src/app/reports/[id]/page.tsx
// ProfitLens — Report detail page (server component)
// Layout: Context → Performance → Analysis → Narratives

import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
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
  { href: "/admin/purchases", label: "Purchases" },
  { href: "/admin/reports", label: "Reports", matchPrefixes: ["/admin/reports", "/reports"] },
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
    <div className="flex flex-col gap-3">
      <p className="eyebrow">{eyebrow}</p>
      <div className="flex max-w-3xl flex-col gap-2">
        <h2 className="text-lg font-semibold tracking-[-0.02em] text-foreground">{title}</h2>
        <p className="text-pretty text-sm leading-6 text-muted-foreground">{description}</p>
      </div>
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

      <main className="admin-shell">
        <div className="admin-content">
          <div className="flex items-center mb-2">
            <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground -ml-2" asChild>
              <Link href="/admin/reports">
                <ArrowLeft data-icon="inline-start" className="size-4" />
                Back to All Reports
              </Link>
            </Button>
          </div>

          <ReportSummary
            restaurant={metrics.restaurant}
            weekStart={metrics.weekStart}
            weekEnd={metrics.weekEnd}
            dci={metrics.dci}
            status={report.status}
            foodCostTargetPct={metrics.foodCostTargetPct}
            recipeCoveragePct={metrics.recipeCoveragePct}
            salesDaysCount={metrics.salesDaysCount}
            dciReasons={metrics.dciReasons}
          />

          <section className="flex flex-col gap-6">
            <SectionHeader
              eyebrow="Performance"
              title="The financial outcome for the week at a glance."
              description="These KPIs frame the trading result, cost behaviour, and how much recoverable margin is still on the table."
            />
            <ReportKpiGrid metrics={metrics} />
          </section>

          <section className="flex flex-col gap-6">
            <SectionHeader
              eyebrow="Analysis"
              title="What drove the result inside the kitchen."
              description="Margin leaks, waste signals, and confidence indicators are grouped separately so the team can move from diagnosis to action faster."
            />
            <ReportInsightLists metrics={metrics} />
          </section>

          <section className="flex flex-col gap-6">
            <SectionHeader
              eyebrow="Briefings"
              title="Two narratives built from the same evidence."
              description="The owner summary frames the commercial picture. The kitchen briefing turns the same week into an execution conversation."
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
