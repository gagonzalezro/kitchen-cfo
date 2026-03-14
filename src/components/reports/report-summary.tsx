import { AlertTriangle, CheckCircle2, Info, Store } from "lucide-react";
import { Badge } from "@/components/ui/badge";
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

const STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  GENERATED: "default",
  SENT: "default",
  DRAFT: "secondary",
  FAILED: "destructive",
};

const DCI_CONFIG = {
  HIGH: {
    icon: CheckCircle2,
    label: "High confidence",
    description: "Full data coverage. This week is solid enough for firm operational decisions.",
    badgeVariant: "default" as const,
    bannerClass: "border-(--tone-success-border) bg-(--tone-success-bg) text-(--tone-success-foreground)",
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
    description: "Sales or purchase data is incomplete. Use as an indicative guide and cross-check with kitchen context.",
    badgeVariant: "destructive" as const,
    bannerClass: "border-(--tone-danger-border) bg-(--tone-danger-bg) text-(--tone-danger-foreground)",
    iconClass: "text-(--tone-danger-foreground)",
  },
};

function formatWeekRange(weekStart: string, weekEnd: string) {
  const start = new Date(weekStart);
  const end = new Date(weekEnd);
  const startLabel = start.toLocaleDateString("en-AU", { month: "short", day: "numeric" });
  const endLabel = end.toLocaleDateString("en-AU", { month: "short", day: "numeric", year: "numeric" });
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
    <section className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 border-b border-border/80 pb-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">Weekly Profit Report</Badge>
            <Badge variant={STATUS_VARIANT[status] ?? "outline"}>{status}</Badge>
            <Badge variant={config.badgeVariant}>DCI {dciScore != null ? `${dciScore}% ` : ""}{dci}</Badge>
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold tracking-[-0.03em] text-foreground sm:text-2xl">
              {formatWeekRange(weekStart, weekEnd)}
            </h1>
            <p className="text-sm text-muted-foreground">{restaurant}</p>
          </div>
        </div>

        <div className="report-card flex min-w-[16rem] items-center gap-4 px-6 py-4">
          <div className="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary shrink-0">
            <Store className="size-4" />
          </div>
          <div className="grid grid-cols-3 gap-x-5 gap-y-0.5 min-w-0">
            <div>
              <p className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Target FC
              </p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">{formatPct(foodCostTargetPct)}</p>
            </div>
            <div>
              <p className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Coverage
              </p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">{formatPct(recipeCoveragePct)}</p>
            </div>
            <div>
              <p className="text-[0.6rem] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                Sales Days
              </p>
              <p className="mt-0.5 text-sm font-semibold text-foreground">{salesDaysCount}/7</p>
            </div>
          </div>
        </div>
      </div>

      <div className={cn("flex items-start gap-3 rounded-xl border px-4 py-3.5", config.bannerClass)}>
        <Icon className={cn("mt-0.5 size-4 shrink-0", config.iconClass)} />
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold">{config.label}</p>
          <p className="text-sm leading-6 opacity-90">{config.description}</p>
          {dciReasons.length > 0 && (
            <ul className="mt-1 flex flex-col gap-0.5">
              {dciReasons.slice(0, 2).map((reason) => (
                <li key={reason} className="text-xs opacity-80">
                  · {reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
