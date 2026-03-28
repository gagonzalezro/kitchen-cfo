"use client";

// Dashboard charts using Recharts — FC% trend area + Revenue bar chart.
// Shared data shape: { weekLabel, fcPct, revenue, variance, savings, id }

import Link from "next/link";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatAud, formatPct, formatDateLabel } from "@/lib/format";

export type TrendDataPoint = {
  weekLabel: string;
  fcPct: number;
  revenue: number;
  variance: number;
  savings: number;
  id: string;
};

type ChartTooltipProps = {
  active?: boolean;
  payload?: { value: number; name: string; dataKey: string }[];
  label?: string;
};

function FcTooltip({ active, payload, label }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border/60 bg-card px-3 py-2 shadow-md">
      <p className="text-xs font-medium">{label}</p>
      <p className="text-sm font-semibold tabular-nums">{formatPct(payload[0].value)}</p>
    </div>
  );
}

function RevenueTooltip({ active, payload, label }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border/60 bg-card px-3 py-2 shadow-md">
      <p className="text-xs font-medium">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="text-xs tabular-nums">
          <span className="text-muted-foreground">{p.name}: </span>
          <span className="font-medium">{formatAud(p.value)}</span>
        </p>
      ))}
    </div>
  );
}

export function FcTrendChart({ data, targetPct }: { data: TrendDataPoint[]; targetPct?: number }) {
  if (data.length < 2) {
    return (
      <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
        <CardContent className="flex flex-col items-center justify-center gap-2 px-6 py-12">
          <p className="text-sm text-muted-foreground">At least 2 weeks of data needed for FC% trend chart.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
      <CardHeader className="gap-3 px-6 py-6">
        <p className="eyebrow">Food Cost Trajectory</p>
        <CardTitle className="text-lg">FC% Trend</CardTitle>
        <CardDescription className="text-sm leading-6">
          Real food cost percentage across {data.length} reporting weeks.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-0">
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
            <defs>
              <linearGradient id="fcGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.3} />
            <XAxis
              dataKey="weekLabel"
              tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => `${v}%`}
              domain={["auto", "auto"]}
              width={40}
            />
            <Tooltip content={<FcTooltip />} />
            {targetPct && (
              <ReferenceLine
                y={targetPct}
                stroke="hsl(var(--destructive))"
                strokeDasharray="4 4"
                strokeOpacity={0.5}
                label={{ value: `Target ${targetPct}%`, position: "right", fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
              />
            )}
            <Area
              type="monotone"
              dataKey="fcPct"
              stroke="hsl(var(--primary))"
              strokeWidth={2}
              fill="url(#fcGradient)"
              dot={{ r: 3, fill: "hsl(var(--primary))" }}
              activeDot={{ r: 5 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

export function RevenueVarianceChart({ data }: { data: TrendDataPoint[] }) {
  if (data.length < 2) {
    return (
      <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
        <CardContent className="flex flex-col items-center justify-center gap-2 px-6 py-12">
          <p className="text-sm text-muted-foreground">At least 2 weeks of data needed for revenue trend chart.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
      <CardHeader className="gap-3 px-6 py-6">
        <p className="eyebrow">Revenue & Variance</p>
        <CardTitle className="text-lg">Weekly Financial Trend</CardTitle>
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-0">
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.3} />
            <XAxis
              dataKey="weekLabel"
              tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => `$${(v / 1000).toFixed(0)}k`}
              width={45}
            />
            <Tooltip content={<RevenueTooltip />} />
            <Bar dataKey="revenue" name="Revenue" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} opacity={0.7} />
            <Bar dataKey="variance" name="Variance" fill="hsl(var(--destructive))" radius={[4, 4, 0, 0]} opacity={0.5} />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
