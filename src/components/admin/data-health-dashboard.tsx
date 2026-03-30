"use client";

// src/components/admin/data-health-dashboard.tsx
// Operational data quality panel — shown on the admin dashboard.
// Fetches /api/admin/data-health and renders a scored checklist.

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  CircleDashed,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { DataHealthResult } from "@/app/api/admin/data-health/route";

type CheckStatus = "ok" | "warn" | "critical";

interface HealthCheck {
  label: string;
  detail: string;
  status: CheckStatus;
  href?: string;
}

function scoreToStatus(score: number): CheckStatus {
  if (score >= 80) return "ok";
  if (score >= 50) return "warn";
  return "critical";
}

function buildChecks(health: DataHealthResult): HealthCheck[] {
  return [
    {
      label: "Recipe coverage",
      detail: `${health.recipeCoverage.mappedCount} / ${health.recipeCoverage.totalActive} POS items mapped (${health.recipeCoverage.pct}%)`,
      status: scoreToStatus(health.recipeCoverage.pct),
      href: "/admin/recipes",
    },
    {
      label: "Ingredient prices",
      detail:
        health.stalePriceIngredients.count === 0
          ? "All ingredient prices updated within 30 days"
          : `${health.stalePriceIngredients.count} ingredient${health.stalePriceIngredients.count !== 1 ? "s" : ""} with stale pricing (>30 days)`,
      status: health.stalePriceIngredients.count === 0 ? "ok" : "warn",
      href: "/admin/ingredients",
    },
    {
      label: "Purchase data coverage",
      detail:
        health.incompleteWeeks.count === 0
          ? "All recent weeks have purchase data"
          : `${health.incompleteWeeks.count} week${health.incompleteWeeks.count !== 1 ? "s" : ""} have sales but no purchase invoices`,
      status: health.incompleteWeeks.count === 0 ? "ok" : health.incompleteWeeks.count <= 2 ? "warn" : "critical",
      href: "/admin/purchases",
    },
    {
      label: "Ingredient packs",
      detail:
        health.ingredientsWithoutPacks.count === 0
          ? "All ingredients have purchase pack data"
          : `${health.ingredientsWithoutPacks.count} ingredient${health.ingredientsWithoutPacks.count !== 1 ? "s" : ""} without pack/conversion data`,
      status: health.ingredientsWithoutPacks.count === 0 ? "ok" : "warn",
      href: "/admin/ingredients",
    },
    {
      label: "Supplier setup",
      detail:
        health.suppliersWithoutPacks.count === 0
          ? "All suppliers linked to at least one ingredient"
          : `${health.suppliersWithoutPacks.count} supplier${health.suppliersWithoutPacks.count !== 1 ? "s" : ""} not yet linked to any ingredient`,
      status: health.suppliersWithoutPacks.count === 0 ? "ok" : "warn",
      href: "/admin/suppliers",
    },
  ];
}

const STATUS_META: Record<
  CheckStatus,
  { icon: typeof CheckCircle2; colorClass: string; label: string }
> = {
  ok: { icon: CheckCircle2, colorClass: "text-emerald-400", label: "OK" },
  warn: { icon: AlertCircle, colorClass: "text-amber-400", label: "Needs attention" },
  critical: { icon: AlertCircle, colorClass: "text-red-400", label: "Critical" },
};

const SCORE_RING: Record<CheckStatus, string> = {
  ok: "text-emerald-400",
  warn: "text-amber-400",
  critical: "text-red-400",
};

export function DataHealthDashboard() {
  const [health, setHealth] = useState<DataHealthResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function load(isRefresh = false) {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch("/api/admin/data-health");
      if (res.ok) setHealth(await res.json());
    } catch {
      // silent — dashboard still renders
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const overallStatus: CheckStatus = health
    ? scoreToStatus(health.overallScore)
    : "ok";

  const checks: HealthCheck[] = health ? buildChecks(health) : [];

  return (
    <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
      <CardHeader className="flex flex-row items-center justify-between gap-4 px-6 py-5">
        <div className="flex items-center gap-3">
          <ShieldCheck className={cn("size-5", health ? SCORE_RING[overallStatus] : "text-muted-foreground/50")} />
          <div>
            <p className="eyebrow">Data Quality</p>
            <CardTitle className="text-base">Operational Health</CardTitle>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {health && (
            <Badge
              variant="outline"
              className={cn(
                "tabular-nums",
                overallStatus === "ok" && "border-emerald-500/40 text-emerald-400",
                overallStatus === "warn" && "border-amber-500/40 text-amber-400",
                overallStatus === "critical" && "border-red-500/40 text-red-400",
              )}
            >
              {health.overallScore}/100
            </Badge>
          )}
          <Button variant="outline" size="sm" asChild>
            <Link href="/api/admin/export?type=data-health">Export CSV</Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground"
            onClick={() => void load(true)}
            disabled={refreshing || loading}
            aria-label="Refresh health check"
          >
            <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
          </Button>
        </div>
      </CardHeader>

      <Separator className="bg-border/40" />

      <CardContent className="px-6 py-4">
        {loading ? (
          <div className="flex flex-col gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full rounded-lg" />
            ))}
          </div>
        ) : !health ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            Could not load health data.
          </p>
        ) : (
          <div className="flex flex-col gap-1">
            {checks.map((check) => {
              const meta = STATUS_META[check.status];
              const Icon = meta.icon;
              const row = (
                <div
                  className={cn(
                    "flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors",
                    check.href && "hover:bg-muted/20",
                  )}
                >
                  <Icon className={cn("mt-0.5 size-4 shrink-0", meta.colorClass)} />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-[0.8125rem] font-medium text-foreground">
                        {check.label}
                      </p>
                      {check.status !== "ok" && (
                        <Badge
                          variant="outline"
                          className={cn(
                            "h-auto min-h-4 px-1.5 py-0 text-[0.6rem]",
                            check.status === "warn" && "border-amber-500/40 text-amber-400",
                            check.status === "critical" && "border-red-500/40 text-red-400",
                          )}
                        >
                          {meta.label}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {check.detail}
                    </p>
                  </div>
                  {check.status === "ok" && (
                    <CircleDashed className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/30" />
                  )}
                </div>
              );

              return check.href ? (
                <Link key={check.label} href={check.href} className="block">
                  {row}
                </Link>
              ) : (
                <div key={check.label}>{row}</div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
