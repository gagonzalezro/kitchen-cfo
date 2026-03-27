// src/components/reports/report-detector-panels.tsx
// Renders engine detector outputs: price variance, purchase anomalies,
// usage drift, recipe drift, action follow-up, variance breakdown.
// Reuses ReportPanel for consistent styling.

import {
  ArrowUpDown,
  BarChart3,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Scissors,
  TrendingUp,
  TrendingDown,
  Package,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatAud, formatPct } from "@/lib/format";
import { ReportPanel } from "./report-panel";
import type {
  PriceVarianceDetail,
  PurchaseAnomaly,
  UsageVarianceDetail,
  RecipeDriftFlag,
  PrepLossSignal,
  ActionFollowUp,
  VarianceBreakdown,
} from "@/domain/types";

// ─── Price Variance Panel ────────────────────────────────────────────────────

export function PriceVariancePanel({ items }: { items: PriceVarianceDetail[] }) {
  if (items.length === 0) return null;

  return (
    <ReportPanel
      icon={ArrowUpDown}
      title="Supplier price changes"
      description={`${items.length} ingredient${items.length > 1 ? "s" : ""} with significant price movement vs prior week.`}
      tone="warning"
    >
      <div className="flex flex-col gap-2">
        {items.slice(0, 6).map((pv) => (
          <div
            key={pv.ingredientId}
            className="flex items-center justify-between gap-3 rounded-lg border border-border/40 bg-background/50 px-3 py-2"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{pv.ingredientName}</p>
              <p className="text-xs text-muted-foreground">
                {formatAud(pv.expectedPrice)}/unit → {formatAud(pv.actualPrice)}/unit
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Badge
                variant={pv.priceDeltaPct > 0 ? "destructive" : "secondary"}
                className="text-xs"
              >
                {pv.priceDeltaPct > 0 ? "+" : ""}{formatPct(pv.priceDeltaPct)}
              </Badge>
              <span className="text-sm font-semibold tabular-nums">
                {pv.impactAud > 0 ? "+" : ""}{formatAud(pv.impactAud)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </ReportPanel>
  );
}

// ─── Purchase Anomaly Panel ──────────────────────────────────────────────────

export function PurchaseAnomalyPanel({ items }: { items: PurchaseAnomaly[] }) {
  if (items.length === 0) return null;

  return (
    <ReportPanel
      icon={Package}
      title="Purchase anomalies"
      description={`${items.length} ingredient${items.length > 1 ? "s" : ""} with unusual purchase volume vs baseline.`}
      tone="warning"
    >
      <div className="flex flex-col gap-2">
        {items.slice(0, 5).map((pa) => (
          <div
            key={pa.ingredientId}
            className="flex items-center justify-between gap-3 rounded-lg border border-border/40 bg-background/50 px-3 py-2"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{pa.ingredientName}</p>
              <p className="text-xs text-muted-foreground">
                Baseline {pa.baselineQty.toFixed(1)} → actual {pa.actualQty.toFixed(1)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Badge variant="outline" className="text-xs">
                +{formatPct(pa.deltaPct)}
              </Badge>
              <span className="text-sm font-semibold tabular-nums">
                {formatAud(pa.estimatedImpactAud)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </ReportPanel>
  );
}

// ─── Usage Drift Panel ───────────────────────────────────────────────────────

export function UsageDriftPanel({ items }: { items: UsageVarianceDetail[] }) {
  if (items.length === 0) return null;

  return (
    <ReportPanel
      icon={BarChart3}
      title="Usage drift"
      description={`${items.length} ingredient${items.length > 1 ? "s" : ""} with consumption deviating from recipe targets.`}
      tone="default"
    >
      <div className="flex flex-col gap-2">
        {items.slice(0, 6).map((uv) => (
          <div
            key={uv.ingredientId}
            className="flex items-center justify-between gap-3 rounded-lg border border-border/40 bg-background/50 px-3 py-2"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{uv.ingredientName}</p>
              <p className="text-xs text-muted-foreground">
                Expected {uv.expectedUsage.toFixed(1)} → actual {uv.actualUsage.toFixed(1)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {uv.usageDeltaPct > 0 ? (
                <TrendingUp className="size-3.5 text-(--tone-danger-foreground)" />
              ) : (
                <TrendingDown className="size-3.5 text-(--tone-success-foreground)" />
              )}
              <Badge variant={uv.usageDeltaPct > 0 ? "destructive" : "secondary"} className="text-xs">
                {uv.usageDeltaPct > 0 ? "+" : ""}{formatPct(uv.usageDeltaPct)}
              </Badge>
              <span className="text-sm font-semibold tabular-nums">{formatAud(Math.abs(uv.impactAud))}</span>
            </div>
          </div>
        ))}
      </div>
    </ReportPanel>
  );
}

// ─── Recipe Drift Panel ──────────────────────────────────────────────────────

export function RecipeDriftPanel({ items }: { items: RecipeDriftFlag[] }) {
  if (items.length === 0) return null;

  return (
    <ReportPanel
      icon={RefreshCw}
      title="Recipe recalibration needed"
      description={`${items.length} recipe${items.length > 1 ? "s" : ""} may be outdated (3+ weeks of consistent drift).`}
      tone="danger"
    >
      <div className="flex flex-col gap-2">
        {items.map((rd) => (
          <div
            key={rd.ingredientId}
            className="rounded-lg border border-border/40 bg-background/50 px-3 py-2"
          >
            <p className="text-sm font-medium">{rd.ingredientName}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{rd.reason}</p>
            {rd.suggestedBaseline != null && (
              <p className="mt-1 text-xs font-medium text-(--tone-warning-foreground)">
                Suggested baseline: {rd.suggestedBaseline.toFixed(2)}
              </p>
            )}
          </div>
        ))}
      </div>
    </ReportPanel>
  );
}

// ─── Action Follow-Up Panel ──────────────────────────────────────────────────

export function ActionFollowUpPanel({ items }: { items: ActionFollowUp[] }) {
  if (items.length === 0) return null;

  const improved = items.filter((f) => f.outcome === "improved");
  const worsened = items.filter((f) => f.outcome === "worsened");
  const unchanged = items.filter((f) => f.outcome === "unchanged");

  return (
    <ReportPanel
      icon={CheckCircle2}
      title="Last week's actions"
      description="Follow-up on actions recommended in the previous report."
      tone={improved.length > 0 && worsened.length === 0 ? "success" : worsened.length > 0 ? "warning" : "default"}
    >
      <div className="flex flex-col gap-2">
        {improved.map((f, i) => (
          <div key={`imp-${i}`} className="flex items-start gap-2 rounded-lg border border-(--tone-success-border) bg-(--tone-success-bg)/30 px-3 py-2">
            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-(--tone-success-foreground)" />
            <div>
              <p className="text-sm font-medium text-(--tone-success-foreground)">{f.ingredientName ?? "Action"} — improved</p>
              <p className="text-xs text-muted-foreground">{f.note}</p>
            </div>
          </div>
        ))}
        {worsened.map((f, i) => (
          <div key={`wrs-${i}`} className="flex items-start gap-2 rounded-lg border border-(--tone-warning-border) bg-(--tone-warning-bg)/30 px-3 py-2">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-(--tone-warning-foreground)" />
            <div>
              <p className="text-sm font-medium text-(--tone-warning-foreground)">{f.ingredientName ?? "Action"} — needs attention</p>
              <p className="text-xs text-muted-foreground">{f.note}</p>
            </div>
          </div>
        ))}
        {unchanged.map((f, i) => (
          <div key={`unc-${i}`} className="flex items-start gap-2 rounded-lg border border-border/40 bg-background/50 px-3 py-2">
            <div className="mt-0.5 size-3.5 shrink-0 rounded-full bg-muted" />
            <div>
              <p className="text-sm font-medium">{f.ingredientName ?? "Action"} — stable</p>
              <p className="text-xs text-muted-foreground">{f.note}</p>
            </div>
          </div>
        ))}
      </div>
    </ReportPanel>
  );
}

// ─── Variance Breakdown Panel ────────────────────────────────────────────────

export function VarianceBreakdownPanel({ breakdown, totalVarianceAud }: { breakdown: VarianceBreakdown; totalVarianceAud: number }) {
  const total = Math.abs(totalVarianceAud) || 1;
  const pvPct = Math.round((Math.abs(breakdown.priceVarianceAud) / total) * 100);
  const uvPct = Math.round((Math.abs(breakdown.usageVarianceAud) / total) * 100);
  const unPct = 100 - pvPct - uvPct;

  return (
    <ReportPanel
      icon={BarChart3}
      title="Variance decomposition"
      description="How the total variance breaks down into price, usage, and unexplained components."
      tone="default"
    >
      <div className="flex flex-col gap-3">
        <div className="flex h-3 w-full overflow-hidden rounded-full">
          {pvPct > 0 && <div className="bg-amber-500" style={{ width: `${pvPct}%` }} />}
          {uvPct > 0 && <div className="bg-blue-500" style={{ width: `${uvPct}%` }} />}
          {unPct > 0 && <div className="bg-muted" style={{ width: `${unPct}%` }} />}
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="flex items-center justify-center gap-1.5">
              <div className="size-2 rounded-full bg-amber-500" />
              <span className="text-xs text-muted-foreground">Price</span>
            </div>
            <p className="text-sm font-semibold tabular-nums">{formatAud(breakdown.priceVarianceAud)}</p>
          </div>
          <div>
            <div className="flex items-center justify-center gap-1.5">
              <div className="size-2 rounded-full bg-blue-500" />
              <span className="text-xs text-muted-foreground">Usage</span>
            </div>
            <p className="text-sm font-semibold tabular-nums">{formatAud(breakdown.usageVarianceAud)}</p>
          </div>
          <div>
            <div className="flex items-center justify-center gap-1.5">
              <div className="size-2 rounded-full bg-muted" />
              <span className="text-xs text-muted-foreground">Other</span>
            </div>
            <p className="text-sm font-semibold tabular-nums">{formatAud(breakdown.unexplainedAud)}</p>
          </div>
        </div>
      </div>
    </ReportPanel>
  );
}

// ─── Prep Loss Panel ─────────────────────────────────────────────────────────

export function PrepLossPanel({ items }: { items: PrepLossSignal[] }) {
  if (items.length === 0) return null;

  return (
    <ReportPanel
      icon={Scissors}
      title="Prep loss signals"
      description={`${items.length} ingredient${items.length > 1 ? "s" : ""} with unexplained loss beyond expected yield.`}
      tone="danger"
    >
      <div className="flex flex-col gap-2">
        {items.slice(0, 6).map((pl) => (
          <div
            key={pl.ingredientId}
            className="flex items-center justify-between gap-3 rounded-lg border border-border/40 bg-background/50 px-3 py-2"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{pl.ingredientName}</p>
              <p className="text-xs text-muted-foreground">
                Purchased {pl.purchasedQty?.toFixed(1)} → usable {pl.expectedUsableQty?.toFixed(1)} → consumed {pl.observedConsumedQty?.toFixed(1)}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-xs text-muted-foreground">
                {pl.unexplainedQty?.toFixed(1)} lost
              </span>
              <span className="text-sm font-semibold tabular-nums text-(--tone-danger-foreground)">
                {formatAud(pl.estimatedImpactAud)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </ReportPanel>
  );
}
