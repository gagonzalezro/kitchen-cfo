import Link from "next/link";
import { ChevronDown, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ConfidenceBadge, type ConfidenceLevel } from "@/components/reports/confidence-badge";
import { cn } from "@/lib/utils";
import {
  formatBriefAud,
  formatWeekRange,
  type DecisionAction,
  type DecisionContextItem,
  type DecisionDriver,
  type DecisionNumber,
  type DecisionTone,
  type ReportDecisionBrief,
} from "@/services/reports/report-decision-brief";

type Props = {
  brief: ReportDecisionBrief;
  addDataHref?: string;
};

const TONE_STYLES: Record<
  DecisionTone,
  {
    badge: string;
    panel: string;
    accent: string;
    muted: string;
  }
> = {
  default: {
    badge: "border-border/60 bg-background/70 text-muted-foreground",
    panel: "border-border/55 bg-background/35",
    accent: "text-foreground",
    muted: "text-muted-foreground",
  },
  warning: {
    badge: "border-(--tone-warning-border) bg-(--tone-warning-bg)/35 text-(--tone-warning-foreground)",
    panel: "border-(--tone-warning-border) bg-(--tone-warning-bg)/16",
    accent: "text-(--tone-warning-foreground)",
    muted: "text-muted-foreground",
  },
  success: {
    badge: "border-(--tone-success-border) bg-(--tone-success-bg)/35 text-(--tone-success-foreground)",
    panel: "border-(--tone-success-border) bg-(--tone-success-bg)/16",
    accent: "text-(--tone-success-foreground)",
    muted: "text-muted-foreground",
  },
  danger: {
    badge: "border-(--tone-danger-border) bg-(--tone-danger-bg)/35 text-(--tone-danger-foreground)",
    panel: "border-(--tone-danger-border) bg-(--tone-danger-bg)/16",
    accent: "text-(--tone-danger-foreground)",
    muted: "text-muted-foreground",
  },
};

function isValueUnavailable(value: string) {
  return value === "Not available" || value === "—" || value.trim() === "";
}

