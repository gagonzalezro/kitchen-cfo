// src/components/reports/report-summary.tsx
// Kitchen CFO AI-v2 — Report header: restaurant context + DCI + status

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Props = {
  restaurant: string;
  weekStart: string;
  weekEnd: string;
  dci: "HIGH" | "MEDIUM" | "LOW";
  status: string;
};

function dciVariant(dci: Props["dci"]): "default" | "secondary" | "destructive" {
  if (dci === "HIGH") return "default";
  if (dci === "LOW") return "destructive";
  return "secondary";
}

export function ReportSummary({ restaurant, weekStart, weekEnd, dci, status }: Props) {
  return (
    <Card>
      <CardHeader className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="space-y-1">
          <CardTitle className="text-2xl font-semibold">
            Weekly Financial Report
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {restaurant} · {weekStart} to {weekEnd}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge variant={dciVariant(dci)}>DCI {dci}</Badge>
          <Badge variant="outline">{status}</Badge>
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground">
          Actual food cost, key margin pressures, quantity variances and
          estimated savings opportunity for the week.
        </p>
      </CardContent>
    </Card>
  );
}
