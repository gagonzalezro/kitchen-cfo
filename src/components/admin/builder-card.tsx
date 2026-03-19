 "use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

type AdminBuilderCardProps = {
  eyebrow: string;
  title: string;
  description: string;
  status: "ready" | "attention";
  meta?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  contentClassName?: string;
  collapsible?: boolean;
  defaultOpen?: boolean;
  expandLabel?: string;
  collapseLabel?: string;
  density?: "default" | "compact";
};

const STATUS_META = {
  ready: {
    label: "Ready",
    badgeVariant: "secondary" as const,
    surfaceClassName: "border-border/50 bg-background/36",
  },
  attention: {
    label: "Needs input",
    badgeVariant: "outline" as const,
    surfaceClassName: "border-destructive/25 bg-destructive/4",
  },
};

export function AdminBuilderCard({
  eyebrow,
  title,
  description,
  status,
  meta,
  action,
  children,
  footer,
  className,
  contentClassName,
  collapsible = false,
  defaultOpen = true,
  expandLabel = "Details",
  collapseLabel = "Hide",
  density = "default",
}: AdminBuilderCardProps) {
  const statusMeta = STATUS_META[status];
  const [open, setOpen] = useState(defaultOpen);
  const isCompact = density === "compact";
  const headerClassName = isCompact ? "gap-3 p-4 pb-3" : "gap-4 p-5 pb-4";
  const contentClassNameResolved = cn(
    isCompact ? "flex flex-col gap-4 p-4 pt-0" : "flex flex-col gap-5 p-5 pt-0",
    contentClassName,
  );
  const headerDescriptionClassName = isCompact
    ? "mt-1 text-sm leading-5 text-muted-foreground"
    : "mt-1 text-sm leading-6 text-muted-foreground";
  const headerTitleClassName = isCompact
    ? "mt-1 text-base font-semibold tracking-[-0.03em] text-foreground"
    : "mt-2 text-[1.08rem] font-semibold tracking-[-0.03em] text-foreground";

  const frame = (
    <Card
      className={cn(
        "overflow-hidden rounded-[1.5rem] shadow-none transition-[border-color,background-color,transform] duration-200 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300 motion-safe:hover:-translate-y-px",
        statusMeta.surfaceClassName,
        className,
      )}
    >
      <CardHeader className={headerClassName}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="eyebrow">{eyebrow}</p>
            <p className={headerTitleClassName}>{title}</p>
            <p className={headerDescriptionClassName}>{description}</p>
            {meta ? (
              <div className="mt-3 flex flex-wrap gap-2">{meta}</div>
            ) : null}
          </div>

          <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <Badge
              variant={statusMeta.badgeVariant}
              className="h-auto rounded-full px-2.5 py-0.5 text-[0.68rem]"
            >
              {statusMeta.label}
            </Badge>
            {collapsible ? (
              <CollapsibleTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-auto rounded-full px-2.5 py-1 text-[0.72rem] text-muted-foreground hover:text-foreground"
                >
                  {open ? collapseLabel : expandLabel}
                  <ChevronDown
                    data-icon="inline-end"
                    className={cn(
                      "transition-transform duration-200",
                      open ? "rotate-180" : undefined,
                    )}
                  />
                </Button>
              </CollapsibleTrigger>
            ) : null}
            {action}
          </div>
        </div>
      </CardHeader>

      {collapsible ? (
        <CollapsibleContent>
          <CardContent className={contentClassNameResolved}>
            {children}
            {footer ? (
              <>
                <Separator className="bg-border/55" />
                {footer}
              </>
            ) : null}
          </CardContent>
        </CollapsibleContent>
      ) : (
        <CardContent className={contentClassNameResolved}>
          {children}
          {footer ? (
            <>
              <Separator className="bg-border/55" />
              {footer}
            </>
          ) : null}
        </CardContent>
      )}
    </Card>
  );

  if (!collapsible) {
    return frame;
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      {frame}
    </Collapsible>
  );
}
