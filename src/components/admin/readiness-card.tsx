"use client";

import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, CircleDashed } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardFooter,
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
        "rounded-xl border-border/40 bg-card/35 shadow-none backdrop-blur-sm gap-0 py-0",
        className,
      )}
    >
      <div className="px-5 pt-5">
        <h3 className="text-base font-semibold tracking-[-0.02em]">
          {title}
        </h3>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          {description}
        </p>
      </div>

      <CardContent className="flex flex-col gap-5 px-5 py-5">
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-1">
          {rows.map((row) => (
            <div
              key={row.label}
              className={cn(
                "rounded-lg px-3.5 py-3",
                row.emphasis === "primary"
                  ? "border border-border/50 bg-background/50 sm:col-span-2 xl:col-span-1"
                  : row.emphasis === "secondary"
                    ? "bg-background/20"
                    : "bg-background/36",
              )}
            >
              <p className="text-[0.62rem] font-medium uppercase tracking-[0.14em] text-muted-foreground/80">
                {row.label}
              </p>
              <p
                className={cn(
                  "mt-1.5 tracking-[-0.03em]",
                  row.emphasis === "primary"
                    ? "text-3xl font-semibold text-foreground"
                    : row.emphasis === "secondary"
                      ? "text-base font-medium text-muted-foreground"
                      : "text-2xl font-semibold",
                  row.valueClassName,
                )}
              >
                {row.value}
              </p>
            </div>
          ))}
        </div>

        <Separator className="bg-border/50" />

        <div className="flex flex-col gap-1">
          {checks.map((check) => {
            const meta = CHECK_STATUS_META[check.status];
            const Icon = meta.icon;

            return (
              <div
                key={check.label}
                className="flex items-start gap-2.5 rounded-lg px-3 py-2.5"
              >
                <div className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-background/40">
                  <Icon className="size-3.5 text-muted-foreground" />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-[0.8125rem] font-medium text-foreground">
                      {check.label}
                    </p>
                    <Badge
                      variant={meta.badgeVariant}
                      className="h-auto min-h-4 px-1.5 py-0 text-[0.6rem]"
                    >
                      {meta.label}
                    </Badge>
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">
                    {check.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>

      {action ? (
        <CardFooter className="px-5 pb-5 pt-0">{action}</CardFooter>
      ) : null}
    </Card>
  );
}
