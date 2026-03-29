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
  healthy: "border-l-emerald-500/50",
  watch: "border-l-amber-500/50",
  critical: "border-l-red-500/50",
  neutral: "",
};

type MetricCardProps = {
  label: string;
  value: React.ReactNode;
  description: string;
  emphasis?: "default" | "primary" | "secondary";
  trend?: MetricTrend;
  /** Health indicator — colored left border. Omit for no indicator. */
  health?: MetricHealth;
  /** Override tooltip text. Falls back to glossary lookup by label. */
  tooltip?: string;
};

export function MetricCard({
  label,
  value,
  description,
  emphasis = "default",
  trend,
  health,
  tooltip,
}: MetricCardProps) {
  const trendIsGood = trend
    ? trend.direction === (trend.positiveDirection ?? "up")
    : null;

  const tipText = tooltip ?? getTooltip(label);

  return (
    <Card
      className={cn(
        "rounded-xl border-border/40 bg-card/50 shadow-none backdrop-blur-sm",
        emphasis === "primary" && "border-border/55 bg-card/65",
        emphasis === "secondary" && "border-border/30 bg-card/30",
        health && "border-l-2",
        health && HEALTH_BORDER[health],
      )}
    >
      <CardHeader className="gap-0 px-4 pb-0 pt-3.5">
        <CardDescription className="flex items-center gap-1.5 text-[0.65rem] font-medium uppercase tracking-[0.14em] text-muted-foreground/80">
          <span>{label}</span>
          {tipText && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  className="inline-flex rounded-full text-muted-foreground/50 transition-colors hover:text-muted-foreground"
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
      <CardContent className="px-4 pb-3.5 pt-2">
        <div className="flex items-end justify-between gap-2">
          <div
            className={cn(
              "leading-none tracking-[-0.04em] text-foreground",
              emphasis === "primary"
                ? "text-3xl font-semibold"
                : emphasis === "secondary"
                  ? "text-lg font-medium"
                  : "text-2xl font-semibold",
            )}
          >
            {value}
          </div>
          {trend && (
            <div
              className={cn(
                "flex shrink-0 items-center gap-1 pb-0.5 text-xs font-medium",
                trendIsGood ? "text-emerald-400" : "text-red-400",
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
          {description}
        </p>
      </CardContent>
    </Card>
  );
}
