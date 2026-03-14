import {
  AlertTriangle,
  CircleDollarSign,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { formatAud, formatPct } from "@/lib/format";
import type { WeeklyMetricsJSON } from "@/domain/types";

type Props = {
  metrics: Pick<
    WeeklyMetricsJSON,
    | "salesTotal"
    | "foodCostRealPct"
    | "foodCostTargetPct"
    | "varianceAud"
    | "varianceDirection"
    | "potentialSavingsAud"
    | "salesDaysCount"
  >;
};

function formatRoundedAud(value: number) {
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
  badgeTone,
  featured,
}: {
  label: string;
  value: string;
  description: string;
  icon: React.ElementType;
  tone?: "default" | "warning" | "success" | "danger";
  badge?: string;
  badgeTone?: "warning" | "success" | "danger" | "default";
  featured?: boolean;
}) {
  const iconClass = cn(
    "flex size-10 items-center justify-center rounded-full",
    tone === "warning" && "bg-(--tone-warning-bg) text-(--tone-warning-foreground)",
    tone === "danger" && "bg-(--tone-danger-bg) text-(--tone-danger-foreground)",
    tone === "success" && "bg-(--tone-success-bg) text-(--tone-success-foreground)",
    tone === "default" && "bg-secondary text-primary"
  );

  const badgeVariant =
    badgeTone === "danger"
      ? ("destructive" as const)
      : badgeTone === "warning"
        ? ("secondary" as const)
        : badgeTone === "success"
          ? ("default" as const)
          : ("outline" as const);

  return (
    <article
      className={cn(
        "relative overflow-hidden flex flex-col justify-between gap-6 rounded-xl border p-6",
        tone === "danger" ? "border-(--tone-danger-border) bg-(--tone-danger-bg)/40 shadow-sm" : 
        tone === "warning" ? "border-(--tone-warning-border) bg-(--tone-warning-bg)/40 shadow-sm" :
        tone === "success" ? "border-(--tone-success-border) bg-(--tone-success-bg)/30" :
        "border-border bg-card shadow-sm"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <p className="text-[0.62rem] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              {label}
            </p>
            {badge ? <Badge variant={badgeVariant} className="h-5 text-[0.62rem] px-1.5">{badge}</Badge> : null}
          </div>
          <p
            className={cn(
              "font-semibold tracking-[-0.04em]",
              featured ? "text-4xl" : "text-3xl",
              tone === "danger" && "text-(--tone-danger-foreground)",
              tone === "warning" && "text-(--tone-warning-foreground)",
              tone === "success" && "text-(--tone-success-foreground)",
              tone === "default" && "text-foreground"
            )}
          >
            {value}
          </p>
        </div>
        <div className={iconClass}>
          <Icon className="size-4" />
        </div>
      </div>
      <div>
        <p className={cn(
          "text-sm font-medium",
          tone === "danger" ? "text-(--tone-danger-foreground)/80" : 
          "text-muted-foreground"
        )}>{description}</p>
      </div>
    </article>
  );
}

export function ReportKpiGrid({ metrics }: Props) {
  const isOver = metrics.varianceDirection === "OVER";
  const isUnder = metrics.varianceDirection === "UNDER";
  const isFcOver = metrics.foodCostRealPct > metrics.foodCostTargetPct;
  const fcDelta = Math.abs(metrics.foodCostRealPct - metrics.foodCostTargetPct);

  const marginLeakLabel = isOver ? "Margin Leak" : "Execution Efficiency";
  const marginLeakValue = isOver
    ? formatRoundedAud(metrics.varianceAud)
    : formatRoundedAud(Math.abs(metrics.varianceAud));
  const marginLeakDescription = isOver
    ? `${formatAud(metrics.varianceAud)} above theoretical cost limit`
    : isUnder
      ? `${formatAud(Math.abs(metrics.varianceAud))} under limit — optimized week`
      : "Operations matched theoretical plan exactly";
  const marginLeakBadge = isOver ? "Immediate Fix" : isUnder ? "Beat Target" : "On Plan";
  const marginLeakTone = isOver ? "danger" : isUnder ? "success" : ("success" as const);
  const marginLeakIcon = isOver ? TrendingDown : ShieldCheck;

  return (
    <section className="grid gap-4 lg:grid-cols-4">
      <KpiCard
        label="Sales"
        value={formatRoundedAud(metrics.salesTotal)}
        description={`${metrics.salesDaysCount} sales days captured`}
        icon={CircleDollarSign}
        tone="default"
        badge="Weekly revenue"
        badgeTone="default"
      />
      <KpiCard
        label="Food Cost"
        value={formatPct(metrics.foodCostRealPct)}
        description={`${isFcOver ? "+" : "–"}${formatPct(fcDelta)} vs target ${formatPct(metrics.foodCostTargetPct)}`}
        icon={isFcOver ? AlertTriangle : ShieldCheck}
        tone={isFcOver ? "warning" : "success"}
        badge={`Target ${formatPct(metrics.foodCostTargetPct)}`}
        badgeTone={isFcOver ? "warning" : "success"}
      />
      <KpiCard
        label={marginLeakLabel}
        value={marginLeakValue}
        description={marginLeakDescription}
        icon={marginLeakIcon}
        tone={marginLeakTone}
        badge={marginLeakBadge}
        badgeTone={isOver ? "danger" : isUnder ? "success" : "default"}
      />
      <KpiCard
        label="Recoverable Profit"
        value={formatRoundedAud(metrics.potentialSavingsAud)}
        description={metrics.potentialSavingsAud > 0 ? "Tighten current leaks to capture this margin" : "All identified margin has been captured"}
        icon={TrendingUp}
        tone={metrics.potentialSavingsAud > 0 ? "warning" : "success"}
        badge={metrics.potentialSavingsAud > 0 ? "Opportunity" : "Captured"}
        badgeTone={metrics.potentialSavingsAud > 0 ? "warning" : "success"}
        featured
      />
    </section>
  );
}
