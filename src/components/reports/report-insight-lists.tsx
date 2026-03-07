// src/components/reports/report-insight-lists.tsx
// Kitchen CFO AI-v2 — Top Margin Drops · Waste Flags · Positive Signals

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatAud, formatKg, formatPct } from "@/lib/format";
import type { WeeklyMetricsJSON } from "@/domain/types";

type Props = {
  metrics: Pick<WeeklyMetricsJSON, "topMarginDrops" | "wasteFlags" | "wins">;
};

export function ReportInsightLists({ metrics }: Props) {
  return (
    <section className="grid gap-4 xl:grid-cols-3">
      {/* Top Margin Drops */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Top Margin Drops</CardTitle>
        </CardHeader>
        <CardContent>
          {metrics.topMarginDrops?.length ? (
            <ul className="space-y-4">
              {metrics.topMarginDrops.slice(0, 3).map((item, i) => (
                <li key={`${item.ingredientId}-${i}`} className="space-y-1">
                  <p className="font-medium">{item.ingredientName}</p>
                  <p className="text-sm text-muted-foreground">
                    Price movement: {formatPct(item.priceChangePct)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Weekly impact: {formatAud(item.weeklyImpactAud)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No significant margin drops this week.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Waste Flags */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Quantity Variances</CardTitle>
        </CardHeader>
        <CardContent>
          {metrics.wasteFlags?.length ? (
            <ul className="space-y-4">
              {metrics.wasteFlags.slice(0, 3).map((item, i) => (
                <li key={`${item.ingredientId}-${i}`} className="space-y-1">
                  <p className="font-medium">{item.ingredientName}</p>
                  <p className="text-sm text-muted-foreground">
                    Gap vs recipe: {formatKg(item.differenceKg)} ({formatPct(item.wastePct)})
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Estimated impact: {formatAud(item.estimatedWasteAud)}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No quantity variances flagged this week.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Positive Signals */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Positive Signals</CardTitle>
        </CardHeader>
        <CardContent>
          {metrics.wins?.length ? (
            <ul className="space-y-4">
              {metrics.wins.slice(0, 3).map((item, i) => (
                <li key={`${item.metric}-${i}`} className="space-y-1">
                  <p className="font-medium">{item.metric}</p>
                  {typeof item.impactAud === "number" && (
                    <p className="text-sm text-muted-foreground">
                      Impact: {formatAud(item.impactAud)}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No positive signals captured this week.
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
