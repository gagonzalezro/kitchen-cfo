// src/app/reports/[id]/page.tsx
// Kitchen CFO AI-v2 — Report detail page (server component)
// Layout: Summary → KPIs → Insights → Narratives (evidence before interpretation)

import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { ReportSummary } from "@/components/reports/report-summary";
import { ReportKpiGrid } from "@/components/reports/report-kpi-grid";
import { ReportInsightLists } from "@/components/reports/report-insight-lists";
import { ReportNarratives } from "@/components/reports/report-narratives";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function ReportDetailPage({ params }: PageProps) {
  const { id } = await params;

  const report = await prisma.weeklyReport.findUnique({
    where: { id },
  });

  if (!report) notFound();

  const metrics = report.metricsJson as unknown as WeeklyMetricsJSON;

  return (
    <main className="mx-auto max-w-7xl px-6 py-8">
      <div className="space-y-8">
        <ReportSummary
          restaurant={metrics.restaurant}
          weekStart={metrics.weekStart}
          weekEnd={metrics.weekEnd}
          dci={metrics.dci}
          status={report.status}
        />

        <ReportKpiGrid metrics={metrics} />

        <ReportInsightLists metrics={metrics} />

        <ReportNarratives
          ownerNarrative={report.narrativeOwner}
          chefNarrative={report.narrativeChef}
        />
      </div>
    </main>
  );
}
