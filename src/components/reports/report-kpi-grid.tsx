import {
  AlertTriangle,
  CheckCircle2,
  CircleDollarSign,
  Info,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { formatAud, formatPct } from "@/lib/format";
import { getTooltip } from "@/lib/glossary";
import type { WeeklyMetricsJSON } from "@/domain/types";

type Props = {
  metrics: Pick<
    WeeklyMetricsJSON,
    | "salesTotal"
    | "foodCostRealPct"
    | "foodCostTargetPct"
    | "varianceAud"
    | "varianceDirection"
    | "recoverableMarginAud"
    | "potentialSavingsAud"
    | "salesDaysCount"
    | "wowSalesChangePct"
    | "wowFoodCostPtChange"
  >;
};

function formatRoundedAud(value: number | null | undefined) {
  if (value == null || Number.isNaN(value)) return "n/a";
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    maximumFractionDigits: 0,
  }).format(Math.abs(value));
}

function KpiCard({
  label,
  value,
  description,
  icon: Icon,
  tone = "default",
  badge,
  emphasis = "default",
  className,
}: {
  label: string;
  value: string;
  description: string;
  icon: React.ElementType;
  tone?: "default" | "warning" | "success" | "danger";
  badge?: string;
  emphasis?: "default" | "primary" | "secondary";
  className?: string;
}) {
  const tipText = getTooltip(label);

  return (
    <article
      className={cn(
        "report-card flex h-full flex-col gap-5 px-6 py-6",
        emphasis === "primary" && "bg-card/30",
        emphasis === "secondary" && "border-border/38 bg-card/22",
        tone === "danger" &&
          "border-(--tone-danger-border) bg-(--tone-danger-bg)/20",
        tone === "warning" &&
          "border-(--tone-warning-border) bg-(--tone-warning-bg)/18",
        tone === "success" &&
          "border-(--tone-success-border) bg-(--tone-success-bg)/16",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="metric-label flex items-center gap-1.5">
              {label}
              {tipText && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="inline-flex rounded-full text-muted-foreground/40 transition-colors hover:text-muted-foreground"
                      aria-label={`What is ${label}?`}
                    >
                      <Info className="size-3" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="max-w-60 text-left text-xs leading-5">
                    {tipText}
                  </TooltipContent>
                </Tooltip>
              )}
            </p>
            {badge ? (
              <Badge
                variant="outline"
                className="rounded-full border-border/55 bg-background/40 px-2.5 py-1 text-[0.68rem]"
              >
                {badge}
              </Badge>
            ) : null}
          </div>
          <p
            className={cn(
              "mt-3 font-semibold tracking-[-0.05em] text-foreground",
              emphasis === "primary"
                ? "text-[2.6rem]"
                : emphasis === "secondary"
                  ? "text-[1.7rem]"
                  : "text-[2rem]",
            )}
          >
            {value}
          </p>
        </div>

        <div
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-2xl",
            tone === "danger" &&
              "bg-(--tone-danger-bg) text-(--tone-danger-foreground)",
            tone === "warning" &&
              "bg-(--tone-warning-bg) text-(--tone-warning-foreground)",
            tone === "success" &&
              "bg-(--tone-success-bg) text-(--tone-success-foreground)",
            tone === "default" && "bg-background/50 text-primary",
          )}
        >
          <Icon className="size-4" />
        </div>
      </div>

      <p
        className={cn(
          "text-sm leading-6",
          tone === "danger"
            ? "text-(--tone-danger-foreground)/82"
            : "text-muted-foreground",
        )}
      >
        {description}
      </p>
    </article>
  );
}

function wowLabel(change: number | undefined | null, unit: "%" | "pp"): string | undefined {
  if (change == null || Math.abs(change) < 0.5) return undefined;
  const sign = change > 0 ? "+" : "";
  // Cap display at ±999 to avoid absurd numbers when prior week had minimal data
  const capped = Math.min(Math.abs(change), 999);
  const display = change < 0 ? -capped : capped;
  const suffix = Math.abs(change) > 999 ? "+" : "";
  const val = unit === "pp"
    ? `${sign}${display.toFixed(1)}${suffix}pp`
    : `${sign}${display.toFixed(1)}${suffix}%`;
  return `${val} vs prior`;
}

