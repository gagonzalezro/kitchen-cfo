import { Info, TrendingDown, TrendingUp } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { getTooltip } from "@/lib/glossary";

export type MetricTrend = {
  /** Change value to display (e.g. "+2.1%" or "-$340") */
  label: string;
  /** "up" = positive movement, "down" = negative movement */
  direction: "up" | "down";
  /** Which direction is good? Default: "up" is good (green) */
  positiveDirection?: "up" | "down";
};

export type MetricHealth = "healthy" | "watch" | "critical" | "neutral";

const HEALTH_BORDER: Record<MetricHealth, string> = {
  healthy: "border-l-[var(--success)]",
  watch: "border-l-[var(--warning)]",
  critical: "border-l-[var(--danger)]",
  neutral: "",
};

type MetricCardProps = {
  label: string;
  value?: React.ReactNode;
  description: string;
  emphasis?: "default" | "primary" | "secondary";
  trend?: MetricTrend;
  /** Health indicator — colored left border. Omit for no indicator. */
  health?: MetricHealth;
  /** Override tooltip text. Falls back to glossary lookup by label. */
  tooltip?: string;
  unavailable?: {
    reason: string;
    nextAction?: string;
  };
};

export function MetricCard({
  label,
  value,
  description,
  emphasis = "default",
  trend,
  health,
  tooltip,
  unavailable,
}: MetricCardProps) {
  const trendIsGood = trend
    ? trend.direction === (trend.positiveDirection ?? "up")
    : null;

  const tipText = tooltip ?? getTooltip(label);

  return (
    <Card
      className={cn(
        "rounded-3xl border-border bg-card shadow-[var(--shadow-soft)]",
        emphasis === "primary" && "border-border bg-card",
        emphasis === "secondary" && "bg-muted/35",
        health && "border-l-2",
        health && HEALTH_BORDER[health],
      )}
    >
      <CardHeader className="gap-0 px-5 pb-0 pt-4">
        <CardDescription className="flex items-center gap-1.5 text-xs font-semibold uppercase text-muted-foreground">
          <span>{label}</span>
          {tipText && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="inline-flex rounded-full text-muted-foreground transition-colors hover:text-foreground"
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
        </CardDescription>
      </CardHeader>
      <CardContent className="px-5 pb-4 pt-2">
        <div className="flex items-end justify-between gap-2">
          <div
            className={cn(
              "leading-none text-[var(--brand-primary)]",
              unavailable && "text-muted-foreground",
              emphasis === "primary"
                ? "text-3xl font-semibold"
                : emphasis === "secondary"
                  ? "text-lg font-medium"
                  : "text-2xl font-semibold",
            )}
          >
            {unavailable ? "Not available" : value}
          </div>
          {trend && !unavailable && (
            <div
              className={cn(
                "flex shrink-0 items-center gap-1 pb-0.5 text-xs font-semibold",
                trendIsGood ? "text-[var(--success)]" : "text-[var(--danger)]",
              )}
            >
              {trend.direction === "up" ? (
                <TrendingUp className="size-3.5" />
              ) : (
                <TrendingDown className="size-3.5" />
              )}
              <span>{trend.label}</span>
            </div>
          )}
        </div>
        <p className="mt-1 text-xs leading-5 text-muted-foreground">
          {unavailable ? unavailable.reason : description}
        </p>
        {unavailable?.nextAction ? (
          <p className="mt-2 text-xs font-medium leading-5 text-foreground">
            {unavailable.nextAction}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
