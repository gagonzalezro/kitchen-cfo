"use client";

import { MetricCard, type MetricTrend, type MetricHealth } from "@/components/admin/metric-card";
import { cn } from "@/lib/utils";

type HeaderMetric = {
  label: string;
  value: React.ReactNode;
  description: string;
  emphasis?: "default" | "primary" | "secondary";
  trend?: MetricTrend;
  health?: MetricHealth;
};

type AdminPageHeaderProps = {
  eyebrow?: string;
  title: string;
  description: string;
  action?: React.ReactNode;
  metrics?: HeaderMetric[];
  className?: string;
  metricsClassName?: string;
};

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  action,
  metrics,
  className,
  metricsClassName,
}: AdminPageHeaderProps) {
  return (
    <section className={cn("flex flex-col gap-6", className)}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex max-w-3xl flex-col gap-1.5">
          {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
          <h1 className="text-2xl font-bold tracking-[-0.025em] text-foreground">{title}</h1>
          <p className="text-sm leading-6 text-muted-foreground max-w-2xl">{description}</p>
        </div>
        {action ? (
          <div className="w-full shrink-0 lg:w-auto lg:pt-1">{action}</div>
        ) : null}
      </div>

      {metrics?.length ? (
        <div
          className={cn(
            "grid gap-5 sm:grid-cols-2 xl:grid-cols-4",
            metricsClassName,
          )}
        >
          {metrics.map((metric) => (
            <MetricCard
              key={metric.label}
              label={metric.label}
              value={metric.value}
              description={metric.description}
              emphasis={metric.emphasis}
              trend={metric.trend}
              health={metric.health}
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
