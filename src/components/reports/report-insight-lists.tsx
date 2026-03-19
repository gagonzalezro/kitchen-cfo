import { AlertTriangle, CheckCircle2, Sprout, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatAud, formatKg, formatPct } from "@/lib/format";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { RULES } from "@/domain/config/rules";
import { clampPercent } from "./utils";
import { ReportPanel } from "./report-panel";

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
    | "ingredientBreakdown"
  >;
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

export function ReportInsightLists({ metrics }: Props) {
  // Filter out coverage gap ingredients (no recipe = data issue, not operational leak)
  const coverageGapIds = new Set(
    metrics.ingredientBreakdown
      .filter((i) => i.theoreticalConsumptionAP < RULES.COVERAGE_GAP_THEORETICAL_EPSILON)
      .map((i) => i.ingredientId),
  );
  const realMarginDrops = metrics.topMarginDrops.filter(
    (d) => !coverageGapIds.has(d.ingredientId),
  );
  const topMarginDrop = realMarginDrops[0];
  const hasUnfilteredDrops = metrics.topMarginDrops.length > 0 && !topMarginDrop;
  const primaryWaste = metrics.wasteFlags[0];
  const wins = metrics.wins.slice(0, 3);

  // Positive selection: only keep actions about ingredients with real recipe data
  const operationalNames = new Set(
    metrics.ingredientBreakdown
      .filter((i) => !coverageGapIds.has(i.ingredientId))
      .map((i) => i.ingredientName.toLowerCase()),
  );
  const filteredChefActions = metrics.suggestedChefActions.filter((action) => {
    const lower = action.toLowerCase();
    return [...operationalNames].some((name) => lower.includes(name));
  });

  const actions =
    filteredChefActions.length > 0
      ? filteredChefActions.slice(0, 3)
      : realMarginDrops.length > 0
        ? realMarginDrops.slice(0, 3).map(
            (d) => `Review ${d.ingredientName} pricing — ${formatAud(d.weeklyImpactAud)} weekly impact.`,
          )
        : ["No reliable operational actions this week — add missing recipes to unlock actionable signals."];

  return (
    <section className="flex flex-col gap-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.12fr)_minmax(19rem,0.88fr)]">
        <ReportPanel
          title={topMarginDrop ? "Biggest margin leak" : hasUnfilteredDrops ? "Margin leak pending" : "Margin stability"}
          description={
            topMarginDrop
              ? "The single price movement with the clearest commercial drag this week."
              : hasUnfilteredDrops
                ? "Cost signals exist but cannot be evaluated without recipe data."
                : "Pricing and contribution stayed stable across the reporting week."
          }
          icon={topMarginDrop ? AlertTriangle : hasUnfilteredDrops ? AlertTriangle : CheckCircle2}
          tone={topMarginDrop ? "warning" : hasUnfilteredDrops ? "muted" : "success"}
        >
          {topMarginDrop ? (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <p className="text-2xl font-semibold tracking-[-0.04em] text-foreground">
                  {topMarginDrop.ingredientName}
                </p>
                <p className="text-sm leading-6 text-muted-foreground">
                  Expected price {formatAud(topMarginDrop.priceAPPrevious)} and
                  current price {formatAud(topMarginDrop.priceAPCurrent)} per
                  base unit.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="metric-tile">
                  <p className="metric-label">Previous margin</p>
                  <p className="metric-value">
                    {formatPct(topMarginDrop.marginPrevPct)}
                  </p>
                  <p className="metric-meta">before supplier movement</p>
                </div>
                <div className="rounded-2xl border border-(--tone-warning-border) bg-(--tone-warning-bg)/30 px-5 py-4">
                  <p className="metric-label text-(--tone-warning-foreground)">
                    Weekly leak
                  </p>
                  <p className="metric-value text-(--tone-warning-foreground)">
                    {formatAud(topMarginDrop.weeklyImpactAud)}
                  </p>
                  <p className="metric-meta text-(--tone-warning-foreground)/80">
                    margin currently exposed
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <div className="profit-bar">
                  <div
                    className="profit-bar-fill"
                    style={{
                      width: `${clampPercent(Math.abs(topMarginDrop.priceChangePct))}%`,
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
                  <span>
                    Price movement {formatPct(topMarginDrop.priceChangePct)}
                  </span>
                  <span>
                    Current margin {formatPct(topMarginDrop.marginCurrPct)}
                  </span>
                </div>
              </div>
            </div>
          ) : hasUnfilteredDrops ? (
            <HealthyState
              icon={AlertTriangle}
              title="No operational margin leak identified"
              description="Cost signals exist but lack recipe data — coverage is insufficient to evaluate margin impact."
            />
          ) : (
            <HealthyState
              icon={CheckCircle2}
              title="No dominant margin leak"
              description="The engine found no single pricing movement large enough to distort the week."
            />
          )}
        </ReportPanel>

        <div className="flex flex-col gap-5">
          <ReportPanel
            title="Waste operations"
            description={
              primaryWaste
                ? "The most relevant waste or over-purchase signal in the current model read."
                : "No material waste signal was detected in this reporting window."
            }
            icon={primaryWaste ? Sprout : CheckCircle2}
            tone={primaryWaste ? "warning" : "success"}
          >
            {primaryWaste ? (
              <div className="flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-lg font-semibold tracking-[-0.03em] text-foreground">
                      {primaryWaste.ingredientName}
                    </p>
                    <p className="mt-1 text-sm font-medium text-(--tone-warning-foreground)">
                      {formatAud(primaryWaste.estimatedWasteAud)} estimated loss
                    </p>
                    <p className="text-sm leading-6 text-muted-foreground">
                      {formatKg(primaryWaste.differenceKg)} above recipe
                      expectation.
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className="rounded-full border-(--tone-warning-border) bg-(--tone-warning-bg)/35 px-2.5 py-1 text-[0.68rem] text-(--tone-warning-foreground)"
                  >
                    {formatPct(primaryWaste.wastePct)}
                  </Badge>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="profit-bar">
                    <div
                      className="profit-bar-fill"
                      style={{
                        width: `${clampPercent(primaryWaste.wastePct)}%`,
                      }}
                    />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    Waste ratio versus expected recipe draw.
                  </p>
                </div>
              </div>
            ) : (
              <HealthyState
                icon={CheckCircle2}
                title="Waste stayed contained"
                description="No ingredient crossed the current waste threshold for the week."
              />
            )}
          </ReportPanel>

          <ReportPanel
            title="Operator moves"
            description="The three next moves most likely to improve the coming week."
            icon={TrendingUp}
            tone="default"
          >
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
                    <p className="text-sm leading-6 text-foreground">
                      {action}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </ReportPanel>
        </div>
      </div>

      <ReportPanel
        title="Confidence and protected wins"
        description="Coverage tells you how hard to lean into the numbers. Wins show what is already working and should be preserved."
        icon={TrendingUp}
        tone="muted"
      >
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="metric-tile">
              <p className="metric-label">Sales coverage</p>
              <p className="metric-value">
                {formatPct(metrics.dciSalesCoverage)}
              </p>
              <p className="metric-meta">days with captured sales</p>
            </div>
            <div className="metric-tile">
              <p className="metric-label">Purchase coverage</p>
              <p className="metric-value">
                {formatPct(metrics.dciPurchaseCoverage)}
              </p>
              <p className="metric-meta">active products costed</p>
            </div>
            <div className="metric-tile">
              <p className="metric-label">Recipe coverage</p>
              <p className="metric-value">
                {formatPct(metrics.recipeCoveragePct)}
              </p>
              <p className="metric-meta">revenue mapped to recipes</p>
            </div>
          </div>

          <div className="grid gap-3">
            {metrics.dciReasons.slice(0, 2).map((reason) => (
              <div
                key={reason}
                className="rounded-[1.15rem] border border-border/55 bg-background/40 px-4 py-3.5"
              >
                <p className="text-sm leading-6 text-muted-foreground">
                  {reason}
                </p>
              </div>
            ))}

            {wins.length > 0 ? (
              wins.map((win) => (
                <div
                  key={win.metric}
                  className="rounded-[1.15rem] border border-(--tone-success-border) bg-(--tone-success-bg)/28 px-4 py-3.5"
                >
                  <p className="text-sm font-semibold text-(--tone-success-foreground)">
                    {win.metric}
                  </p>
                  <p className="mt-1 text-sm leading-6 text-(--tone-success-foreground)/82">
                    {typeof win.impactAud === "number"
                      ? `${formatAud(win.impactAud)} protected or recovered from this signal.`
                      : "A positive operating signal worth protecting next week."}
                  </p>
                </div>
              ))
            ) : (
              <div className="rounded-[1.15rem] border border-border/55 bg-background/40 px-4 py-3.5">
                <p className="text-sm leading-6 text-muted-foreground">
                  No standout positive signals were captured in this week&apos;s
                  model output.
                </p>
              </div>
            )}
          </div>
        </div>
      </ReportPanel>
    </section>
  );
}
