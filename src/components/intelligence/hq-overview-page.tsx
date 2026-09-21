"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/auth-client";
import { useLocalAiAvailability } from "@/hooks/use-local-ai-availability";
import { AdminEmptyState } from "@/components/admin/empty-state";
import { AdminPageHeader } from "@/components/admin/page-header";
import { ErrorState } from "@/components/admin/error-state";
import { TableSkeleton } from "@/components/admin/table-skeleton";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { LocalAiSummaryCard } from "@/components/ai/local-ai-summary-card";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { HqOverviewResult } from "@/services/intelligence/types";

type WeeksOption = "8" | "12" | "26";

function exportCsv(type: string) {
  window.location.href = `/api/admin/export?type=${type}`;
}

export function HqOverviewPage() {
  const session = useSession();
  const [weeks, setWeeks] = useState<WeeksOption>("8");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [data, setData] = useState<HqOverviewResult | null>(null);
  const [summary, setSummary] = useState<string | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const localAi = useLocalAiAvailability(!session.isPending && Boolean(session.data));

  const loadData = useCallback(async (targetWeeks: WeeksOption = weeks) => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await fetch(`/api/admin/hq?weeks=${targetWeeks}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        throw new Error("Failed to load HQ overview");
      }
      setData(await response.json());
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Failed to load HQ overview";
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [weeks]);

  const loadSummary = useCallback(async (targetWeeks: WeeksOption = weeks) => {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const response = await fetch(`/api/admin/hq/summary?weeks=${targetWeeks}`, {
        cache: "no-store",
      });
      const payload = (await response.json()) as { summary?: string; error?: string };

      if (!response.ok || !payload.summary) {
        throw new Error(payload.error ?? "Failed to generate HQ summary");
      }

      setSummary(payload.summary);
    } catch (error) {
      setSummary(null);
      setSummaryError(error instanceof Error ? error.message : "Failed to generate HQ summary");
    } finally {
      setSummaryLoading(false);
    }
  }, [weeks]);

  useEffect(() => {
    if (session.isPending || !session.data) return;
    void loadData();
  }, [loadData, session.isPending, session.data]);

  useEffect(() => {
    if (session.isPending || !session.data || localAi.checking) return;

    if (!localAi.available) {
      setSummary(null);
      setSummaryError(localAi.error);
      setSummaryLoading(false);
      return;
    }

    void loadSummary();
  }, [
    loadSummary,
    localAi.available,
    localAi.checking,
    localAi.error,
    session.isPending,
    session.data,
  ]);

  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Corporate Lens"
        title="HQ Overview"
        description="Compare branches, spot repeated ingredient pressure across locations and keep ProfitLens useful for chains without turning it into ERP."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => exportCsv("hq-locations")}>
              <Download data-icon="inline-start" />
              Locations CSV
            </Button>
            <Button variant="outline" onClick={() => exportCsv("hq-ingredients")}>
              <Download data-icon="inline-start" />
              Ingredients CSV
            </Button>
          </div>
        }
        metrics={[
          {
            label: "Locations",
            value: data?.summary.locations ?? 0,
            description: "accessible locations in this brand",
          },
          {
            label: "Reporting",
            value: data?.summary.reportingLocations ?? 0,
            description: "locations with recent generated reports",
          },
          {
            label: "Network Sales",
            value: data ? `$${data.summary.totalSalesAud.toFixed(0)}` : "$0",
            description: `${data?.weeks ?? 0}-week reporting window`,
          },
          {
            label: "Potential Savings",
            value: data ? `$${data.summary.totalPotentialSavingsAud.toFixed(0)}` : "$0",
            description: "recoverable margin across reporting locations",
          },
        ]}
      />

      <LocalAiSummaryCard
        title="HQ summary"
        description="Short local-model readout of the network view without changing the deterministic HQ data underneath."
        summary={summary}
        loading={summaryLoading}
        error={summaryError}
        onRefresh={() => void loadSummary()}
        disabledReason={!localAi.checking && !localAi.available ? localAi.error : null}
      />

      <Card className="gap-0 rounded-xl border-border/45 bg-card/40 py-0 shadow-none backdrop-blur-sm">
        <CardContent className="px-0 py-0">
          <TableToolbar
            title="Network comparison"
            count={data?.locations.length ?? 0}
            filters={
              <Select
                value={weeks}
                onValueChange={(value) => {
                  const nextValue = value as WeeksOption;
                  setWeeks(nextValue);
                  void loadData(nextValue);
                  if (localAi.available) {
                    void loadSummary(nextValue);
                  }
                }}
              >
                <SelectTrigger size="sm" className="min-w-28">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="8">8 weeks</SelectItem>
                  <SelectItem value="12">12 weeks</SelectItem>
                  <SelectItem value="26">26 weeks</SelectItem>
                </SelectContent>
              </Select>
            }
            actions={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void loadData();
                  if (localAi.available) {
                    void loadSummary();
                  }
                }}
              >
                {loading ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
                Refresh
              </Button>
            }
          />

          {loading ? (
            <div className="px-6 pb-6">
              <TableSkeleton columns={6} />
            </div>
          ) : loadError ? (
            <div className="px-6 pb-6">
              <ErrorState
                title="HQ overview failed to load"
                description={loadError}
                dataSaved="unknown"
                action={{ label: "Try again", onClick: () => void loadData() }}
              />
            </div>
          ) : !data || data.summary.locations <= 1 ? (
            <div className="px-6 pb-6">
              <AdminEmptyState
                title="HQ needs more than one location"
                description="Add or switch to a brand with branches to unlock cross-location comparison."
                reason="Cross-location comparison requires at least two restaurant locations under the same brand."
                impact="Network sales, savings signal, and cross-branch ingredient patterns are not available."
              />
            </div>
          ) : (
            <div className="flex flex-col gap-8 px-6 pb-6">
              <div className="overflow-x-auto rounded-xl border border-border/45">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Location</TableHead>
                      <TableHead>Latest Week</TableHead>
                      <TableHead className="text-right">Sales</TableHead>
                      <TableHead className="text-right">FC%</TableHead>
                      <TableHead className="text-right">Variance</TableHead>
                      <TableHead className="text-right">Savings</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.locations.map((row) => (
                      <TableRow key={row.restaurantId}>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <span className="font-medium">{row.name}</span>
                            <span className="text-xs text-muted-foreground">{row.status}</span>
                          </div>
                        </TableCell>
                        <TableCell>{row.latestWeekStart ?? "—"}</TableCell>
                        <TableCell className="text-right tabular-nums">${row.salesTotal.toFixed(0)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {row.foodCostRealPct != null ? `${row.foodCostRealPct.toFixed(1)}%` : "—"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">${(row.varianceAud ?? 0).toFixed(0)}</TableCell>
                        <TableCell className="text-right tabular-nums">${row.potentialSavingsAud.toFixed(0)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="overflow-x-auto rounded-xl border border-border/45">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Repeated Ingredient</TableHead>
                      <TableHead>Dominant Signal</TableHead>
                      <TableHead className="text-right">Branches</TableHead>
                      <TableHead className="text-right">Leakage</TableHead>
                      <TableHead>Last Seen</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.recurringIngredients.length > 0 ? (
                      data.recurringIngredients.map((row) => (
                        <TableRow key={row.ingredientId}>
                          <TableCell className="font-medium">{row.ingredientName}</TableCell>
                          <TableCell>{row.dominantSignal ?? "—"}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.branchCount}</TableCell>
                          <TableCell className="text-right tabular-nums">${row.totalLeakageAud.toFixed(0)}</TableCell>
                          <TableCell>{row.lastSeenWeek ?? "—"}</TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                          No cross-branch recurring ingredient issues detected in the selected window.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
