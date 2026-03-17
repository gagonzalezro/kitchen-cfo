// src/components/reports/report-trend-cards.tsx
// Renders structured Insight[] as editorial cards in the report detail page.
// Server component — no "use client" needed.

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  Flame,
  Layers,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import type { Insight, InsightSeverity, InsightType } from "@/domain/insights/types";

const ICON_MAP: Partial<Record<InsightType, LucideIcon>> = {
  price_spike: ArrowUp,
  usage_anomaly: Flame,
  compound_issue: Layers,
  cost_target_breach: AlertTriangle,
  coverage_gap: BarChart3,
  efficiency_win: CheckCircle2,
  positive_trend: TrendingUp,
  wow_revenue: BarChart3,
  wow_fc_trend: TrendingUp,
  wow_variance_trend: TrendingDown,
  ingredient_price_drift: ArrowDown,
  multi_week_fc_trend: TrendingUp,
  multi_week_price_drift: TrendingUp,
  variance_summary: BarChart3,
};

const SEVERITY_STYLES: Record<
  InsightSeverity,
  { card: string; icon: string; badge: string }
> = {
  critical: {
    card: "border-(--tone-danger-border) bg-(--tone-danger-bg)/18",
    icon: "bg-(--tone-danger-bg) text-(--tone-danger-foreground)",
    badge: "border-(--tone-danger-border) bg-(--tone-danger-bg)/40 text-(--tone-danger-foreground)",
  },
  notable: {
    card: "border-(--tone-warning-border) bg-(--tone-warning-bg)/16",
    icon: "bg-(--tone-warning-bg) text-(--tone-warning-foreground)",
    badge: "border-(--tone-warning-border) bg-(--tone-warning-bg)/40 text-(--tone-warning-foreground)",
  },
  informational: {
    card: "border-border/50 bg-card/30",
    icon: "bg-background/50 text-muted-foreground",
    badge: "border-border/55 bg-background/40 text-muted-foreground",
  },
};

const SEVERITY_LABELS: Record<InsightSeverity, string> = {
  critical: "Critical",
  notable: "Notable",
  informational: "Signal",
};

type Props = {
  insights: Insight[];
};

export function ReportTrendCards({ insights }: Props) {
  const visible = insights.filter(
    (insight) => insight.type !== "variance_summary" && insight.type !== "positive_trend",
  );

  if (visible.length === 0) return null;

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {visible.map((insight, index) => {
        const Icon = ICON_MAP[insight.type] ?? BarChart3;
        const style = SEVERITY_STYLES[insight.severity];
        const featured = insight.severity === "critical" && index === 0;

        return (
          <Card
            key={`${insight.type}-${insight.ingredientId ?? index}`}
            className={cn(
              "report-card gap-0 overflow-hidden shadow-none",
              style.card,
              featured && "xl:col-span-2"
            )}
          >
            <CardHeader className="gap-4 border-b border-border/35 px-6 py-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Badge
                  variant="outline"
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[0.68rem]",
                    style.badge
                  )}
                >
                  {SEVERITY_LABELS[insight.severity]}
                </Badge>
                <p className="text-[0.68rem] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  System signal {String(index + 1).padStart(2, "0")}
                </p>
              </div>

              <div className="flex items-start gap-4">
                <div
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-2xl",
                    style.icon
                  )}
                >
                  <Icon className="size-4" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="text-lg tracking-[-0.03em] text-foreground">
                    {insight.headline}
                  </CardTitle>
                  <CardDescription className="mt-2 max-w-none text-sm leading-6">
                    {insight.explanation}
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="px-6 py-5">
              <div className="flex flex-col gap-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[1.15rem] border border-border/50 bg-background/35 px-4 py-3.5">
                    <p className="metric-label">Signal type</p>
                    <p className="mt-2 text-sm leading-6 text-foreground">
                      {insight.type.replaceAll("_", " ")}
                    </p>
                  </div>
                  <div className="rounded-[1.15rem] border border-border/50 bg-background/35 px-4 py-3.5">
                    <p className="metric-label">Response mode</p>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      {insight.severity === "critical"
                        ? "Act immediately on the highlighted issue."
                        : insight.severity === "notable"
                          ? "Review this shift before the next operating cycle."
                          : "Keep this in view as supporting context."}
                    </p>
                  </div>
                </div>

                {insight.actionable ? (
                  <>
                    <Separator className="bg-border/40" />
                    <div className="rounded-[1.15rem] border border-border/50 bg-background/28 px-4 py-4">
                      <p className="metric-label">Suggested response</p>
                      <p className="mt-2 text-sm leading-6 text-foreground/82">
                        {insight.actionable}
                      </p>
                    </div>
                  </>
                ) : null}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
