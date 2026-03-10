import { AlertTriangle, CheckCircle2, Sprout, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatAud, formatKg, formatPct } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { WeeklyMetricsJSON } from "@/domain/types";

type Props = {
  metrics: Pick<
    WeeklyMetricsJSON,
    | "topMarginDrops"
    | "wasteFlags"
    | "wins"
    | "suggestedChefActions"
    | "dciReasons"
    | "dciSalesCoverage"
    | "dciPurchaseCoverage"
    | "recipeCoveragePct"
  >;
};

function clampPercent(value: number) {
  return Math.max(8, Math.min(100, Math.round(value)));
}

function HealthyState({ icon: Icon, title, description }: { icon: React.ElementType; title: string; description: string }) {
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

export function ReportInsightLists({ metrics }: Props) {
  const topMarginDrop = metrics.topMarginDrops[0];
  const primaryWaste = metrics.wasteFlags[0];
  const wins = metrics.wins.slice(0, 3);
  const actions =
    metrics.suggestedChefActions.length > 0
      ? metrics.suggestedChefActions.slice(0, 3)
      : [
          topMarginDrop ? `Review ${topMarginDrop.ingredientName} supplier pricing — ${formatAud(topMarginDrop.weeklyImpactAud)} at stake.` : null,
          primaryWaste ? `Tighten ${primaryWaste.ingredientName} prep and portion control.` : null,
          "Protect the current profit drivers in next week's prep plan.",
        ].filter(Boolean) as string[];

  return (
    <section className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(18rem,0.8fr)]">
      {/* Biggest Margin Leak */}
      <article className={cn("flex flex-col gap-6 rounded-xl border p-6 shadow-sm", topMarginDrop ? "bg-card border-border" : "bg-card/30 border-dashed border-border/80")}>
        <div className="flex items-center gap-3">
          <div className={cn("flex size-8 items-center justify-center rounded-lg", topMarginDrop ? "bg-(--tone-warning-bg) text-(--tone-warning-foreground)" : "bg-(--tone-success-bg) text-(--tone-success-foreground)")}>
            {topMarginDrop ? <AlertTriangle className="size-4" /> : <CheckCircle2 className="size-4" />}
          </div>
          <div>
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
              {topMarginDrop ? "Biggest Margin Leak" : "Margin Optimization"}
            </h3>
            <p className="text-[0.68rem] text-muted-foreground">
              {topMarginDrop ? "Strongest profitability drag detected this week." : "Pricing and margins held stable this week."}
            </p>
          </div>
        </div>

        {topMarginDrop ? (
          <div className="flex flex-col gap-5">
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
              <div className="flex flex-col gap-2">
                <p className="text-xl font-semibold tracking-[-0.03em] text-foreground">
                  {topMarginDrop.ingredientName}
                </p>
                <div className="flex flex-col gap-1 text-sm text-muted-foreground">
                  <p>
                    Expected:{" "}
                    <span className="font-semibold text-foreground">
                      {formatAud(topMarginDrop.priceAPPrevious)}
                    </span>
                    {" "}→ Actual:{" "}
                    <span className="font-semibold text-foreground">
                      {formatAud(topMarginDrop.priceAPCurrent)}
                    </span>
                  </p>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-[0.9rem] border border-border/80 bg-secondary/50 p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    Previous margin
                  </p>
                  <p className="mt-2 text-xl font-semibold tracking-[-0.03em] text-foreground">
                    {formatPct(topMarginDrop.marginPrevPct)}
                  </p>
                </div>
                <div className="rounded-[0.9rem] border border-(--tone-warning-border) bg-(--tone-warning-bg) p-5">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-(--tone-warning-foreground)">
                    Weekly leak
                  </p>
                  <p className="mt-2 text-xl font-semibold tracking-[-0.03em] text-(--tone-warning-foreground)">
                    {formatAud(topMarginDrop.weeklyImpactAud)}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <div className="profit-bar">
                <div
                  className="profit-bar-fill"
                  style={{ width: `${clampPercent(Math.abs(topMarginDrop.priceChangePct))}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
                <span>Price movement {formatPct(topMarginDrop.priceChangePct)}</span>
                <span>Current margin {formatPct(topMarginDrop.marginCurrPct)}</span>
              </div>
            </div>
          </div>
        ) : (
          <HealthyState
            icon={CheckCircle2}
            title="No margin leak detected"
            description="The engine found no dominant pricing drag for this reporting week."
          />
        )}
      </article>

      {/* Right column: Waste + Actions */}
      <div className="flex flex-col gap-5">
        <article className={cn("flex flex-col gap-5 rounded-xl border p-6 shadow-sm", primaryWaste ? "bg-card border-border" : "bg-card/30 border-dashed border-border/80")}>
          <div className="flex items-center gap-3">
            <div className={cn("flex size-8 items-center justify-center rounded-lg", primaryWaste ? "bg-(--tone-warning-bg) text-(--tone-warning-foreground)" : "bg-(--tone-success-bg) text-(--tone-success-foreground)")}>
              {primaryWaste ? <Sprout className="size-4" /> : <CheckCircle2 className="size-4" />}
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Waste Operations
              </h3>
              <p className="text-[0.68rem] text-muted-foreground">
                {primaryWaste ? "Most relevant over-purchase or waste pattern." : "No significant waste signals flagged."}
              </p>
            </div>
          </div>

          {primaryWaste ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-base font-semibold tracking-[-0.02em] text-foreground">
                    {primaryWaste.ingredientName}
                  </p>
                  <p className="mt-0.5 text-sm font-semibold text-(--tone-warning-foreground)">
                    {formatAud(primaryWaste.estimatedWasteAud)} estimated loss
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatKg(primaryWaste.differenceKg)} above recipe expectation
                  </p>
                </div>
                <Badge variant="secondary">{formatPct(primaryWaste.wastePct)}</Badge>
              </div>
              <div className="profit-bar">
                <div
                  className="profit-bar-fill"
                  style={{ width: `${clampPercent(primaryWaste.wastePct)}%` }}
                />
              </div>
            </div>
          ) : (
            <HealthyState
              icon={CheckCircle2}
              title="No waste signal"
              description="Waste stayed within thresholds for this reporting window."
            />
          )}
        </article>

        <article className="flex flex-col gap-5 rounded-xl border border-border bg-card p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <TrendingUp className="size-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold tracking-[-0.01em] text-foreground">
                Action Plan
              </h3>
              <p className="text-[0.68rem] text-muted-foreground">
                Operator moves derived from this week's findings.
              </p>
            </div>
          </div>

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
        </article>
      </div>

      {/* Confidence + Positive Signals — full width */}
      <article className="report-card flex flex-col gap-6 px-8 py-8 lg:col-span-2">
        <div className="flex flex-col gap-1">
          <h3 className="text-base font-semibold tracking-[-0.02em] text-foreground">
            Data Confidence and Positive Signals
          </h3>
          <p className="text-sm text-muted-foreground">
            Coverage explains how much trust to place in the report. Wins show what to protect next week.
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-[0.9rem] border border-border/80 bg-secondary/55 p-5">
              <p className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Sales Coverage
              </p>
              <p className="mt-2 text-xl font-semibold tracking-[-0.03em] text-foreground">
                {formatPct(metrics.dciSalesCoverage)}
              </p>
            </div>
            <div className="rounded-[0.9rem] border border-border/80 bg-secondary/55 p-5">
              <p className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Purchase Coverage
              </p>
              <p className="mt-2 text-xl font-semibold tracking-[-0.03em] text-foreground">
                {formatPct(metrics.dciPurchaseCoverage)}
              </p>
            </div>
            <div className="rounded-[0.9rem] border border-border/80 bg-secondary/55 p-5">
              <p className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Recipe Coverage
              </p>
              <p className="mt-2 text-xl font-semibold tracking-[-0.03em] text-foreground">
                {formatPct(metrics.recipeCoveragePct)}
              </p>
            </div>
          </div>

          <div className="grid gap-2">
            {metrics.dciReasons.slice(0, 2).map((reason) => (
              <div
                key={reason}
                className="rounded-[0.9rem] border border-border/80 bg-background px-5 py-3.5 text-sm text-muted-foreground"
              >
                {reason}
              </div>
            ))}
            {wins.length ? (
              wins.map((win) => (
                <div
                  key={win.metric}
                  className="rounded-[0.9rem] border border-(--tone-success-border) bg-(--tone-success-bg) px-5 py-3.5"
                >
                  <span className="text-sm font-semibold text-(--tone-success-foreground)">
                    {win.metric}
                  </span>
                  {typeof win.impactAud === "number" ? (
                    <span className="text-sm text-(--tone-success-foreground)/80">
                      {" "}· {formatAud(win.impactAud)}
                    </span>
                  ) : null}
                </div>
              ))
            ) : (
              <div className="rounded-[0.9rem] border border-border/80 bg-background px-5 py-3.5 text-sm text-muted-foreground">
                No standout positive signals captured this week.
              </div>
            )}
          </div>
        </div>
      </article>
    </section>
  );
}
