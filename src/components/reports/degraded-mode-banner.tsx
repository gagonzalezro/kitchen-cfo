import { AlertTriangle } from "lucide-react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import {
  confidenceExplanation,
  type ConfidenceLevel,
} from "@/components/reports/confidence-badge";

type DegradedModeBannerProps = {
  level: Exclude<ConfidenceLevel, "HIGH">;
  reasons?: string[];
  affectedAreas?: string[];
  nextAction: string;
  compact?: boolean;
  className?: string;
};

export function DegradedModeBanner({
  level,
  reasons = [],
  affectedAreas = [],
  nextAction,
  compact = false,
  className,
}: DegradedModeBannerProps) {
  const isLow = level === "LOW";

  return (
    <Alert
      variant={isLow ? "destructive" : "default"}
      className={cn(
        "rounded-[1.35rem] shadow-none",
        isLow
          ? "border-(--tone-danger-border) bg-(--tone-danger-bg)/18 text-(--tone-danger-foreground)"
          : "border-(--tone-warning-border) bg-(--tone-warning-bg)/18 text-(--tone-warning-foreground)",
        className,
      )}
    >
      <AlertTriangle />
      <AlertTitle>{isLow ? "Low confidence" : "Medium confidence"}</AlertTitle>
      <AlertDescription className="gap-3 text-current/85">
        <p>{confidenceExplanation(level)}</p>
        {!compact && reasons.length > 0 ? (
          <div>
            <p className="font-medium text-current">Why confidence is limited</p>
            <ul className="mt-1 list-disc pl-5">
              {reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {!compact && affectedAreas.length > 0 ? (
          <div>
            <p className="font-medium text-current">Affected areas</p>
            <ul className="mt-1 list-disc pl-5">
              {affectedAreas.map((area) => (
                <li key={area}>{area}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <p>
          <span className="font-medium text-current">Next action: </span>
          {nextAction}
        </p>
      </AlertDescription>
    </Alert>
  );
}
