// src/components/reports/report-kpi-grid.tsx
// Kitchen CFO AI-v2 — 6 KPI cards: numbers first, no charts

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatAud, formatPct } from "@/lib/format";
import type { WeeklyMetricsJSON } from "@/domain/types";

type Props = {
  metrics: Pick<
    WeeklyMetricsJSON,
    | "salesTotal"
    | "foodCostRealPct"
    | "foodCostTheoreticalPct"
    | "foodCostTargetPct"
    | "varianceAud"
    | "variancePct"
    | "varianceDirection"
    | "potentialSavingsAud"
  >;
};

function varianceLabel(direction: WeeklyMetricsJSON["varianceDirection"]) {
  if (direction === "OVER") return "Adverse";
  if (direction === "UNDER") return "Favourable";
  return "On target";
}

function KpiCard({
  title,
  value,
  helper,
}: {
  title: string;
  value: string;
  helper?: string;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-semibold tracking-tight">{value}</div>
        {helper && (
          <p className="mt-1 text-sm text-muted-foreground">{helper}</p>
        )}
      </CardContent>
    </Card>
  );
}

export function ReportKpiGrid({ metrics }: Props) {
  return (
    <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      <KpiCard title="Sales" value={formatAud(metrics.salesTotal)} />

      <KpiCard
        title="Real Food Cost"
        value={formatPct(metrics.foodCostRealPct)}
        helper={`Target ${formatPct(metrics.foodCostTargetPct)}`}
      />

      <KpiCard
        title="Theoretical Food Cost"
        value={formatPct(metrics.foodCostTheoreticalPct)}
      />

      <KpiCard
        title="Variance (AUD)"
        value={formatAud(metrics.varianceAud)}
        helper={`${varianceLabel(metrics.varianceDirection)} · ${formatPct(metrics.variancePct)}`}
      />

      <KpiCard
        title="Potential Weekly Savings"
        value={formatAud(metrics.potentialSavingsAud)}
      />

      <KpiCard
        title="Variance Direction"
        value={varianceLabel(metrics.varianceDirection)}
      />
    </section>
  );
}
