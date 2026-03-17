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
import { ReportPanel } from "./report-panel";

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
    <div className="rounded-[1.2rem] border border-(--tone-success-border) bg-(--tone-success-bg)/60 px-4 py-4">
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 size-4 shrink-0 text-(--tone-success-foreground)" />
        <div>
          <p className="text-sm font-semibold text-(--tone-success-foreground)">
            {title}
          </p>
          <p className="mt-1 text-sm leading-6 text-(--tone-success-foreground)/82">
            {description}
          </p>
        </div>
      </div>
    </div>
  );
}

function WasteFlagRow({ flag }: { flag: WasteAlert }) {
  return (
    <div className="rounded-[1.15rem] border border-border/55 bg-background/40 px-4 py-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            {flag.ingredientName}
          </p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {formatKg(flag.differenceKg)} above recipe and{" "}
            {formatAud(flag.estimatedWasteAud)} estimated loss.
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-2">
          <Badge
            variant="outline"
            className="rounded-full border-(--tone-warning-border) bg-(--tone-warning-bg)/35 px-2.5 py-1 text-[0.68rem] text-(--tone-warning-foreground)"
          >
            {formatPct(flag.wastePct)}
          </Badge>
          <div className="w-24 profit-bar">
            <div
              className="profit-bar-fill"
              style={{ width: `${clampPercent(flag.wastePct)}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function MarginDropRow({ drop }: { drop: MarginDropAlert }) {
  return (
    <div className="rounded-[1.15rem] border border-border/55 bg-background/40 px-4 py-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            {drop.ingredientName}
          </p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            {formatAud(drop.priceAPPrevious)} to{" "}
            {formatAud(drop.priceAPCurrent)} per base unit.
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-sm font-semibold text-(--tone-warning-foreground)">
            +{formatAud(drop.weeklyImpactAud)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {formatPct(drop.priceChangePct)} movement
          </p>
        </div>
      </div>
    </div>
  );
}

function CostDriverRow({
  item,
  rank,
}: {
  item: IngredientMetric;
  rank: number;
}) {
  const isOver = item.varianceAud > 0;

  return (
    <div className="grid gap-3 rounded-[1.15rem] border border-border/55 bg-background/40 px-4 py-3.5 md:grid-cols-[minmax(0,1fr)_auto_auto_auto] md:items-center">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[0.7rem] font-semibold text-primary">
          {rank}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {item.ingredientName}
          </p>
          <p className="text-xs text-muted-foreground">
            {formatAud(item.currentPriceAP)}/{item.baseUnit.toLowerCase()}
          </p>
        </div>
      </div>
      <div className="text-sm md:text-right">
        <p className="metric-label">Actual</p>
        <p className="font-semibold text-foreground">
          {formatAud(item.costActualAud)}
        </p>
      </div>
      <div className="text-sm md:text-right">
        <p className="metric-label">Expected</p>
        <p className="font-medium text-muted-foreground">
          {formatAud(item.costTheoreticalAud)}
        </p>
      </div>
      <div className="text-sm md:text-right">
        <p className="metric-label">Variance</p>
        <p
          className={cn(
            "font-semibold",
            isOver
              ? "text-(--tone-warning-foreground)"
              : "text-(--tone-success-foreground)",
          )}
        >
          {isOver ? "+" : ""}
          {formatAud(item.varianceAud)}
        </p>
      </div>
    </div>
  );
}

function UsageSignalRow({ item }: { item: IngredientMetric }) {
  const driftRatio = item.differenceAP / item.theoreticalConsumptionAP;
  const unit = item.baseUnit.toLowerCase();

  return (
    <div className="rounded-[1.15rem] border border-border/55 bg-background/40 px-4 py-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            {item.ingredientName}
          </p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Expected {item.theoreticalConsumptionAP.toFixed(2)} {unit} and
            running +{item.differenceAP.toFixed(2)} {unit}.
          </p>
        </div>
        <div className="shrink-0 text-right">
          <Badge
            variant="outline"
            className="rounded-full border-(--tone-danger-border) bg-(--tone-danger-bg)/35 px-2.5 py-1 text-[0.68rem] text-(--tone-danger-foreground)"
          >
            +{formatPct(driftRatio * 100)}
          </Badge>
          <p className="mt-2 text-xs text-muted-foreground">
            {formatAud(item.varianceAud)} over
          </p>
        </div>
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
  const barWidth = clampPercent(
    (item.theoreticalConsumptionAP / maxExpected) * 100,
  );
  const unit = item.baseUnit.toLowerCase();

  return (
    <div className="rounded-[1.15rem] border border-border/55 bg-background/40 px-4 py-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary/80 text-[0.7rem] font-semibold text-muted-foreground">
            {rank}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">
              {item.ingredientName}
            </p>
            <p className="text-xs text-muted-foreground">
              {item.theoreticalConsumptionAP.toFixed(2)} {unit} expected
            </p>
          </div>
        </div>
        <p className="text-sm font-semibold text-foreground">
          {formatAud(item.costActualAud)}
        </p>
      </div>
      <div className="mt-3 profit-bar">
        <div className="profit-bar-fill" style={{ width: `${barWidth}%` }} />
      </div>
    </div>
  );
}

export function ChefPanel({ metrics, narrativeChef }: ChefPanelProps) {
  const sortedWasteFlags = [...metrics.wasteFlags].sort(
    (a, b) => b.estimatedWasteAud - a.estimatedWasteAud,
  );
  const sortedMarginDrops = [...metrics.topMarginDrops].sort(
    (a, b) => b.weeklyImpactAud - a.weeklyImpactAud,
  );
  const topCostDrivers = [...metrics.ingredientBreakdown]
    .sort((a, b) => b.costActualAud - a.costActualAud)
    .slice(0, 6);
  const usageSignals = [...metrics.ingredientBreakdown]
    .filter(
      (item) => item.differenceAP > 0 && item.theoreticalConsumptionAP > 0,
    )
    .sort(
      (a, b) =>
        b.differenceAP / b.theoreticalConsumptionAP -
        a.differenceAP / a.theoreticalConsumptionAP,
    )
    .slice(0, 6);
  const mostExpectedUsage = [...metrics.ingredientBreakdown]
    .sort((a, b) => b.theoreticalConsumptionAP - a.theoreticalConsumptionAP)
    .slice(0, 8);
  const maxExpected = mostExpectedUsage[0]?.theoreticalConsumptionAP ?? 1;
  const actions = metrics.suggestedChefActions.slice(0, 3);

  return (
    <div className="flex flex-col gap-5">
      <ReportPanel
        title="Kitchen focus this week"
        description="The clearest prep and control priorities generated from this week's kitchen signals."
        icon={TrendingUp}
        tone="default"
      >
        {actions.length > 0 ? (
          <div className="flex flex-col gap-3">
            {actions.map((action, index) => (
              <div
                key={action}
                className="rounded-[1.15rem] border border-border/55 bg-background/40 px-4 py-4"
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[0.7rem] font-semibold text-primary">
                    {index + 1}
                  </span>
                  <p className="text-sm leading-6 text-foreground">{action}</p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <HealthyState
            icon={CheckCircle2}
            title="No urgent kitchen actions flagged"
            description="Current operations appear on track based on the available weekly evidence."
          />
        )}
      </ReportPanel>

      <div className="grid gap-5 xl:grid-cols-2">
        <ReportPanel
          title="Waste alerts"
          description={
            sortedWasteFlags.length > 0
              ? "Waste and over-purchase signals ranked by current cost exposure."
              : "No material waste signal crossed the current thresholds."
          }
          icon={sortedWasteFlags.length > 0 ? Sprout : CheckCircle2}
          tone={sortedWasteFlags.length > 0 ? "warning" : "success"}
        >
          {sortedWasteFlags.length > 0 ? (
            <div className="flex flex-col gap-3">
              {sortedWasteFlags.map((flag) => (
                <WasteFlagRow key={flag.ingredientId} flag={flag} />
              ))}
            </div>
          ) : (
            <HealthyState
              icon={CheckCircle2}
              title="Waste is contained"
              description="All ingredients stayed within recipe expectation this week."
            />
          )}
        </ReportPanel>

        <ReportPanel
          title="Price movements"
          description={
            sortedMarginDrops.length > 0
              ? "Supplier price changes already moving kitchen margin."
              : "No supplier price movements were detected in the active data."
          }
          icon={sortedMarginDrops.length > 0 ? AlertTriangle : CheckCircle2}
          tone={sortedMarginDrops.length > 0 ? "warning" : "success"}
        >
          {sortedMarginDrops.length > 0 ? (
            <div className="flex flex-col gap-3">
              {sortedMarginDrops.map((drop) => (
                <MarginDropRow key={drop.ingredientId} drop={drop} />
              ))}
            </div>
          ) : (
            <HealthyState
              icon={CheckCircle2}
              title="Supplier pricing held stable"
              description="No price movement large enough to affect margin was detected."
            />
          )}
        </ReportPanel>
      </div>

      <ReportPanel
        title="Top cost drivers"
        description="The six ingredients carrying the heaviest actual cost this week."
        icon={CircleDollarSign}
        tone="default"
      >
        {topCostDrivers.length > 0 ? (
          <div className="flex flex-col gap-3">
            {topCostDrivers.map((item, index) => (
              <CostDriverRow
                key={item.ingredientId}
                item={item}
                rank={index + 1}
              />
            ))}
          </div>
        ) : (
          <HealthyState
            icon={CheckCircle2}
            title="No cost data available"
            description="The report does not contain ingredient-level cost breakdown for this period."
          />
        )}
      </ReportPanel>

      <ReportPanel
        title="Usage versus recipe signals"
        description={
          usageSignals.length > 0
            ? "Ingredients running above recipe expectation, ranked by drift."
            : "No ingredients are trending above expected recipe usage."
        }
        icon={usageSignals.length > 0 ? TrendingDown : CheckCircle2}
        tone={usageSignals.length > 0 ? "danger" : "success"}
      >
        {usageSignals.length > 0 ? (
          <div className="flex flex-col gap-3">
            {usageSignals.map((item) => (
              <UsageSignalRow key={item.ingredientId} item={item} />
            ))}
          </div>
        ) : (
          <HealthyState
            icon={CheckCircle2}
            title="Recipe usage is aligned"
            description="No ingredient is materially above the recipe-expected draw."
          />
        )}
      </ReportPanel>

      <ReportPanel
        title="Highest expected usage"
        description="Where the recipe model expects the most draw this week."
        icon={BarChart3}
        tone="muted"
      >
        {mostExpectedUsage.length > 0 ? (
          <div className="flex flex-col gap-3">
            {mostExpectedUsage.map((item, index) => (
              <ConsumptionRow
                key={item.ingredientId}
                item={item}
                rank={index + 1}
                maxExpected={maxExpected}
              />
            ))}
          </div>
        ) : (
          <HealthyState
            icon={CheckCircle2}
            title="No usage data available"
            description="There is no ingredient consumption data for the current reporting period."
          />
        )}
      </ReportPanel>

      <ReportPanel
        title="Chef briefing"
        description="One short run sheet for prep, portioning and cost control."
        icon={ChefHat}
        tone="muted"
        action={
          <Badge
            variant="outline"
            className="rounded-full border-border/55 bg-background/40 px-2.5 py-1 text-[0.68rem]"
          >
            Kitchen
          </Badge>
        }
      >
        {narrativeChef ? (
          <div className="flex flex-col gap-3">
            {narrativeChef
              .split(/\n\n+/)
              .filter(Boolean)
              .map((paragraph, index) => (
                <p
                  key={paragraph}
                  className={cn(
                    "leading-relaxed",
                    index === 0
                      ? "text-[0.95rem] font-medium tracking-[-0.01em] text-foreground"
                      : "text-sm text-muted-foreground",
                  )}
                >
                  {paragraph}
                </p>
              ))}
          </div>
        ) : (
          <HealthyState
            icon={ChefHat}
            title="No briefing available"
            description="The narrative engine did not return kitchen guidance for this report."
          />
        )}
      </ReportPanel>
    </div>
  );
}
