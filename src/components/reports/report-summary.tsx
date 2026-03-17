import { AlertTriangle, CheckCircle2, Info, Store } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { formatPct } from "@/lib/format";

type Props = {
  restaurant: string;
  weekStart: string;
  weekEnd: string;
  dci: "HIGH" | "MEDIUM" | "LOW";
  dciScore?: number;
  status: string;
  foodCostTargetPct: number;
  recipeCoveragePct: number;
  salesDaysCount: number;
  dciReasons: string[];
};

const STATUS_VARIANT: Record<
  string,
  "default" | "secondary" | "destructive" | "outline"
> = {
  GENERATED: "default",
  SENT: "default",
  DRAFT: "secondary",
  FAILED: "destructive",
};

const DCI_CONFIG = {
  HIGH: {
    icon: CheckCircle2,
    label: "High confidence",
    description:
      "Full data coverage. This week is solid enough for firm operational decisions.",
    badgeVariant: "default" as const,
    bannerClass:
      "border-(--tone-success-border) bg-(--tone-success-bg) text-(--tone-success-foreground)",
    iconClass: "text-(--tone-success-foreground)",
  },
  MEDIUM: {
    icon: Info,
    label: "Medium confidence",
    description: "Directionally useful, but some coverage is still partial.",
    badgeVariant: "secondary" as const,
    bannerClass: "border-border/80 bg-secondary/60 text-foreground",
    iconClass: "text-muted-foreground",
  },
  LOW: {
    icon: AlertTriangle,
    label: "Low confidence — verify before acting",
    description:
      "Sales or purchase data is incomplete. Use as an indicative guide and cross-check with kitchen context.",
    badgeVariant: "destructive" as const,
    bannerClass:
      "border-(--tone-danger-border) bg-(--tone-danger-bg) text-(--tone-danger-foreground)",
    iconClass: "text-(--tone-danger-foreground)",
  },
};

function formatWeekRange(weekStart: string, weekEnd: string) {
  const start = new Date(weekStart);
  const end = new Date(weekEnd);
  const startLabel = start.toLocaleDateString("en-AU", {
    month: "short",
    day: "numeric",
  });
  const endLabel = end.toLocaleDateString("en-AU", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  return `${startLabel} – ${endLabel}`;
}

export function ReportSummary({
  restaurant,
  weekStart,
  weekEnd,
  dci,
  dciScore,
  status,
  foodCostTargetPct,
  recipeCoveragePct,
  salesDaysCount,
  dciReasons,
}: Props) {
  const config = DCI_CONFIG[dci];
  const Icon = config.icon;

  return (
    <section className="report-card overflow-hidden px-5 py-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-400 md:px-7 md:py-7">
      <div className="grid gap-7 md:gap-8 xl:grid-cols-[minmax(0,1.22fr)_minmax(17.5rem,0.78fr)] xl:items-start">
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center gap-3">
            <p className="eyebrow">Weekly operating brief</p>
            <Badge
              variant={STATUS_VARIANT[status] ?? "outline"}
              className="rounded-full px-2.5 py-1 text-[0.68rem]"
            >
              {status}
            </Badge>
          </div>
          <div className="flex flex-col gap-2">
            <h1 className="text-[clamp(2.1rem,4vw,3.35rem)] font-semibold tracking-[-0.06em] text-foreground text-balance">
              {formatWeekRange(weekStart, weekEnd)}
            </h1>
            <p className="text-base leading-7 text-muted-foreground">
              {restaurant}
            </p>
            <p className="body-muted max-w-2xl">
              A weekly operating brief shaped for ownership first, with the same
              evidence ready for kitchen follow-through.
            </p>
            <div className="grid gap-x-4 gap-y-2 text-sm text-muted-foreground sm:grid-cols-2 xl:flex xl:flex-wrap xl:items-center">
              <span>
                DCI {dciScore != null ? `${dciScore}%` : "—"} · {dci}
              </span>
              <span>{salesDaysCount}/7 sales days captured</span>
              <span>{formatPct(recipeCoveragePct)} recipe coverage</span>
            </div>
          </div>

          <Separator className="bg-border/45" />

          <div
            className={cn(
              "flex items-start gap-4 rounded-[1.5rem] border px-5 py-5 transition-[border-color,background-color,transform] duration-200 motion-safe:hover:-translate-y-px",
              config.bannerClass,
            )}
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-background/38">
              <Icon className={cn("size-4", config.iconClass)} />
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold">{config.label}</p>
                <Badge
                  variant={config.badgeVariant}
                  className="rounded-full px-2.5 py-1 text-[0.68rem]"
                >
                  DCI {dciScore != null ? `${dciScore}% ` : ""}
                  {dci}
                </Badge>
              </div>
              <p className="text-sm leading-6 opacity-90">
                {config.description}
              </p>
              {dciReasons.length > 0 ? (
                <div className="flex flex-col gap-2.5 pt-1">
                  {dciReasons.slice(0, 2).map((reason) => (
                    <div
                      key={reason}
                      className="flex items-start gap-2 text-sm leading-6 text-current/86"
                    >
                      <span className="mt-2 size-1.5 shrink-0 rounded-full bg-current/40" />
                      <span>{reason}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="shell-card-muted self-start px-5 py-5 transition-[border-color,background-color,transform] duration-200 motion-safe:hover:-translate-y-px">
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <div className="flex size-8 items-center justify-center rounded-2xl bg-background/44 text-primary">
                <Store className="size-4" />
              </div>
              <div className="flex flex-col gap-1">
                <p className="eyebrow">Operating frame</p>
                <p className="text-sm leading-6 text-muted-foreground">
                  The three numbers to anchor before reading the rest of the
                  brief.
                </p>
              </div>
            </div>

            <Separator className="bg-border/45" />

            <div className="flex flex-col gap-4">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="metric-label">Target FC</p>
                  <p className="metric-meta">operating target</p>
                </div>
                <p className="text-[1.45rem] font-semibold tracking-[-0.05em] text-foreground">
                  {formatPct(foodCostTargetPct)}
                </p>
              </div>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="metric-label">Coverage</p>
                  <p className="metric-meta">recipe coverage</p>
                </div>
                <p className="text-[1.45rem] font-semibold tracking-[-0.05em] text-foreground">
                  {formatPct(recipeCoveragePct)}
                </p>
              </div>
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="metric-label">Sales Days</p>
                  <p className="metric-meta">captured in batch</p>
                </div>
                <p className="text-[1.45rem] font-semibold tracking-[-0.05em] text-foreground">
                  {salesDaysCount}/7
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
