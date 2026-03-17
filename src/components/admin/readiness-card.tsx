"use client";

import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, CircleDashed } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

export type ReadinessRow = {
  label: string;
  value: ReactNode;
  valueClassName?: string;
  emphasis?: "default" | "primary" | "secondary";
};

export type ReadinessCheck = {
  label: string;
  detail: string;
  status: "complete" | "attention" | "pending";
};

type AdminReadinessCardProps = {
  title: string;
  description: string;
  rows: ReadinessRow[];
  checks: ReadinessCheck[];
  action?: ReactNode;
  className?: string;
};

const CHECK_STATUS_META: Record<
  ReadinessCheck["status"],
  {
    icon: typeof CheckCircle2;
    label: string;
    badgeVariant: "secondary" | "outline";
  }
> = {
  complete: {
    icon: CheckCircle2,
    label: "Ready",
    badgeVariant: "secondary",
  },
  attention: {
    icon: AlertCircle,
    label: "Attention",
    badgeVariant: "outline",
  },
  pending: {
    icon: CircleDashed,
    label: "Pending",
    badgeVariant: "outline",
  },
};

export function AdminReadinessCard({
  title,
  description,
  rows,
  checks,
  action,
  className,
}: AdminReadinessCardProps) {
  return (
    <Card
      className={cn(
        "rounded-[1.65rem] border-border/45 bg-card/38 shadow-none backdrop-blur-sm transition-[border-color,background-color,transform] duration-200 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1 motion-safe:duration-300",
        className,
      )}
    >
      <CardHeader className="gap-2.5 px-6 py-6 pb-0">
        <CardTitle className="text-[1.08rem] font-semibold tracking-[-0.03em]">
          {title}
        </CardTitle>
        <CardDescription className="text-sm leading-6">
          {description}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-6 px-5 py-5 sm:px-6 sm:py-6">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
          {rows.map((row) => (
            <div
              key={row.label}
              className={cn(
                "rounded-[1.35rem] px-4 py-4",
                row.emphasis === "primary"
                  ? "border border-border/55 bg-background/56 sm:col-span-2 xl:col-span-1"
                  : row.emphasis === "secondary"
                    ? "bg-background/24"
                    : "bg-background/42",
              )}
            >
              <p className="text-[0.68rem] font-medium uppercase tracking-[0.18em] text-muted-foreground/82">
                {row.label}
              </p>
              <p
                className={cn(
                  "mt-2 tracking-[-0.055em]",
                  row.emphasis === "primary"
                    ? "text-[2.35rem] font-semibold text-foreground"
                    : row.emphasis === "secondary"
                      ? "text-[1.35rem] font-medium text-muted-foreground"
                      : "text-[1.95rem] font-semibold",
                  row.valueClassName,
                )}
              >
                {row.value}
              </p>
            </div>
          ))}
        </div>

        <Separator className="bg-border/55" />

        <div className="flex flex-col gap-1.5">
          {checks.map((check) => {
            const meta = CHECK_STATUS_META[check.status];
            const Icon = meta.icon;

            return (
              <div
                key={check.label}
                className="flex items-start gap-3 rounded-[1.25rem] px-4 py-3.5 transition-[background-color,transform] duration-200 motion-safe:hover:-translate-y-px hover:bg-background/28"
              >
                <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-background/44">
                  <Icon className="size-4 text-muted-foreground" />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium tracking-[-0.01em] text-foreground">
                      {check.label}
                    </p>
                    <Badge
                      variant={meta.badgeVariant}
                      className="h-auto min-h-5 px-2 py-0.5 text-[0.65rem]"
                    >
                      {meta.label}
                    </Badge>
                  </div>
                  <p className="text-sm leading-6 text-muted-foreground">
                    {check.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>

      {action ? (
        <CardFooter className="px-6 pb-6 pt-0">{action}</CardFooter>
      ) : null}
    </Card>
  );
}
