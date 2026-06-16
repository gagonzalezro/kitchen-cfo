import { AlertTriangle, CheckCircle2 } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type ImportReviewPanelProps = {
  accepted: number;
  rejected: number;
  warnings?: string[];
  assumptions?: string[];
  canContinue: boolean;
  nextAction: string;
  action?: {
    label: string;
    onClick?: () => void;
  };
  className?: string;
};

export function ImportReviewPanel({
  accepted,
  rejected,
  warnings = [],
  assumptions = [],
  canContinue,
  nextAction,
  action,
  className,
}: ImportReviewPanelProps) {
  const isPartial = accepted > 0 && rejected > 0;
  const isRejected = accepted === 0 && rejected > 0;
  const Icon = isPartial || isRejected ? AlertTriangle : CheckCircle2;

  return (
    <Card
      className={cn(
        "gap-0 rounded-xl shadow-none",
        isPartial || isRejected
          ? "border-(--tone-warning-border) bg-(--tone-warning-bg)/12"
          : "border-(--tone-success-border) bg-(--tone-success-bg)/12",
        className,
      )}
    >
      <CardHeader className="gap-3 px-5 py-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">
              {isPartial
                ? "Import partially accepted"
                : isRejected
                  ? "Import not accepted"
                  : "Import accepted"}
            </CardTitle>
            <CardDescription className="mt-1">
              Review what can be used before generating a report.
            </CardDescription>
          </div>
          <Icon className={cn("mt-0.5", isPartial || isRejected ? "text-(--tone-warning-foreground)" : "text-(--tone-success-foreground)")} />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 px-5 pb-5 pt-0">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border/45 bg-background/45 px-3 py-3">
            <p className="metric-label">Accepted</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{accepted}</p>
          </div>
          <div className="rounded-lg border border-border/45 bg-background/45 px-3 py-3">
            <p className="metric-label">Rejected</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{rejected}</p>
          </div>
          <div className="rounded-lg border border-border/45 bg-background/45 px-3 py-3">
            <p className="metric-label">Warnings</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{warnings.length}</p>
          </div>
        </div>

        {warnings.length > 0 ? (
          <div>
            <p className="text-sm font-medium">Warnings</p>
            <ul className="mt-1 list-disc pl-5 text-sm leading-6 text-muted-foreground">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        ) : null}

        {assumptions.length > 0 ? (
          <div>
            <p className="text-sm font-medium">Assumptions</p>
            <ul className="mt-1 list-disc pl-5 text-sm leading-6 text-muted-foreground">
              {assumptions.map((assumption) => (
                <li key={assumption}>{assumption}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-col gap-3 rounded-lg border border-border/45 bg-background/45 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Badge variant={canContinue ? "secondary" : "outline"}>
              {canContinue ? "Can continue" : "Fix required"}
            </Badge>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{nextAction}</p>
          </div>
          {action ? (
            <Button
              type="button"
              variant={canContinue ? "default" : "outline"}
              disabled={!canContinue}
              onClick={action.onClick}
            >
              {action.label}
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
