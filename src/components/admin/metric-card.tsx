// src/components/admin/metric-card.tsx
// Reusable metric card for admin page header strips.
// Replaces 15+ inline Card patterns across ingredients, recipes, sales, purchases, suppliers, reports pages.

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type MetricCardProps = {
  label: string;
  value: React.ReactNode;
  description: string;
};

export function MetricCard({ label, value, description }: MetricCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        <p className="text-xs text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}
