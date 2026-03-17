import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

type AdminBuilderCardProps = {
  eyebrow: string;
  title: string;
  description: string;
  status: "ready" | "attention";
  action?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  contentClassName?: string;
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
  action,
  children,
  footer,
  className,
  contentClassName,
}: AdminBuilderCardProps) {
  const meta = STATUS_META[status];

  return (
    <Card
      className={cn(
        "overflow-hidden rounded-[1.5rem] shadow-none transition-[border-color,background-color,transform] duration-200 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300 motion-safe:hover:-translate-y-px",
        meta.surfaceClassName,
        className,
      )}
    >
      <CardHeader className="gap-4 p-5 pb-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <p className="eyebrow">{eyebrow}</p>
            <p className="mt-2 text-[1.08rem] font-semibold tracking-[-0.03em] text-foreground">
              {title}
            </p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              {description}
            </p>
          </div>

          <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <Badge
              variant={meta.badgeVariant}
              className="h-auto rounded-full px-2.5 py-0.5 text-[0.68rem]"
            >
              {meta.label}
            </Badge>
            {action}
          </div>
        </div>
      </CardHeader>

      <CardContent
        className={cn("flex flex-col gap-5 p-5 pt-0", contentClassName)}
      >
        {children}
        {footer ? (
          <>
            <Separator className="bg-border/55" />
            {footer}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
