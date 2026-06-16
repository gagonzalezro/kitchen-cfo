import { Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { getTooltip } from "@/lib/glossary";

export type ConfidenceLevel = "HIGH" | "MEDIUM" | "LOW";

const CONFIDENCE_META: Record<
  ConfidenceLevel,
  {
    label: string;
    variant: "default" | "secondary" | "destructive";
    className: string;
    explanation: string;
  }
> = {
  HIGH: {
    label: "High confidence",
    variant: "default",
    className: "border-(--tone-success-border) bg-(--tone-success-bg)/35 text-(--tone-success-foreground)",
    explanation: "Enough sales and purchase coverage to treat the report as reliable.",
  },
  MEDIUM: {
    label: "Medium confidence",
    variant: "secondary",
    className: "border-(--tone-warning-border) bg-(--tone-warning-bg)/35 text-(--tone-warning-foreground)",
    explanation: "Some data is incomplete. Treat this as directional.",
  },
  LOW: {
    label: "Low confidence",
    variant: "destructive",
    className: "border-(--tone-danger-border) bg-(--tone-danger-bg)/35 text-(--tone-danger-foreground)",
    explanation: "Data is significantly incomplete. Use this as a starting signal, not a final diagnosis.",
  },
};

type ConfidenceBadgeProps = {
  level: ConfidenceLevel;
  showTooltip?: boolean;
  className?: string;
};

export function confidenceLabel(level: ConfidenceLevel) {
  return CONFIDENCE_META[level].label;
}

export function confidenceExplanation(level: ConfidenceLevel) {
  return CONFIDENCE_META[level].explanation;
}

export function ConfidenceBadge({
  level,
  showTooltip = true,
  className,
}: ConfidenceBadgeProps) {
  const meta = CONFIDENCE_META[level];
  const tooltip = getTooltip("DCI") ?? meta.explanation;

  const badge = (
    <Badge
      variant={meta.variant}
      className={cn("rounded-full border px-2.5 py-1", meta.className, className)}
    >
      {meta.label}
      {showTooltip ? <Info /> : null}
    </Badge>
  );

  if (!showTooltip) return badge;

  return (
    <Tooltip>
      <TooltipTrigger asChild>{badge}</TooltipTrigger>
      <TooltipContent side="top" className="max-w-64 text-left text-xs leading-5">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}
