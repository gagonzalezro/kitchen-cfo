"use client";

// Dashboard charts using Recharts — FC% trend area + Revenue bar chart.
// Shared data shape: { weekLabel, fcPct, revenue, variance, savings, id }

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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatAud, formatPct } from "@/lib/format";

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
    <div className="rounded-lg border border-border bg-white px-3 py-2 shadow-[var(--shadow-soft)]">
      <p className="text-xs font-medium">{label}</p>
      <p className="text-sm font-semibold tabular-nums">{formatPct(payload[0].value)}</p>
    </div>
  );
}

function RevenueTooltip({ active, payload, label }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-white px-3 py-2 shadow-[var(--shadow-soft)]">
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
      <Card className="rounded-3xl border-border bg-white shadow-[var(--shadow-soft)]">
        <CardContent className="flex flex-col items-center justify-center gap-2 px-6 py-12">
          <p className="text-sm text-muted-foreground">At least 2 weeks of data needed for FC% trend chart.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="rounded-3xl border-border bg-white shadow-[var(--shadow-soft)]">
      <CardHeader className="flex flex-row items-center justify-between gap-3 px-6 py-5">
        <CardTitle className="text-lg font-bold text-[var(--text-primary)]">Food Cost vs Target</CardTitle>
        <span className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-[var(--text-primary)]">Last 6 weeks</span>
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-0">
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
            <defs>
              <linearGradient id="fcGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--brand-accent)" stopOpacity={0.18} />
                <stop offset="95%" stopColor="var(--brand-accent)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="4 4" stroke="var(--border)" strokeOpacity={0.9} vertical={false} />
            <XAxis
              dataKey="weekLabel"
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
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
                stroke="var(--brand-primary)"
                strokeDasharray="4 4"
                strokeOpacity={0.5}
                label={{ value: `Target ${targetPct}%`, position: "right", fontSize: 9, fill: "var(--muted-foreground)" }}
              />
            )}
            <Area
              type="monotone"
              dataKey="fcPct"
              stroke="var(--brand-accent)"
              strokeWidth={2}
              fill="url(#fcGradient)"
              dot={{ r: 3, fill: "white", stroke: "var(--brand-accent)", strokeWidth: 2 }}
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
      <Card className="rounded-3xl border-border bg-white shadow-[var(--shadow-soft)]">
        <CardContent className="flex flex-col items-center justify-center gap-2 px-6 py-12">
          <p className="text-sm text-muted-foreground">At least 2 weeks of data needed for revenue trend chart.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="rounded-3xl border-border bg-white shadow-[var(--shadow-soft)]">
      <CardHeader className="flex flex-row items-center justify-between gap-3 px-6 py-5">
        <CardTitle className="text-lg font-bold text-[var(--text-primary)]">Sales Trend</CardTitle>
        <span className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-[var(--text-primary)]">Last 6 weeks</span>
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-0">
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
            <CartesianGrid strokeDasharray="4 4" stroke="var(--border)" strokeOpacity={0.9} vertical={false} />
            <XAxis
              dataKey="weekLabel"
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => `$${(v / 1000).toFixed(0)}k`}
              width={45}
            />
            <Tooltip content={<RevenueTooltip />} />
            <Bar dataKey="revenue" name="Revenue" fill="var(--brand-accent)" radius={[5, 5, 0, 0]} opacity={0.85} />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}
