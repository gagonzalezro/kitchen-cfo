import { FileWarning } from "lucide-react";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import { cn } from "@/lib/utils";

type CoverageGapAlertProps = {
  coveragePct?: number | null;
  missingInputs: string[];
  affectedCalculation: string;
  unlockAction: string;
  className?: string;
};

export function CoverageGapAlert({
  coveragePct,
  missingInputs,
  affectedCalculation,
  unlockAction,
  className,
}: CoverageGapAlertProps) {
  return (
    <Alert
      className={cn(
        "rounded-[1.35rem] border-border/60 bg-background/45 shadow-none",
        className,
      )}
    >
      <FileWarning />
      <AlertTitle>
        Coverage gap{coveragePct != null ? ` · ${coveragePct.toFixed(0)}% coverage` : ""}
      </AlertTitle>
      <AlertDescription>
        <p>{affectedCalculation}</p>
        {missingInputs.length > 0 ? (
          <div>
            <p className="font-medium text-foreground">Missing input</p>
            <ul className="mt-1 list-disc pl-5">
              {missingInputs.map((input) => (
                <li key={input}>{input}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <p>
          <span className="font-medium text-foreground">Next action: </span>
          {unlockAction}
        </p>
      </AlertDescription>
    </Alert>
  );
}
