// src/components/reports/chef-panel.tsx
// ProfitLens — Chef Control Panel sections
// Pure presentational component. No async, no hooks, no DB access.
// Data flows in via props from the /chef/[id] server component.

import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChefHat,
  CircleDollarSign,
  Sprout,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatAud, formatKg, formatPct } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  WeeklyMetricsJSON,
  IngredientMetric,
  MarginDropAlert,
  WasteAlert,
} from "@/domain/types";
import { clampPercent } from "./utils";

type ChefPanelProps = {
  metrics: Pick<
    WeeklyMetricsJSON,
    | "wasteFlags"
    | "topMarginDrops"
    | "ingredientBreakdown"
    | "suggestedChefActions"
    | "totalWasteAud"
    | "totalWaste_kg"
    | "foodCostRealPct"
    | "foodCostTargetPct"
    | "varianceAud"
    | "varianceDirection"
    | "dci"
    | "dciScore"
    | "dciReasons"
  >;
  narrativeChef: string | null;
};

// — Private helpers —

function HealthyState({
  icon: Icon,
  title,
  description,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-(--tone-success-border) bg-(--tone-success-bg) px-4 py-3.5">
      <Icon className="size-4 shrink-0 text-(--tone-success-foreground)" />
      <div>
        <p className="text-sm font-semibold text-(--tone-success-foreground)">{title}</p>
        <p className="text-xs text-(--tone-success-foreground)/80">{description}</p>
      </div>
    </div>
  );
}

// — Row sub-components —

function WasteFlagRow({ flag }: { flag: WasteAlert }) {
  return (
    <div className="rounded-[0.9rem] border border-border/80 bg-secondary/50 px-4 py-3 flex items-center justify-between gap-3">
      <div className="flex flex-col gap-0.5 min-w-0">
        <p className="text-sm font-semibold text-foreground truncate">{flag.ingredientName}</p>
        <p className="text-xs text-muted-foreground">
          {formatKg(flag.differenceKg)} above recipe · {formatAud(flag.estimatedWasteAud)} est. loss
        </p>
      </div>
      <div className="flex flex-col items-end gap-1 shrink-0">
        <Badge variant="secondary">{formatPct(flag.wastePct)}</Badge>
        <div className="w-20 profit-bar">
          <div className="profit-bar-fill" style={{ width: `${clampPercent(flag.wastePct)}%` }} />
        </div>
      </div>
    </div>
  );
}

function MarginDropRow({ drop }: { drop: MarginDropAlert }) {
  return (
    <div className="rounded-[0.9rem] border border-border/80 bg-secondary/50 px-4 py-3 flex items-center justify-between gap-3">
      <div className="flex flex-col gap-0.5 min-w-0">
        <p className="text-sm font-semibold text-foreground truncate">{drop.ingredientName}</p>
        <p className="text-xs text-muted-foreground">
          {formatAud(drop.priceAPPrevious)} → {formatAud(drop.priceAPCurrent)} per base unit
        </p>
      </div>
      <div className="flex flex-col items-end gap-1 shrink-0">
        <span className="text-sm font-semibold text-(--tone-warning-foreground)">
          +{formatAud(drop.weeklyImpactAud)}
        </span>
        <span className="text-xs text-muted-foreground">{formatPct(drop.priceChangePct)} change</span>
      </div>
    </div>
  );
}

function CostDriverRow({ item, rank }: { item: IngredientMetric; rank: number }) {
  const isOver = item.varianceAud > 0;
  return (
    <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-4 items-center rounded-[0.9rem] border border-border/60 bg-secondary/40 px-4 py-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[0.65rem] font-bold text-primary">
          {rank}
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground truncate">{item.ingredientName}</p>
          <p className="text-xs text-muted-foreground">
            {formatAud(item.currentPriceAP)}/{item.baseUnit.toLowerCase()}
          </p>
        </div>
      </div>
      <span className="text-sm font-semibold text-foreground text-right">{formatAud(item.costActualAud)}</span>
      <span className="text-sm text-muted-foreground text-right">{formatAud(item.costTheoreticalAud)}</span>
      <span
        className={cn(
          "text-sm font-semibold text-right",
          isOver ? "text-(--tone-warning-foreground)" : "text-(--tone-success-foreground)"
        )}
      >
        {isOver ? "+" : ""}{formatAud(item.varianceAud)}
      </span>
    </div>
  );
}

