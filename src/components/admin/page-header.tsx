"use client";

import { MetricCard } from "@/components/admin/metric-card";
import { cn } from "@/lib/utils";

type HeaderMetric = {
  label: string;
  value: React.ReactNode;
  description: string;
  emphasis?: "default" | "primary" | "secondary";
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
    <section className={cn("flex flex-col gap-9", className)}>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex max-w-3xl flex-col gap-2.5">
          {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
          <h1 className="page-title text-balance">{title}</h1>
          <p className="body-muted max-w-2xl">{description}</p>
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
            />
          ))}
        </div>
      ) : null}
    </section>
  );
}
