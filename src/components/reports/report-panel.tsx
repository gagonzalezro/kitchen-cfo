import type { ElementType, ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type ReportPanelTone = "default" | "warning" | "success" | "danger" | "muted";

type ReportPanelProps = {
  title: string;
  description: string;
  icon: ElementType;
  tone?: ReportPanelTone;
  action?: ReactNode;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
};

const PANEL_TONE_CLASS: Record<ReportPanelTone, string> = {
  default: "border-border/55 bg-card/42",
  warning: "border-(--tone-warning-border) bg-(--tone-warning-bg)/20",
  success: "border-(--tone-success-border) bg-(--tone-success-bg)/18",
  danger: "border-(--tone-danger-border) bg-(--tone-danger-bg)/18",
  muted: "border-border/45 bg-card/28",
};

const ICON_TONE_CLASS: Record<ReportPanelTone, string> = {
  default: "bg-background/55 text-primary",
  warning: "bg-(--tone-warning-bg) text-(--tone-warning-foreground)",
  success: "bg-(--tone-success-bg) text-(--tone-success-foreground)",
  danger: "bg-(--tone-danger-bg) text-(--tone-danger-foreground)",
  muted: "bg-secondary/70 text-muted-foreground",
};

export function ReportPanel({
  title,
  description,
  icon: Icon,
  tone = "default",
  action,
  className,
  contentClassName,
  children,
}: ReportPanelProps) {
  return (
    <Card
      className={cn(
        "report-card gap-0 overflow-hidden shadow-none",
        PANEL_TONE_CLASS[tone],
        className
      )}
    >
      <CardContent className={cn("flex flex-col gap-5 px-6 py-6", contentClassName)}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <div
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-2xl",
                ICON_TONE_CLASS[tone]
              )}
            >
              <Icon className="size-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-semibold tracking-[-0.02em] text-foreground">
                {title}
              </h3>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{description}</p>
            </div>
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>

        {children}
      </CardContent>
    </Card>
  );
}