function UsageSignalRow({ item }: { item: IngredientMetric }) {
  const driftRatio = item.differenceAP / item.theoreticalConsumptionAP;
  const unit = item.baseUnit.toLowerCase();
  return (
    <div className="flex items-center justify-between gap-4 rounded-[0.9rem] border border-border/80 bg-secondary/50 px-4 py-3">
      <div className="flex flex-col gap-0.5 min-w-0">
        <p className="text-sm font-semibold text-foreground truncate">{item.ingredientName}</p>
        <p className="text-xs text-muted-foreground">
          Expected: {item.theoreticalConsumptionAP.toFixed(2)} {unit} · Difference: +{item.differenceAP.toFixed(2)} {unit}
        </p>
      </div>
      <div className="flex flex-col items-end gap-1 shrink-0">
        <Badge variant="destructive" className="text-[0.7rem]">
          +{formatPct(driftRatio * 100)}
        </Badge>
        <span className="text-xs text-muted-foreground">{formatAud(item.varianceAud)} over</span>
      </div>
    </div>
  );
}

function ConsumptionRow({
  item,
  rank,
  maxExpected,
}: {
  item: IngredientMetric;
  rank: number;
  maxExpected: number;
}) {
  const barWidth = clampPercent((item.theoreticalConsumptionAP / maxExpected) * 100);
  const unit = item.baseUnit.toLowerCase();
  return (
    <div className="rounded-[0.9rem] border border-border/60 bg-secondary/40 px-4 py-3 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-secondary text-[0.65rem] font-bold text-muted-foreground">
            {rank}
          </span>
          <p className="text-sm font-semibold text-foreground truncate">{item.ingredientName}</p>
        </div>
        <div className="flex items-center gap-4 shrink-0 text-sm text-right">
          <span className="text-muted-foreground">
            {item.theoreticalConsumptionAP.toFixed(2)} {unit}
          </span>
          <span className="font-semibold text-foreground w-20">{formatAud(item.costActualAud)}</span>
        </div>
      </div>
      <div className="profit-bar">
        <div className="profit-bar-fill" style={{ width: `${barWidth}%` }} />
      </div>
    </div>
  );
}

// — Main component —

