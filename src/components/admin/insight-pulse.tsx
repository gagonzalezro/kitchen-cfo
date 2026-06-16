// src/components/admin/insight-pulse.tsx
// ProfitLens — Contextual one-liner summarizing the latest week's story.
// Tone-based: success (good news), warning (watch), danger (action needed).

"use client";

import { CheckCircle2, AlertTriangle, TrendingDown, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatAud, formatPct } from "@/lib/format";

type PulseTone = "success" | "warning" | "danger" | "neutral";

type InsightPulseProps = {
  salesTotal: number;
  foodCostRealPct: number;
  foodCostTargetPct: number;
  varianceAud: number;
  varianceDirection: string;
  potentialSavingsAud: number;
  /** Prior week FC% for comparison — null if no prior week */
  priorFcPct: number | null;
  /** Prior week sales for comparison */
  priorSalesTotal: number | null;
  className?: string;
};

const TONE_STYLES: Record<PulseTone, string> = {
  success: "border-emerald-500/25 bg-emerald-500/6 text-emerald-300",
  warning: "border-amber-500/25 bg-amber-500/6 text-amber-300",
  danger: "border-red-500/25 bg-red-500/6 text-red-300",
  neutral: "border-border/40 bg-card/30 text-muted-foreground",
};

const TONE_ICONS: Record<PulseTone, React.ElementType> = {
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: TrendingDown,
  neutral: Zap,
};

function derivePulse(props: InsightPulseProps): { tone: PulseTone; message: string } {
  const { foodCostRealPct, foodCostTargetPct, varianceAud, varianceDirection, potentialSavingsAud, priorFcPct, salesTotal } = props;

  const isOver = varianceDirection === "OVER";
  const isOnTarget = foodCostRealPct <= foodCostTargetPct;

  if (isOver && potentialSavingsAud > 500) {
    return {
      tone: "danger",
      message: `Margin leak of ${formatAud(varianceAud)} detected this week. Review the latest report before acting on the recovery actions.`,
    };
  }

  if (!isOnTarget) {
    return {
      tone: "warning",
      message: `Food cost at ${formatPct(foodCostRealPct)} is above the ${formatPct(foodCostTargetPct)} target. Check supplier pricing and portioning.`,
    };
  }

  if (priorFcPct !== null && isOnTarget) {
    return {
      tone: "success",
      message: `Food cost is at ${formatPct(foodCostRealPct)} with prior-week context available in the report history.`,
    };
  }

  if (isOnTarget) {
    return {
      tone: "success",
      message: `Food cost at ${formatPct(foodCostRealPct)} is within the ${formatPct(foodCostTargetPct)} target.`,
    };
  }

  return {
    tone: "neutral",
    message: `This week: ${formatPct(foodCostRealPct)} food cost on ${formatAud(salesTotal)} revenue. Generate more reports to unlock trend insights.`,
  };
}

export function InsightPulse(props: InsightPulseProps) {
  const { tone, message } = derivePulse(props);
  const Icon = TONE_ICONS[tone];

  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border px-4 py-3.5",
        TONE_STYLES[tone],
        props.className,
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0" />
      <p className="text-sm leading-6">{message}</p>
    </div>
  );
}
