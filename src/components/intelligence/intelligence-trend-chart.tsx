"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatAud } from "@/lib/format";

type ChartSeries = {
  key: string;
  label: string;
  color: string;
};

type IntelligenceTrendChartProps<T extends Record<string, string | number>> = {
  title: string;
  description: string;
  data: T[];
  xKey: keyof T;
  series: ChartSeries[];
  emptyMessage: string;
};

type ChartTooltipProps = {
  active?: boolean;
  payload?: Array<{ value: number; name: string; dataKey: string; color?: string }>;
  label?: string;
};

function ChartTooltip({ active, payload, label }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;

  return (
    <div className="rounded-lg border border-border/60 bg-card px-3 py-2 shadow-md">
      <p className="text-xs font-medium">{label}</p>
      {payload.map((item) => (
        <p key={item.dataKey} className="text-xs tabular-nums">
          <span className="text-muted-foreground">{item.name}: </span>
          <span className="font-medium">{formatAud(item.value)}</span>
        </p>
      ))}
    </div>
  );
}

export function IntelligenceTrendChart<T extends Record<string, string | number>>({
  title,
  description,
  data,
  xKey,
  series,
  emptyMessage,
}: IntelligenceTrendChartProps<T>) {
  if (data.length === 0) {
    return (
      <Card className="gap-0 rounded-xl border-border/45 bg-card/40 py-0 shadow-none backdrop-blur-sm">
        <CardHeader className="gap-2 px-6 py-6">
          <CardTitle className="text-lg">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="px-6 pb-8 pt-0">
          <p className="text-sm text-muted-foreground">{emptyMessage}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="gap-0 rounded-xl border-border/45 bg-card/40 py-0 shadow-none backdrop-blur-sm">
      <CardHeader className="gap-2 px-6 py-6">
        <CardTitle className="text-lg">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-0">
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" strokeOpacity={0.25} />
            <XAxis
              dataKey={xKey as string}
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) => `$${Math.round(value)}`}
              width={46}
            />
            <Tooltip content={<ChartTooltip />} />
            {series.map((item) => (
              <Bar
                key={item.key}
                dataKey={item.key}
                name={item.label}
                fill={item.color}
                radius={[4, 4, 0, 0]}
                stackId="intelligence"
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