function MetricTile({ number }: { number: DecisionNumber }) {
  const tone = TONE_STYLES[number.tone];
  const unavailable = isValueUnavailable(number.value);

  return (
    <div
      className={cn(
        "rounded-2xl border px-4 py-4 shadow-none transition-colors",
        tone.panel,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="metric-label">{number.label}</p>
          <p className={cn("mt-2 text-3xl font-semibold tracking-[-0.05em] tabular-nums", tone.accent)}>
            {unavailable ? (
              <span className="text-base font-normal text-muted-foreground">Not available</span>
            ) : (
              number.value
            )}
          </p>
          <p className={cn("mt-1 text-sm leading-6", tone.muted)}>
            {unavailable ? "Data not available" : number.note}
          </p>
        </div>
      </div>
    </div>
  );
}

function DriverTile({ driver }: { driver: DecisionDriver }) {
  const tone = TONE_STYLES[driver.tone];

  return (
    <div
      className={cn(
        "rounded-2xl border px-4 py-4 shadow-none transition-colors",
        tone.panel,
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold leading-6 text-foreground">{driver.title}</p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{driver.detail}</p>
        </div>
        <Badge
          variant="outline"
          className={cn("rounded-full px-2.5 py-1 text-[0.68rem] tabular-nums", tone.badge)}
        >
          {formatBriefAud(driver.impactAud, true)}
        </Badge>
      </div>
    </div>
  );
}

function ActionTile({ action, index }: { action: DecisionAction; index: number }) {
  const tone = TONE_STYLES[action.tone];

  return (
    <li
      className={cn(
        "rounded-2xl border px-4 py-4 shadow-none transition-colors",
        tone.panel,
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted/60 text-[0.7rem] font-medium text-muted-foreground">
              {index + 1}
            </span>
            <p className="text-sm font-semibold leading-6 text-foreground">{action.title}</p>
          </div>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{action.detail}</p>
          <p className="mt-2 text-xs uppercase tracking-[0.12em] text-muted-foreground">
            {action.owner} · {action.due}
          </p>
        </div>
        <Badge
          variant="outline"
          className={cn("rounded-full px-2.5 py-1 text-[0.68rem] tabular-nums", tone.badge)}
        >
          {formatBriefAud(action.impactAud, true)}
        </Badge>
      </div>
    </li>
  );
}

function ContextTile({ item }: { item: DecisionContextItem }) {
  return (
    <div className="rounded-2xl border border-border/50 bg-background/35 px-4 py-4">
      <p className="metric-label">{item.label}</p>
      <p className="mt-2 text-sm font-medium leading-6 text-foreground">{item.value}</p>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">{item.note}</p>
    </div>
  );
}

function HiddenSignalTile({ driver }: { driver: DecisionDriver }) {
  return (
    <div className="rounded-2xl border border-border/45 bg-card/30 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium leading-6 text-foreground">{driver.title}</p>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">{driver.detail}</p>
        </div>
        <span className="shrink-0 rounded-full bg-muted/60 px-2.5 py-1 text-[0.68rem] font-medium tabular-nums text-muted-foreground">
          {formatBriefAud(driver.impactAud, true)}
        </span>
      </div>
    </div>
  );
}

export function ReportSummary({ brief, addDataHref }: Props) {
  const tone = TONE_STYLES[brief.confidenceTone];
  const confidenceLevel = brief.confidenceLabel.split(" ")[0]?.toUpperCase() as ConfidenceLevel;
  const visibleDrivers = brief.drivers.slice(0, 3);
  const hiddenDrivers = brief.drivers.slice(3);

  return (
    <section className="report-card overflow-hidden px-5 py-5 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-400 md:px-7 md:py-7">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <p className="eyebrow">Weekly decision brief</p>
            <h1 className="mt-2 text-[clamp(2.05rem,4vw,3.35rem)] font-semibold tracking-[-0.07em] text-balance text-foreground">
              {brief.headline}
            </h1>
            <p className="mt-2 text-base leading-7 text-muted-foreground">
              {brief.recoveryLine}
            </p>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              {brief.restaurant} · {formatWeekRange(brief.weekStart, brief.weekEnd)} · AUD
            </p>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            <ConfidenceBadge level={confidenceLevel} />
            {addDataHref ? (
              <Button asChild className="lg:ml-auto">
                <Link href={addDataHref}>
                  <Plus className="mr-2 h-4 w-4" />
                  Add data
                </Link>
              </Button>
            ) : null}
          </div>
        </div>

        {brief.confidenceNote ? (
          <div
            className={cn(
              "rounded-2xl border px-4 py-3 text-sm leading-6",
              tone.panel,
            )}
          >
            <p className={cn("text-sm font-medium", tone.accent)}>
              {brief.confidenceLabel}
            </p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {brief.confidenceNote}
            </p>
          </div>
        ) : null}

        <Separator className="bg-border/45" />

        <div className="grid gap-3 md:grid-cols-3">
          {brief.numbers.map((number) => (
            <MetricTile key={number.label} number={number} />
          ))}
        </div>

        <Separator className="bg-border/45" />

        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <p className="eyebrow">Why</p>
            <Separator className="bg-border/45" />
          </div>
          <div className="grid gap-3">
            {visibleDrivers.map((driver) => (
              <DriverTile key={driver.id} driver={driver} />
            ))}
          </div>
          {hiddenDrivers.length > 0 ? (
            <p className="text-xs uppercase tracking-[0.12em] text-muted-foreground">
              {hiddenDrivers.length} more signal{hiddenDrivers.length === 1 ? "" : "s"} hidden in View more
            </p>
          ) : null}
        </section>

        <Separator className="bg-border/45" />

        <section className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <p className="eyebrow">What to do</p>
            <Separator className="bg-border/45" />
          </div>
          <ol className="grid gap-3">
            {brief.actions.map((action, index) => (
              <ActionTile key={action.id} action={action} index={index} />
            ))}
          </ol>
        </section>

        <details className="group rounded-2xl border border-border/50 bg-background/28 px-4 py-4">
          <summary className="flex cursor-pointer list-none items-start justify-between gap-4 [&::-webkit-details-marker]:hidden">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">View context</p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{brief.contextPreview}</p>
            </div>
            <ChevronDown className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
          </summary>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {brief.contextItems.map((item) => (
              <ContextTile key={item.label} item={item} />
            ))}

            {hiddenDrivers.length > 0 ? (
              <div className="md:col-span-2 rounded-2xl border border-border/50 bg-card/30 px-4 py-4">
                <p className="text-sm font-medium text-foreground">More signals</p>
                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  {hiddenDrivers.map((driver) => (
                    <HiddenSignalTile key={driver.id} driver={driver} />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </details>
      </div>
    </section>
  );
}
