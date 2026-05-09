import { ClipboardCheck, CircleAlert } from "lucide-react";
import { ReportPanel } from "@/components/reports/report-panel";
import { ReportEvidenceList } from "@/components/reports/report-evidence-list";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatAud } from "@/lib/format";
import type { ReportActionItem } from "@/services/reports/report-artifacts";
import { cn } from "@/lib/utils";

function priorityVariant(priority: ReportActionItem["priority"]) {
  switch (priority) {
    case "critical":
      return "destructive" as const;
    case "notable":
      return "secondary" as const;
    default:
      return "outline" as const;
  }
}

function ownerTone(owner: ReportActionItem["owner"]) {
  switch (owner) {
    case "Owner":
      return "bg-primary/10 text-primary";
    case "Kitchen":
      return "bg-secondary/85 text-muted-foreground";
    default:
      return "bg-background/70 text-foreground";
  }
}

export function ReportActionPlan({ actions }: { actions: ReportActionItem[] }) {
  return (
    <ReportPanel
      icon={ClipboardCheck}
      title="Action plan"
      description="Structured next moves from the same deterministic report evidence. Owner, timing and impact stay explicit."
      className="border-border/45 bg-card/26"
    >
      {actions.length > 0 ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {actions.map((action) => (
            <Card
              key={action.id}
              className="h-full gap-0 overflow-hidden border-border/50 bg-background/34 shadow-none"
            >
              <CardHeader className="gap-4 border-b border-border/40 px-5 py-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant="outline"
                    className={cn("rounded-full px-2.5 py-1 text-[0.68rem]", ownerTone(action.owner))}
                  >
                    {action.owner}
                  </Badge>
                  <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[0.68rem]">
                    {action.due}
                  </Badge>
                  <Badge
                    variant={priorityVariant(action.priority)}
                    className="rounded-full px-2.5 py-1 text-[0.68rem]"
                  >
                    {action.priority}
                  </Badge>
                </div>

                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <CardTitle className="text-lg tracking-[-0.03em] text-foreground">
                      {action.title}
                    </CardTitle>
                    <CardDescription className="mt-2 text-sm leading-6">
                      {action.detail}
                    </CardDescription>
                  </div>
                  <div className="text-right">
                    <p className="metric-label">Impact</p>
                    <p className="mt-1 text-base font-semibold tracking-[-0.03em] text-foreground">
                      {action.impactAud > 0 ? formatAud(action.impactAud) : "Foundational"}
                    </p>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="px-5 py-5">
                <ReportEvidenceList title="Evidence" items={action.evidence} />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Empty className="border-border/55 bg-background/30 py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CircleAlert />
            </EmptyMedia>
            <EmptyTitle>No action plan yet</EmptyTitle>
            <EmptyDescription>
              The report did not produce structured follow-up actions for this week.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </ReportPanel>
  );
}
