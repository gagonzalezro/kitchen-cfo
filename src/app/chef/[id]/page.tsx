// src/app/chef/[id]/page.tsx
// ProfitLens — Chef Control Panel (server component)
// Public share-by-link page, same access model as /reports/[id].
// Intentionally no authentication — URL possession grants access.
// No admin actions, no PII beyond what is in the report itself.

import { notFound } from "next/navigation";
import { AppTopNav } from "@/components/brand/app-top-nav";
import { prisma } from "@/lib/db";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { ReportSummary } from "@/components/reports/report-summary";
import { ChefPanel } from "@/components/reports/chef-panel";

type PageProps = {
  params: Promise<{ id: string }>;
};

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

export default async function ChefPanelPage({ params }: PageProps) {
  const { id } = await params;

  const report = await prisma.weeklyReport.findUnique({
    where: { id },
  });

  if (!report) notFound();

  const metrics = report.metricsJson as unknown as WeeklyMetricsJSON;

  return (
    <div className="min-h-screen bg-background">
      <AppTopNav navItems={[]} />

      <main className="container mx-auto px-4 py-6 md:px-8 md:py-8 max-w-7xl">
        <div className="flex flex-col gap-6">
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
              eyebrow="Kitchen"
              title="Your weekly kitchen control panel."
              description="Action items, cost alerts, usage signals, and consumption overview — all from this week's data."
            />
            <ChefPanel metrics={metrics} narrativeChef={report.narrativeChef} />
          </section>
        </div>
      </main>
    </div>
  );
}
