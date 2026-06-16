import { ChevronDown } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";

type DataQualityPanelProps = {
  coverageGaps?: Array<{
    label: string;
    impact: string;
    unlockAction: string;
  }>;
  unavailableCalculations?: Array<{
    label: string;
    reason: string;
    nextAction: string;
  }>;
};

function QualitySection({
  title,
  items,
}: {
  title: string;
  items: Array<{ label: string; impact?: string; reason?: string; unlockAction?: string; nextAction?: string }>;
}) {
  if (items.length === 0) return null;

  return (
    <Collapsible defaultOpen>
      <div className="rounded-xl border border-border/55 bg-background/35 px-4 py-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-foreground">{title}</p>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="sm">
              Details
              <ChevronDown data-icon="inline-end" />
            </Button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent>
          <div className="mt-3 flex flex-col gap-3">
            {items.map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-border/45 bg-card/35 px-3 py-3"
              >
                <p className="text-sm font-medium text-foreground">{item.label}</p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  {item.impact ?? item.reason}
                </p>
                <p className="mt-2 text-sm font-medium leading-6 text-foreground">
                  {item.unlockAction ?? item.nextAction}
                </p>
              </div>
            ))}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}

export function DataQualityPanel({
  coverageGaps = [],
  unavailableCalculations = [],
}: DataQualityPanelProps) {
  if (coverageGaps.length === 0 && unavailableCalculations.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3">
      <QualitySection title="Coverage gaps" items={coverageGaps} />
      <QualitySection
        title="Unavailable calculations"
        items={unavailableCalculations}
      />
    </div>
  );
}