const WOW_UNAVAILABLE_COPY =
  "Week-over-week comparison is not available because last week has fewer than 3 sales days.";

export function ReportKpiGrid({ metrics }: Props) {
  const isOver = metrics.varianceDirection === "OVER";
  const isUnder = metrics.varianceDirection === "UNDER";
  const isFcOver = metrics.foodCostRealPct > metrics.foodCostTargetPct;
  const fcDelta = Math.abs(metrics.foodCostRealPct - metrics.foodCostTargetPct);

  const salesWow = wowLabel(metrics.wowSalesChangePct, "%");
  const fcWow = wowLabel(metrics.wowFoodCostPtChange, "pp");
  const recoverableMarginAud = metrics.recoverableMarginAud ?? metrics.potentialSavingsAud;

  const marginLeakLabel = isOver ? "Margin leak" : "Execution efficiency";
  const varianceIsNull = metrics.varianceAud == null;
  const marginLeakValue = varianceIsNull
    ? "n/a"
    : isOver
      ? formatRoundedAud(metrics.varianceAud)
      : formatRoundedAud(Math.abs(metrics.varianceAud ?? 0));
  const marginLeakDescription = varianceIsNull
    ? "Baseline unavailable — theoretical cost could not be calculated this week."
    : isOver
      ? `${formatAud(metrics.varianceAud)} above theoretical cost limit`
      : isUnder
        ? `${formatAud(metrics.varianceAud != null ? Math.abs(metrics.varianceAud) : null)} under limit this week`
        : "Operations matched the theoretical plan exactly";
  const marginLeakBadge = isOver
    ? "Needs action"
    : isUnder
      ? "Ahead of plan"
      : "On plan";
  const marginLeakTone = isOver
    ? "danger"
    : isUnder
      ? "success"
      : ("success" as const);
  const marginLeakIcon = isOver ? TrendingDown : ShieldCheck;

  return (
    <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-12">
      <KpiCard
        label="Sales"
        value={formatRoundedAud(metrics.salesTotal)}
        description={salesWow
          ? `${metrics.salesDaysCount} sales days. ${salesWow}.`
          : `${metrics.salesDaysCount} sales days captured. ${WOW_UNAVAILABLE_COPY}`}
        icon={CircleDollarSign}
        badge="Weekly revenue"
        emphasis="secondary"
        className="xl:col-span-2"
      />
      <KpiCard
        label="Food cost"
        value={formatPct(metrics.foodCostRealPct)}
        description={fcWow
          ? `${isFcOver ? "+" : "−"}${formatPct(fcDelta)} vs target ${formatPct(metrics.foodCostTargetPct)}. ${fcWow}.`
          : `${isFcOver ? "+" : "−"}${formatPct(fcDelta)} versus target ${formatPct(metrics.foodCostTargetPct)}. ${WOW_UNAVAILABLE_COPY}`}
        icon={isFcOver ? AlertTriangle : ShieldCheck}
        tone={isFcOver ? "warning" : "success"}
        badge={`Target ${formatPct(metrics.foodCostTargetPct)}`}
        emphasis="primary"
        className="xl:col-span-4"
      />
      <KpiCard
        label={marginLeakLabel}
        value={marginLeakValue}
        description={marginLeakDescription}
        icon={marginLeakIcon}
        tone={marginLeakTone}
        badge={marginLeakBadge}
        className="xl:col-span-3"
      />
      <KpiCard
        label="Recoverable profit"
        value={
          recoverableMarginAud > 0
            ? formatRoundedAud(recoverableMarginAud)
            : "No leaks"
        }
        description={
          recoverableMarginAud > 0
            ? `${formatAud(recoverableMarginAud)} recoverable this week if the top actions land.`
            : "No margin leaks detected — current operations are within plan."
        }
        icon={recoverableMarginAud > 0 ? TrendingUp : CheckCircle2}
        tone={recoverableMarginAud > 0 ? "warning" : "success"}
        badge={recoverableMarginAud > 0 ? "Opportunity" : "On track"}
        emphasis={recoverableMarginAud > 0 ? "primary" : "secondary"}
        className="xl:col-span-3"
      />
    </section>
  );
}
