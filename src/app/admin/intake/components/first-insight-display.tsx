"use client";

// src/app/admin/intake/components/first-insight-display.tsx
// Renders a FirstInsight object as a decision-ready card.
// Props: insight: FirstInsight, reportId?: string

import Link from "next/link";
import { AlertCircle, ArrowRight, BarChart3, CheckCircle2, DollarSign, Info, TrendingDown } from "lucide-react";
import type { FirstInsight, FirstInsightDriver } from "@/domain/insights/firstInsightEngine";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";

// ── Helpers ───────────────────────────────────────────────────────────────────

function confidenceBadge(confidence: "HIGH" | "MEDIUM" | "LOW") {
  if (confidence === "HIGH") return { label: "High confidence", className: "bg-[var(--soft-green)] text-[var(--success)] border-[var(--success)]/30" };
  if (confidence === "MEDIUM") return { label: "Medium confidence", className: "bg-[var(--soft-amber)] text-[#c56f00] border-[#c56f00]/30" };
  return { label: "Low confidence", className: "bg-[var(--soft-coral)] text-[var(--danger)] border-[var(--danger)]/30" };
}

function driverReasonBadge(reason: FirstInsightDriver["reason"]) {
  const map: Record<typeof reason, string> = {
    price: "Price",
    usage: "Usage",
    concentration: "Concentration",
    pressure: "Cost pressure",
    coverage_gap: "Coverage gap",
    stable: "Stable",
  };
  return map[reason] ?? reason;
}

function formatAud(amount: number): string {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
    maximumFractionDigits: 0,
  }).format(amount);
}

function modeLabel(mode: FirstInsight["mode"]): string {
  if (mode === "PURCHASE_SIGNAL") return "Purchase signal";
  if (mode === "INGREDIENT_INTELLIGENCE") return "Ingredient intelligence";
  return "Variance analysis";
}

// ── Component ─────────────────────────────────────────────────────────────────

type FirstInsightDisplayProps = {
  insight: FirstInsight;
  reportId?: string;
  className?: string;
};

export function FirstInsightDisplay({ insight, reportId, className }: FirstInsightDisplayProps) {
  const badge = confidenceBadge(insight.confidence);

  const isStable = insight.candidateType === "stable";
  const isInsufficient = insight.candidateType === "insufficient_data";
  const hasAmount = insight.amountAud !== null && insight.amountAud > 0;

  const iconCls = "size-6";
  const iconBgCls = cn(
    "flex size-12 shrink-0 items-center justify-center rounded-full",
    isStable && "bg-[var(--soft-green)] text-[var(--success)]",
    isInsufficient && "bg-[var(--soft-amber)] text-[#c56f00]",
    !isStable && !isInsufficient && "bg-[var(--soft-coral)] text-[var(--danger)]",
  );

  return (
    <Card className={cn("border-border bg-card shadow-[var(--shadow-soft)]", className)}>
      <CardHeader className="px-6 py-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className={iconBgCls}>
              {isStable ? (
                <CheckCircle2 className={iconCls} />
              ) : isInsufficient ? (
                <Info className={iconCls} />
              ) : insight.candidateType === "ingredient_concentration" ? (
                <DollarSign className={iconCls} />
              ) : insight.candidateType === "stable" ? (
                <CheckCircle2 className={iconCls} />
              ) : (
                <TrendingDown className={iconCls} />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <Badge variant="outline" className={cn("text-xs font-semibold", badge.className)}>
                  {badge.label}
                </Badge>
                <Badge variant="outline" className="text-xs text-muted-foreground">
                  {modeLabel(insight.mode)}
                </Badge>
              </div>
              <CardTitle className="text-xl font-bold leading-snug text-[var(--text-primary)]">
                {insight.headline}
              </CardTitle>
            </div>
          </div>

          {hasAmount && (
            <div className="shrink-0 text-right">
              <p className="text-xs text-muted-foreground uppercase tracking-wide">Impact</p>
              <p className="text-2xl font-bold text-[var(--danger)] tabular-nums">
                {formatAud(insight.amountAud!)}
              </p>
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5 px-6 pb-6">
        {/* Summary */}
        <p className="text-sm leading-relaxed text-muted-foreground">{insight.summary}</p>

        {/* Top drivers */}
        {insight.topDrivers.length > 0 && !isStable && !isInsufficient && (
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Top drivers
            </p>
            <div className="flex flex-col gap-2">
              {insight.topDrivers.filter(d => d.reason !== "stable").map((driver, idx) => (
                <div
                  key={driver.ingredientId ?? `driver-${idx}`}
                  className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-4 py-2.5"
                >
                  <div className="flex items-center gap-3">
                    <Badge variant="outline" className="text-xs">
                      {driverReasonBadge(driver.reason)}
                    </Badge>
                    {driver.ingredientName && (
                      <span className="text-sm font-medium text-[var(--text-primary)]">
                        {driver.ingredientName}
                      </span>
                    )}
                  </div>
                  {driver.amountAud !== null && (
                    <span className="text-sm font-bold tabular-nums text-[var(--danger)]">
                      {formatAud(driver.amountAud)}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Next actions */}
        {insight.nextActions.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Next actions
            </p>
            <ul className="flex flex-col gap-1.5">
              {insight.nextActions.map((action, idx) => (
                <li key={idx} className="flex items-start gap-2 text-sm text-[var(--text-primary)]">
                  <span className="mt-0.5 size-4 shrink-0 rounded-full bg-[var(--brand-primary)]/10 text-center text-[10px] font-bold leading-4 text-[var(--brand-primary)]">
                    {idx + 1}
                  </span>
                  {action}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Missing data note */}
        {insight.confidence !== "HIGH" && insight.dciReasons.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <div>
              <p className="font-medium">Confidence limited:</p>
              <ul className="mt-1 list-inside list-disc space-y-0.5">
                {insight.dciReasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* Link to full report */}
        {reportId && (
          <div className="flex justify-end pt-1">
            <Button asChild variant="outline" size="sm" className="rounded-lg">
              <Link href={`/admin/reports/${reportId}`}>
                View full report
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
        )}

        {/* Unused imports silencer */}
        <span className="hidden"><BarChart3 /></span>
      </CardContent>
    </Card>
  );
}
