// src/components/admin/metric-card.tsx
// Reusable metric card for admin page header strips.
// Replaces 15+ inline Card patterns across ingredients, recipes, sales, purchases, suppliers, reports pages.

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

type MetricCardProps = {
  label: string;
  value: React.ReactNode;
  description: string;
  emphasis?: "default" | "primary" | "secondary";
};

export function MetricCard({
  label,
  value,
  description,
  emphasis = "default",
}: MetricCardProps) {
  return (
    <Card
      className={cn(
        "rounded-[1.55rem] border-border/45 bg-card/56 shadow-none backdrop-blur-sm transition-[transform,border-color,background-color] duration-200 motion-safe:hover:-translate-y-px",
        emphasis === "primary" && "border-border/60 bg-card/72",
        emphasis === "secondary" && "border-border/34 bg-card/34",
      )}
    >
      <CardHeader className="gap-3 pb-0">
        <CardDescription className="metric-label">{label}</CardDescription>
      </CardHeader>
      <CardContent className="pt-3">
        <div
          className={cn(
            "leading-none tracking-[-0.055em] text-foreground",
            emphasis === "primary"
              ? "text-[2.35rem] font-semibold"
              : emphasis === "secondary"
                ? "text-[1.55rem] font-medium"
                : "text-[1.95rem] font-semibold",
          )}
        >
          {value}
        </div>
        <p
          className={cn(
            "mt-2 leading-6 text-muted-foreground",
            emphasis === "secondary" ? "text-[0.82rem]" : "text-sm",
          )}
        >
          {description}
        </p>
      </CardContent>
    </Card>
  );
}
