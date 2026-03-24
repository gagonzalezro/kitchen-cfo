 "use client";

import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
  const headerClassName = isCompact ? "gap-2.5 p-3.5 pb-2.5" : "gap-3 p-4 pb-3";
  const contentClassNameResolved = cn(
    isCompact ? "flex flex-col gap-3.5 p-3.5 pt-0" : "flex flex-col gap-4 p-4 pt-0",
    contentClassName,
  );
  const headerDescriptionClassName = isCompact
    ? "mt-0.5 text-xs leading-5 text-muted-foreground"
    : "mt-0.5 text-sm leading-5 text-muted-foreground";
  const headerTitleClassName = isCompact
    ? "mt-0.5 text-sm font-semibold tracking-[-0.02em] text-foreground"
    : "mt-1 text-[0.9375rem] font-semibold tracking-[-0.02em] text-foreground";

  const frame = (
    <Card
      className={cn(
        "overflow-hidden rounded-xl shadow-none gap-0 py-0",
        statusMeta.surfaceClassName,
        className,
      )}
    >
      <div className={headerClassName}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="eyebrow">{eyebrow}</p>
            <p className={headerTitleClassName}>{title}</p>
            <p className={headerDescriptionClassName}>{description}</p>
            {meta ? (
              <div className="mt-2 flex flex-wrap gap-1.5">{meta}</div>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Badge
              variant={statusMeta.badgeVariant}
              className="h-auto rounded-full px-2 py-0.5 text-[0.625rem]"
            >
              {statusMeta.label}
            </Badge>
            {collapsible ? (
              <CollapsibleTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-auto rounded-full px-2 py-1 text-[0.68rem] text-muted-foreground hover:text-foreground"
                >
                  {open ? collapseLabel : expandLabel}
                  <ChevronDown
                    data-icon="inline-end"
                    className={cn(
                      "size-3 transition-transform duration-200",
                      open ? "rotate-180" : undefined,
                    )}
                  />
                </Button>
              </CollapsibleTrigger>
            ) : null}
            {action}
          </div>
        </div>
      </div>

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