export function ChefPanel({ metrics, narrativeChef }: ChefPanelProps) {
  // All derivations at top — pure computed values, no side effects
  const sortedWasteFlags = [...metrics.wasteFlags].sort(
    (a, b) => b.estimatedWasteAud - a.estimatedWasteAud
  );
  const sortedMarginDrops = [...metrics.topMarginDrops].sort(
    (a, b) => b.weeklyImpactAud - a.weeklyImpactAud
  );
  const topCostDrivers = [...metrics.ingredientBreakdown]
    .sort((a, b) => b.costActualAud - a.costActualAud)
    .slice(0, 6);
  const usageSignals = [...metrics.ingredientBreakdown]
    .filter((i) => i.differenceAP > 0 && i.theoreticalConsumptionAP > 0)
    .sort(
      (a, b) =>
        b.differenceAP / b.theoreticalConsumptionAP -
        a.differenceAP / a.theoreticalConsumptionAP
    )
    .slice(0, 6);
  const mostExpectedUsage = [...metrics.ingredientBreakdown]
    .sort((a, b) => b.theoreticalConsumptionAP - a.theoreticalConsumptionAP)
    .slice(0, 8);
  const maxExpected = mostExpectedUsage[0]?.theoreticalConsumptionAP ?? 1;
  const actions = metrics.suggestedChefActions.slice(0, 3);

  return (
    <div className="flex flex-col gap-6">

      {/* Section 1 — Kitchen Focus This Week */}
      <article className="report-card flex flex-col gap-5 px-6 py-6">
        <div className="flex items-center gap-3">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <TrendingUp className="size-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Kitchen Focus This Week
            </h3>
            <p className="text-[0.68rem] text-muted-foreground">
              Engine-generated priorities for your prep week.
            </p>
          </div>
        </div>

        {actions.length > 0 ? (
          <div className="flex flex-col gap-2">
            {actions.map((action, index) => (
              <div
                key={action}
                className="flex items-start gap-3 rounded-[0.9rem] border border-border/80 bg-secondary/50 px-5 py-4"
              >
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[0.65rem] font-bold text-primary">
                  {index + 1}
                </span>
                <p className="text-sm leading-6 text-foreground">{action}</p>
              </div>
            ))}
          </div>
        ) : (
          <HealthyState
            icon={CheckCircle2}
            title="No urgent kitchen actions flagged this week."
            description="Operations appear on track based on available data."
          />
        )}
      </article>

      {/* Section 2 — Kitchen Alerts */}
      <section className="grid gap-5 lg:grid-cols-2">
        {/* Waste Alerts */}
        <article
          className={cn(
            "flex flex-col gap-5 rounded-xl border p-6 shadow-sm",
            sortedWasteFlags.length > 0
              ? "bg-card border-border"
              : "bg-card/30 border-dashed border-border/80"
          )}
        >
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "flex size-8 items-center justify-center rounded-lg",
                sortedWasteFlags.length > 0
                  ? "bg-(--tone-warning-bg) text-(--tone-warning-foreground)"
                  : "bg-(--tone-success-bg) text-(--tone-success-foreground)"
              )}
            >
              {sortedWasteFlags.length > 0 ? (
                <Sprout className="size-4" />
              ) : (
                <CheckCircle2 className="size-4" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Waste Alerts
              </h3>
              <p className="text-[0.68rem] text-muted-foreground">
                {sortedWasteFlags.length > 0
                  ? "Over-purchase vs recipe expectation, by cost impact."
                  : "No waste signals flagged this week."}
              </p>
            </div>
          </div>

          {sortedWasteFlags.length > 0 ? (
            <div className="flex flex-col gap-2">
              {sortedWasteFlags.map((flag) => (
                <WasteFlagRow key={flag.ingredientId} flag={flag} />
              ))}
            </div>
          ) : (
            <HealthyState
              icon={CheckCircle2}
              title="No waste signals"
              description="All ingredients are within recipe expectation."
            />
          )}
        </article>

        {/* Price Movements */}
        <article
          className={cn(
            "flex flex-col gap-5 rounded-xl border p-6 shadow-sm",
            sortedMarginDrops.length > 0
              ? "bg-card border-border"
              : "bg-card/30 border-dashed border-border/80"
          )}
        >
          <div className="flex items-center gap-3">
            <div
              className={cn(
                "flex size-8 items-center justify-center rounded-lg",
                sortedMarginDrops.length > 0
                  ? "bg-(--tone-warning-bg) text-(--tone-warning-foreground)"
                  : "bg-(--tone-success-bg) text-(--tone-success-foreground)"
              )}
            >
              {sortedMarginDrops.length > 0 ? (
                <AlertTriangle className="size-4" />
              ) : (
                <CheckCircle2 className="size-4" />
              )}
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Price Movements
              </h3>
              <p className="text-[0.68rem] text-muted-foreground">
                {sortedMarginDrops.length > 0
                  ? "Supplier price changes hitting your margin this week."
                  : "No supplier price changes detected."}
              </p>
            </div>
          </div>

          {sortedMarginDrops.length > 0 ? (
            <div className="flex flex-col gap-2">
              {sortedMarginDrops.map((drop) => (
                <MarginDropRow key={drop.ingredientId} drop={drop} />
              ))}
            </div>
          ) : (
            <HealthyState
              icon={CheckCircle2}
              title="No price movements"
              description="Supplier pricing held stable this week."
            />
          )}
        </article>
      </section>

      {/* Section 3 — Top Cost Drivers */}
      <article className="rounded-xl border border-border bg-card shadow-sm p-6 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <CircleDollarSign className="size-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Top Cost Drivers
            </h3>
            <p className="text-[0.68rem] text-muted-foreground">
              Top 6 ingredients by actual cost this week.
            </p>
          </div>
        </div>

        {topCostDrivers.length > 0 ? (
          <>
            <div className="grid grid-cols-[1fr_auto_auto_auto] gap-x-4 px-2 text-[0.6rem] font-bold uppercase tracking-[0.16em] text-muted-foreground border-b border-border/60 pb-2">
              <span>Ingredient</span>
              <span className="text-right">Actual</span>
              <span className="text-right">Recipe Expected</span>
              <span className="text-right">Variance</span>
            </div>
            <div className="flex flex-col gap-1.5">
              {topCostDrivers.map((item, idx) => (
                <CostDriverRow key={item.ingredientId} item={item} rank={idx + 1} />
              ))}
            </div>
          </>
        ) : (
          <HealthyState
            icon={CheckCircle2}
            title="No cost data available"
            description="No ingredient breakdown data for this reporting period."
          />
        )}
      </article>

      {/* Section 4 — Usage vs Recipe Signals */}
      <article
        className={cn(
          "rounded-xl border p-6 shadow-sm flex flex-col gap-4",
          usageSignals.length > 0
            ? "bg-card border-border"
            : "bg-card/30 border-dashed border-border/80"
        )}
      >
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "flex size-8 items-center justify-center rounded-lg",
              usageSignals.length > 0
                ? "bg-(--tone-danger-bg) text-(--tone-danger-foreground)"
                : "bg-(--tone-success-bg) text-(--tone-success-foreground)"
            )}
          >
            {usageSignals.length > 0 ? (
              <TrendingDown className="size-4" />
            ) : (
              <CheckCircle2 className="size-4" />
            )}
          </div>
          <div>
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Usage vs Recipe Signals
            </h3>
            <p className="text-[0.68rem] text-muted-foreground">
              {usageSignals.length > 0
                ? "Ingredients running above recipe expectation, sorted by ratio."
                : "No ingredients running above recipe expectation."}
            </p>
          </div>
        </div>

        {usageSignals.length > 0 ? (
          <div className="flex flex-col gap-2">
            {usageSignals.map((item) => (
              <UsageSignalRow key={item.ingredientId} item={item} />
            ))}
          </div>
        ) : (
          <HealthyState
            icon={CheckCircle2}
            title="All within recipe expectation"
            description="No ingredients are running above their recipe-expected usage."
          />
        )}
      </article>

      {/* Section 5 — Highest Expected Usage */}
      <article className="rounded-xl border border-border bg-card shadow-sm p-6 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div className="flex size-8 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
            <BarChart3 className="size-4" />
          </div>
          <div>
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Highest Expected Usage
            </h3>
            <p className="text-[0.68rem] text-muted-foreground">
              Top 8 ingredients by recipe-expected consumption this week.
            </p>
          </div>
        </div>

        {mostExpectedUsage.length > 0 ? (
          <div className="flex flex-col gap-2">
            {mostExpectedUsage.map((item, idx) => (
              <ConsumptionRow
                key={item.ingredientId}
                item={item}
                rank={idx + 1}
                maxExpected={maxExpected}
              />
            ))}
          </div>
        ) : (
          <HealthyState
            icon={CheckCircle2}
            title="No usage data available"
            description="No ingredient consumption data for this reporting period."
          />
        )}
      </article>

      {/* Section 6 — Chef Briefing */}
      <article className="report-card flex flex-col gap-4 px-6 py-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <Badge variant="outline" className="w-fit">Kitchen</Badge>
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              Chef Briefing
            </h3>
            <p className="text-xs text-muted-foreground">
              Execution priorities and prep focus for this week.
            </p>
          </div>
          <div className="flex size-8 items-center justify-center rounded-xl bg-secondary text-muted-foreground">
            <ChefHat className="size-3.5" />
          </div>
        </div>

        {narrativeChef ? (
          <div className="flex flex-col gap-3">
            {narrativeChef.split(/\n\n+/).filter(Boolean).map((para, i) => (
              <p
                key={i}
                className={cn(
                  "leading-relaxed",
                  i === 0
                    ? "text-[0.9rem] font-medium tracking-[-0.01em] text-foreground"
                    : "text-sm text-muted-foreground"
                )}
              >
                {para}
              </p>
            ))}
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-border/70 bg-secondary/40 px-4 py-6 text-center">
            <div className="flex flex-col items-center gap-1.5">
              <ChefHat className="size-5 text-muted-foreground/50" />
              <p className="text-sm font-medium text-muted-foreground">No briefing available</p>
              <p className="text-xs text-muted-foreground/70">
                The narrative engine did not produce output for this report.
              </p>
            </div>
          </div>
        )}
      </article>

    </div>
  );
}
