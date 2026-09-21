"use client";

import { useRouter } from "next/navigation";
import { ArrowRight, ChefHat, CircleCheck, CircleDashed } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatAud, formatPct } from "@/lib/format";
import type { RecipeFastTrackResponse } from "@/services/admin/recipe-fast-track";

type RecipeFastTrackPanelProps = {
  data: RecipeFastTrackResponse | null;
  loading: boolean;
  error: string | null;
  onRetry?: () => void;
};

/**
 * Top-N fast-track panel (display only — all figures arrive pre-computed
 * from GET /api/recipes/fast-track; this component formats and renders).
 */
export function RecipeFastTrackPanel({
  data,
  loading,
  error,
  onRetry,
}: RecipeFastTrackPanelProps) {
  const router = useRouter();

  if (loading) {
    return (
      <Card className="gap-0 rounded-xl border-border/45 bg-card/40 py-0 shadow-none backdrop-blur-sm">
        <CardHeader>
          <CardTitle>Top-10 fast-track</CardTitle>
          <CardDescription>Ranking your menu by revenue…</CardDescription>
        </CardHeader>
        <CardContent className="pb-6">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="mt-3 h-32 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (error || !data) {
    return (
      <Card className="gap-0 rounded-xl border-border/45 bg-card/40 py-0 shadow-none backdrop-blur-sm">
        <CardHeader>
          <CardTitle>Top-10 fast-track</CardTitle>
          <CardDescription>
            Revenue-ranked recipe prioritisation is currently unavailable.
          </CardDescription>
        </CardHeader>
        <CardContent className="pb-6">
          <p className="text-sm text-muted-foreground">
            {error ?? "No fast-track data returned."} Map recipes dish by dish
            below — the weekly engine still uses whatever mappings exist.
          </p>
          {onRetry ? (
            <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
              Try again
            </Button>
          ) : null}
        </CardContent>
      </Card>
    );
  }

  const hasSales = data.totalRevenueAud > 0;
  const unlocked = data.recipesNeededForFull === 0;
  const progressPct = Math.min(100, (data.coveragePct / data.fullVarianceThresholdPct) * 100);
  const projectedPct = Math.min(
    100,
    (data.projectedTopNCoveragePct / data.fullVarianceThresholdPct) * 100,
  );
  const priorityItems = data.ranked.slice(0, data.topN);

  return (
    <Card className="gap-0 rounded-xl border-border/45 bg-card/40 py-0 shadow-none backdrop-blur-sm">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Top-{data.topN} fast-track</CardTitle>
            <CardDescription>
              About 70% of food spend comes from your top {data.topN} revenue
              items. Map those first to unlock FULL_VARIANCE on the margin
              drivers that matter — no need to enter all {data.totalCount} menu
              items upfront.
            </CardDescription>
          </div>
          {unlocked ? (
            <Badge variant="default">FULL_VARIANCE unlocked</Badge>
          ) : (
            <Badge variant="secondary">
              {formatPct(data.coveragePct)} revenue covered
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5 pb-6">
        {!hasSales ? (
          <div className="rounded-2xl border border-dashed border-border/60 px-4 py-5 text-sm text-muted-foreground">
            No sales revenue in the last {data.weeksScanned} weeks, so items
            cannot be ranked yet. Upload sales first — then this panel will
            list the highest-revenue dishes to map.
          </div>
        ) : (
          <>
            <div className="rounded-2xl border border-border/45 bg-secondary/30 px-4 py-4">
              <p className="text-sm text-muted-foreground">
                {data.topNMappedCount} of your top {data.topN} mapped
              </p>
              <p className="mt-1 text-xl font-semibold tracking-[-0.03em]">
                {data.topN} recipes entered = {formatPct(data.topNCoveragePct)}{" "}
                of revenue covered
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                Current coverage: {formatPct(data.coveragePct)} (
                {formatAud(data.mappedRevenueAud)} of{" "}
                {formatAud(data.totalRevenueAud)}). Mapping the full top{" "}
                {data.topN} projects to {formatPct(data.projectedTopNCoveragePct)}
                .
              </p>
              <div
                className="relative mt-3 h-2 overflow-hidden rounded-full bg-secondary"
                role="progressbar"
                aria-valuenow={Number(data.coveragePct.toFixed(1))}
                aria-valuemin={0}
                aria-valuemax={data.fullVarianceThresholdPct}
                aria-label={`Revenue coverage ${formatPct(data.coveragePct)} of ${formatPct(data.fullVarianceThresholdPct)} needed for full variance`}
              >
                <div
                  className="h-full rounded-full bg-primary transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
                <div
                  className="absolute inset-y-0 w-0.5 bg-foreground/60"
                  style={{ left: `${projectedPct}%` }}
                  aria-hidden="true"
                />
              </div>
              <div className="mt-1.5 flex items-center justify-between text-xs text-muted-foreground">
                <span>{formatPct(data.coveragePct)} mapped</span>
                <span>
                  {unlocked
                    ? "FULL_VARIANCE threshold met (80%)"
                    : data.recipesNeededForFull != null
                      ? `${data.recipesNeededForFull} more recipe${data.recipesNeededForFull === 1 ? "" : "s"} to reach FULL_VARIANCE (80%)`
                      : `FULL_VARIANCE threshold: ${formatPct(data.fullVarianceThresholdPct)}`}
                </span>
              </div>
            </div>

            {priorityItems.length > 0 ? (
              <div className="table-shell-muted overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableCell className="text-xs font-medium text-muted-foreground">
                        #
                      </TableCell>
                      <TableCell className="text-xs font-medium text-muted-foreground">
                        Menu item
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium text-muted-foreground">
                        Revenue
                      </TableCell>
                      <TableCell className="text-right text-xs font-medium text-muted-foreground">
                        Share
                      </TableCell>
                      <TableCell className="text-xs font-medium text-muted-foreground">
                        Status
                      </TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {priorityItems.map((item) => (
                      <TableRow key={item.posItemId}>
                        <TableCell className="tabular-nums text-muted-foreground">
                          {item.rank}
                        </TableCell>
                        <TableCell>
                          <p className="text-sm font-medium">{item.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {item.posCode} · cumulative {formatPct(item.cumulativePct)}
                          </p>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatAud(item.revenueAud)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {formatPct(item.revenueSharePct)}
                        </TableCell>
                        <TableCell>
                          {item.hasRecipe ? (
                            <span className="inline-flex items-center gap-1 text-xs text-emerald-600">
                              <CircleCheck className="size-3.5" />
                              Mapped
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs text-amber-600">
                              <CircleDashed className="size-3.5" />
                              Needs recipe
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button onClick={() => router.push("/admin/recipes/new")}>
                <ChefHat data-icon="inline-start" />
                Add the next recipe
              </Button>
              <Button
                variant="outline"
                onClick={() => router.push("/admin/recipes/interview")}
              >
                Open recipe builder
                <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
