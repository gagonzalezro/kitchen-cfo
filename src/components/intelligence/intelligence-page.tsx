"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, Brain, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/lib/auth-client";
import { useLocalAiAvailability } from "@/hooks/use-local-ai-availability";
import { AdminEmptyState } from "@/components/admin/empty-state";
import { AdminPageHeader } from "@/components/admin/page-header";
import { AdminSavedViews } from "@/components/admin/saved-views";
import { TableSkeleton } from "@/components/admin/table-skeleton";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { LocalAiSummaryCard } from "@/components/ai/local-ai-summary-card";
import { IntelligenceTrendChart } from "@/components/intelligence/intelligence-trend-chart";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import type {
  ActionMemorySnapshot,
  IngredientIntelligenceResult,
  IngredientIntelligenceRow,
  SupplierScorecardResult,
  SupplierScorecardRow,
} from "@/services/intelligence/types";

type IntelligenceView = "ingredients" | "suppliers" | "memory";
type WeeksOption = "8" | "12" | "26";

const VIEW_OPTIONS = [
  {
    value: "ingredients" as IntelligenceView,
    label: "Ingredients",
    description: "Recurring leakage, waste and purchasing pressure by ingredient.",
  },
  {
    value: "suppliers" as IntelligenceView,
    label: "Suppliers",
    description: "Price stability and spend concentration without turning ProfitLens into procurement software.",
  },
  {
    value: "memory" as IntelligenceView,
    label: "Action Memory",
    description: "Track what the team decided to watch, accept, resolve or ignore.",
  },
] as const;

function exportCsv(type: string) {
  window.location.href = `/api/admin/export?type=${type}`;
}

function signalLabel(value: IngredientIntelligenceRow["dominantSignal"]) {
  switch (value) {
    case "price_variance":
      return "Price";
    case "purchase_anomaly":
      return "Purchases";
    case "usage_drift":
      return "Usage";
    case "waste":
      return "Waste";
    case "prep_loss":
      return "Prep loss";
    default:
      return "—";
  }
}

function memoryVariant(status: ActionMemorySnapshot["status"] | undefined) {
  switch (status) {
    case "RESOLVED":
      return "default" as const;
    case "ACCEPTED":
      return "secondary" as const;
    case "FALSE_POSITIVE":
      return "outline" as const;
    case "WATCH":
      return "secondary" as const;
    default:
      return "outline" as const;
  }
}

function riskVariant(risk: SupplierScorecardRow["risk"]) {
  switch (risk) {
    case "critical":
      return "destructive" as const;
    case "watch":
      return "secondary" as const;
    default:
      return "default" as const;
  }
}

function MemoryEditorDialog({
  open,
  memory,
  saving,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  memory: ActionMemorySnapshot | null;
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (status: ActionMemorySnapshot["status"], note: string) => Promise<void>;
}) {
  const [status, setStatus] = useState<ActionMemorySnapshot["status"]>(
    () => memory?.status ?? "WATCH",
  );
  const [note, setNote] = useState(() => memory?.note ?? "");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Update Action Memory</DialogTitle>
        </DialogHeader>

        {memory ? (
          <div className="flex flex-col gap-4">
            <div className="rounded-lg border border-border/50 bg-muted/20 px-3 py-2">
              <p className="text-sm font-medium">{memory.title}</p>
              <p className="text-xs text-muted-foreground">{memory.entityName}</p>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="memory-status">Status</Label>
              <Select value={status} onValueChange={(value) => setStatus(value as ActionMemorySnapshot["status"])}>
                <SelectTrigger id="memory-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="WATCH">Watch</SelectItem>
                  <SelectItem value="ACCEPTED">Accepted</SelectItem>
                  <SelectItem value="RESOLVED">Resolved</SelectItem>
                  <SelectItem value="FALSE_POSITIVE">False positive</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="memory-note">Note</Label>
              <Textarea
                id="memory-note"
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Add a short decision note"
              />
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button disabled={!memory || saving} onClick={() => void onSubmit(status, note)}>
            {saving ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function IntelligencePage() {
  const session = useSession();
  const [view, setView] = useState<IntelligenceView>("ingredients");
  const [weeks, setWeeks] = useState<WeeksOption>("12");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [ingredientData, setIngredientData] = useState<IngredientIntelligenceResult | null>(null);
  const [supplierData, setSupplierData] = useState<SupplierScorecardResult | null>(null);
  const [memories, setMemories] = useState<ActionMemorySnapshot[]>([]);
  const [summary, setSummary] = useState<string | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [selectedIngredientId, setSelectedIngredientId] = useState<string | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [editingMemory, setEditingMemory] = useState<ActionMemorySnapshot | null>(null);
  const localAi = useLocalAiAvailability(!session.isPending && Boolean(session.data));

  const loadData = useCallback(async (targetWeeks: WeeksOption = weeks) => {
    setLoading(true);
    try {
      const [ingredientsRes, suppliersRes, memoryRes] = await Promise.all([
        fetch(`/api/admin/intelligence/ingredients?weeks=${targetWeeks}`, { cache: "no-store" }),
        fetch(`/api/admin/intelligence/suppliers?weeks=${targetWeeks}`, { cache: "no-store" }),
        fetch("/api/admin/action-memory", { cache: "no-store" }),
      ]);

      if (!ingredientsRes.ok || !suppliersRes.ok || !memoryRes.ok) {
        throw new Error("Failed to load intelligence data");
      }

      const [ingredients, suppliers, memoryRows] = await Promise.all([
        ingredientsRes.json() as Promise<IngredientIntelligenceResult>,
        suppliersRes.json() as Promise<SupplierScorecardResult>,
        memoryRes.json() as Promise<ActionMemorySnapshot[]>,
      ]);

      setIngredientData(ingredients);
      setSupplierData(suppliers);
      setMemories(memoryRows);
      setSelectedIngredientId((current) => current ?? ingredients.rows[0]?.ingredientId ?? null);
      setSelectedSupplierId((current) => current ?? suppliers.rows[0]?.supplierId ?? null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load intelligence");
    } finally {
      setLoading(false);
    }
  }, [weeks]);

  const loadSummary = useCallback(async (
    targetView: IntelligenceView = view,
    targetWeeks: WeeksOption = weeks,
  ) => {
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const response = await fetch(
        `/api/admin/intelligence/summary?view=${targetView}&weeks=${targetWeeks}`,
        { cache: "no-store" },
      );
      const payload = (await response.json()) as { summary?: string; error?: string };

      if (!response.ok || !payload.summary) {
        throw new Error(payload.error ?? "Failed to generate intelligence summary");
      }

      setSummary(payload.summary);
    } catch (error) {
      setSummary(null);
      setSummaryError(
        error instanceof Error ? error.message : "Failed to generate intelligence summary",
      );
    } finally {
      setSummaryLoading(false);
    }
  }, [view, weeks]);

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

  async function refreshAfterMutation() {
    await loadData();
  }

  async function trackIngredient(row: IngredientIntelligenceRow) {
    const memoryKey = `ingredient:${row.ingredientId}`;
    setSavingKey(memoryKey);
    try {
      const firstSeenWeek =
        row.series.find((point) => point.totalLeakageAud > 0)?.weekStart ?? null;
      const response = await fetch("/api/admin/action-memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "INGREDIENT",
          memoryKey,
          title: `${row.ingredientName} recurring leakage`,
          entityId: row.ingredientId,
          entityName: row.ingredientName,
          impactAud: row.totalLeakageAud,
          occurrences: row.occurrences,
          firstSeenWeek,
          lastSeenWeek: row.lastSeenWeek,
          metadata: {
            dominantSignal: row.dominantSignal,
            weeksFlagged: row.weeksFlagged,
          },
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to save action memory");
      }

      toast.success("Ingredient added to Action Memory");
      await refreshAfterMutation();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save action memory");
    } finally {
      setSavingKey(null);
    }
  }

  async function trackSupplier(row: SupplierScorecardRow) {
    const memoryKey = `supplier:${row.supplierId}`;
    setSavingKey(memoryKey);
    try {
      const response = await fetch("/api/admin/action-memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "SUPPLIER",
          memoryKey,
          title: `${row.supplierName} price volatility`,
          entityId: row.supplierId,
          entityName: row.supplierName,
          impactAud: row.totalSpendAud,
          occurrences: row.priceIncreaseCount || row.invoiceCount,
          lastSeenWeek: row.series[row.series.length - 1]?.weekStart ?? null,
          metadata: {
            risk: row.risk,
            averageAbsPriceChangePct: row.averageAbsPriceChangePct,
          },
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to save supplier memory");
      }

      toast.success("Supplier added to Action Memory");
      await refreshAfterMutation();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to save action memory");
    } finally {
      setSavingKey(null);
    }
  }

  async function updateMemory(status: ActionMemorySnapshot["status"], note: string) {
    if (!editingMemory) return;

    setSavingKey(editingMemory.id);
    try {
      const response = await fetch("/api/admin/action-memory", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingMemory.id,
          status,
          note,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to update action memory");
      }

      toast.success("Action Memory updated");
      setEditingMemory(null);
      await refreshAfterMutation();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to update action memory");
    } finally {
      setSavingKey(null);
    }
  }

  const filteredIngredients =
    ingredientData?.rows.filter((row) =>
      row.ingredientName.toLowerCase().includes(search.toLowerCase()),
    ) ?? [];
  const filteredSuppliers =
    supplierData?.rows.filter((row) =>
      row.supplierName.toLowerCase().includes(search.toLowerCase()),
    ) ?? [];
  const filteredMemories = memories.filter((row) =>
    row.title.toLowerCase().includes(search.toLowerCase()) ||
    row.entityName.toLowerCase().includes(search.toLowerCase()),
  );

  const selectedIngredient =
    filteredIngredients.find((row) => row.ingredientId === selectedIngredientId) ??
    filteredIngredients[0] ??
    null;
  const selectedSupplier =
    filteredSuppliers.find((row) => row.supplierId === selectedSupplierId) ??
    filteredSuppliers[0] ??
    null;

  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Intelligence Layer"
        title="Intelligence"
        description="Turn weekly reports into persistent learning: ingredient trends, supplier scorecards and action memory."
        action={
          <Button variant="outline" onClick={() => exportCsv(view === "suppliers" ? "supplier-scorecards" : view === "memory" ? "action-memory" : "ingredient-intelligence")}>
            <Download data-icon="inline-start" />
            Export CSV
          </Button>
        }
        metrics={
          view === "suppliers"
            ? [
                {
                  label: "Suppliers",
                  value: supplierData?.summary.trackedSuppliers ?? 0,
                  description: "active supplier scorecards",
                },
                {
                  label: "High Risk",
                  value: supplierData?.summary.highRiskSuppliers ?? 0,
                  description: "suppliers requiring attention",
                },
                {
                  label: "Tracked Spend",
                  value: supplierData ? `$${supplierData.summary.totalSpendAud.toFixed(0)}` : "$0",
                  description: `${supplierData?.weeks ?? 0}-week purchasing window`,
                },
                {
                  label: "Avg Health",
                  value: supplierData?.summary.averageHealthScore ?? 0,
                  description: "scorecard health score",
                },
              ]
            : view === "memory"
              ? [
                  {
                    label: "Entries",
                    value: memories.length,
                    description: "tracked items with decisions",
                  },
                  {
                    label: "Watching",
                    value: memories.filter((row) => row.status === "WATCH").length,
                    description: "still unresolved",
                  },
                  {
                    label: "Resolved",
                    value: memories.filter((row) => row.status === "RESOLVED").length,
                    description: "closed loops",
                  },
                  {
                    label: "Accepted/False",
                    value:
                      memories.filter((row) =>
                        row.status === "ACCEPTED" || row.status === "FALSE_POSITIVE",
                      ).length,
                    description: "documented decisions",
                  },
                ]
              : [
                  {
                    label: "Tracked",
                    value: ingredientData?.summary.trackedIngredients ?? 0,
                    description: "ingredients with meaningful signals",
                  },
                  {
                    label: "Recurring",
                    value: ingredientData?.summary.recurringIngredients ?? 0,
                    description: "ingredients repeating across weeks",
                  },
                  {
                    label: "Leakage",
                    value: ingredientData ? `$${ingredientData.summary.totalLeakageAud.toFixed(0)}` : "$0",
                    description: `${ingredientData?.weeks ?? 0}-week recoverable leakage`,
                  },
                  {
                    label: "Waste Pressure",
                    value: ingredientData ? `$${ingredientData.summary.wasteLeakageAud.toFixed(0)}` : "$0",
                    description: "waste + prep loss exposure",
                  },
                ]
        }
      />

      <LocalAiSummaryCard
        title={
          view === "suppliers"
            ? "Supplier summary"
            : view === "memory"
              ? "Action memory summary"
              : "Ingredient summary"
        }
        description="Short local-model readout layered on top of the deterministic intelligence views."
        summary={summary}
        loading={summaryLoading}
        error={summaryError}
        onRefresh={() => void loadSummary()}
        disabledReason={!localAi.checking && !localAi.available ? localAi.error : null}
      />

      <div className="flex flex-col gap-6">
        <AdminSavedViews
          value={view}
          onValueChange={(nextValue) => {
            const nextView = nextValue as IntelligenceView;
            setView(nextView);
            setSummary(null);
            if (localAi.available) {
              void loadSummary(nextView, weeks);
            }
          }}
          options={VIEW_OPTIONS.map((option) => ({
            ...option,
            count:
              option.value === "ingredients"
                ? ingredientData?.rows.length
                : option.value === "suppliers"
                  ? supplierData?.rows.length
                  : memories.length,
          }))}
          label="Intelligence View"
        />

        <Card className="gap-0 rounded-xl border-border/45 bg-card/40 py-0 shadow-none backdrop-blur-sm">
          <CardContent className="px-0 py-0">
            <TableToolbar
              title={view === "ingredients" ? "Ingredient trends" : view === "suppliers" ? "Supplier scorecards" : "Action memory"}
              count={
                view === "ingredients"
                  ? filteredIngredients.length
                  : view === "suppliers"
                    ? filteredSuppliers.length
                    : filteredMemories.length
              }
              searchPlaceholder={view === "suppliers" ? "Search supplier..." : "Search..."}
              searchValue={search}
              onSearch={setSearch}
              filters={
                <Select
                  value={weeks}
                  onValueChange={(value) => {
                    const nextValue = value as WeeksOption;
                    setWeeks(nextValue);
                    void loadData(nextValue);
                    if (localAi.available) {
                      void loadSummary(view, nextValue);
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
                <TableSkeleton columns={7} />
              </div>
            ) : view === "ingredients" ? (
              filteredIngredients.length > 0 && selectedIngredient ? (
                <div className="flex flex-col gap-6 px-6 pb-6">
                  <IntelligenceTrendChart
                    title={`${selectedIngredient.ingredientName} trend`}
                    description="Leakage by week split into the main signals already detected by ProfitLens."
                    data={selectedIngredient.series.map((point) => ({
                      label: point.weekStart.slice(5),
                      priceAud: point.priceAud,
                      purchaseAud: point.purchaseAud,
                      usageAud: point.usageAud,
                      wasteAud: point.wasteAud + point.prepLossAud,
                    }))}
                    xKey="label"
                    emptyMessage="No trend data available yet."
                    series={[
                      { key: "priceAud", label: "Price", color: "var(--primary)" },
                      { key: "purchaseAud", label: "Purchases", color: "var(--chart-3, #f59e0b)" },
                      { key: "usageAud", label: "Usage", color: "var(--chart-2, #16a34a)" },
                      { key: "wasteAud", label: "Waste", color: "var(--destructive)" },
                    ]}
                  />

                  <div className="overflow-x-auto rounded-xl border border-border/45">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Ingredient</TableHead>
                          <TableHead>Signal</TableHead>
                          <TableHead className="text-right">Weeks</TableHead>
                          <TableHead className="text-right">Leakage</TableHead>
                          <TableHead className="text-right">Waste</TableHead>
                          <TableHead>Memory</TableHead>
                          <TableHead className="text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredIngredients.map((row) => (
                          <TableRow
                            key={row.ingredientId}
                            className={row.ingredientId === selectedIngredient.ingredientId ? "bg-muted/20" : undefined}
                            onClick={() => setSelectedIngredientId(row.ingredientId)}
                          >
                            <TableCell>
                              <div className="flex flex-col gap-1">
                                <span className="font-medium">{row.ingredientName}</span>
                                <span className="text-xs text-muted-foreground">{row.trend}</span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge variant="outline">{signalLabel(row.dominantSignal)}</Badge>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{row.weeksFlagged}</TableCell>
                            <TableCell className="text-right tabular-nums">${row.totalLeakageAud.toFixed(0)}</TableCell>
                            <TableCell className="text-right tabular-nums">
                              ${(row.totalWasteAud + row.totalPrepLossAud).toFixed(0)}
                            </TableCell>
                            <TableCell>
                              {row.memory ? (
                                <Badge variant={memoryVariant(row.memory.status)}>{row.memory.status}</Badge>
                              ) : (
                                <span className="text-xs text-muted-foreground">Not tracked</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              {row.memory ? (
                                <Button variant="ghost" size="sm" onClick={() => setEditingMemory(row.memory)}>
                                  Review
                                </Button>
                              ) : (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={savingKey === `ingredient:${row.ingredientId}`}
                                  onClick={() => void trackIngredient(row)}
                                >
                                  {savingKey === `ingredient:${row.ingredientId}` ? (
                                    <Loader2 data-icon="inline-start" className="animate-spin" />
                                  ) : (
                                    <Archive data-icon="inline-start" />
                                  )}
                                  Track
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ) : (
                <div className="px-6 pb-6">
                  <AdminEmptyState
                    title="No ingredient trends yet"
                    description="Generate more reports to build recurring leakage intelligence by ingredient."
                    reason="Ingredient signals accumulate across multiple report runs."
                    impact="Recurring leakage, waste pressure, and price drift cannot be identified with fewer than two reports."
                    action={{ label: "Generate a report", href: "/admin/reports" }}
                  />
                </div>
              )
            ) : view === "suppliers" ? (
              filteredSuppliers.length > 0 && selectedSupplier ? (
                <div className="flex flex-col gap-6 px-6 pb-6">
                  <IntelligenceTrendChart
                    title={`${selectedSupplier.supplierName} spend trend`}
                    description="Weekly spend view for the selected supplier plus volatility risk context."
                    data={selectedSupplier.series.map((point) => ({
                      label: point.weekStart.slice(5),
                      spendAud: point.spendAud,
                    }))}
                    xKey="label"
                    emptyMessage="No purchasing trend data available yet."
                    series={[{ key: "spendAud", label: "Spend", color: "var(--primary)" }]}
                  />

                  <div className="overflow-x-auto rounded-xl border border-border/45">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Supplier</TableHead>
                          <TableHead>Risk</TableHead>
                          <TableHead className="text-right">Spend</TableHead>
                          <TableHead className="text-right">Volatility</TableHead>
                          <TableHead className="text-right">Events</TableHead>
                          <TableHead>Memory</TableHead>
                          <TableHead className="text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredSuppliers.map((row) => (
                          <TableRow
                            key={row.supplierId}
                            className={row.supplierId === selectedSupplier.supplierId ? "bg-muted/20" : undefined}
                            onClick={() => setSelectedSupplierId(row.supplierId)}
                          >
                            <TableCell>
                              <div className="flex flex-col gap-1">
                                <span className="font-medium">{row.supplierName}</span>
                                <span className="text-xs text-muted-foreground">
                                  {row.topIngredients.join(", ") || "No ingredients yet"}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell>
                              <Badge variant={riskVariant(row.risk)}>{row.risk}</Badge>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">${row.totalSpendAud.toFixed(0)}</TableCell>
                            <TableCell className="text-right tabular-nums">{row.averageAbsPriceChangePct.toFixed(1)}%</TableCell>
                            <TableCell className="text-right tabular-nums">{row.priceIncreaseCount}</TableCell>
                            <TableCell>
                              {row.memory ? (
                                <Badge variant={memoryVariant(row.memory.status)}>{row.memory.status}</Badge>
                              ) : (
                                <span className="text-xs text-muted-foreground">Not tracked</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              {row.memory ? (
                                <Button variant="ghost" size="sm" onClick={() => setEditingMemory(row.memory)}>
                                  Review
                                </Button>
                              ) : (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  disabled={savingKey === `supplier:${row.supplierId}`}
                                  onClick={() => void trackSupplier(row)}
                                >
                                  {savingKey === `supplier:${row.supplierId}` ? (
                                    <Loader2 data-icon="inline-start" className="animate-spin" />
                                  ) : (
                                    <Archive data-icon="inline-start" />
                                  )}
                                  Track
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ) : (
                <div className="px-6 pb-6">
                  <AdminEmptyState
                    title="No supplier scorecards yet"
                    description="Import more purchase history to score supplier stability and spend concentration."
                    reason="Supplier scorecards require at least two purchase batches from the same supplier."
                    impact="Price volatility, spend concentration, and supplier risk cannot be assessed without purchase history."
                    action={{ label: "Upload invoices", href: "/admin/intake" }}
                  />
                </div>
              )
            ) : filteredMemories.length > 0 ? (
              <div className="overflow-x-auto px-6 pb-6">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Title</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Impact</TableHead>
                      <TableHead className="text-right">Occurrences</TableHead>
                      <TableHead>Last Seen</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredMemories.map((memory) => (
                      <TableRow key={memory.id}>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <span className="font-medium">{memory.title}</span>
                            <span className="text-xs text-muted-foreground">{memory.entityName}</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={memoryVariant(memory.status)}>{memory.status}</Badge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">${memory.impactAud.toFixed(0)}</TableCell>
                        <TableCell className="text-right tabular-nums">{memory.occurrences}</TableCell>
                        <TableCell>{memory.lastSeenWeek ?? "—"}</TableCell>
                        <TableCell className="text-right">
                          <Button variant="ghost" size="sm" onClick={() => setEditingMemory(memory)}>
                            Review
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="px-6 pb-6">
                <AdminEmptyState
                  icon={<Brain />}
                  title="No Action Memory entries"
                  description="Track an ingredient or supplier from the Ingredients or Suppliers views to keep team decisions visible over time."
                  reason="No ingredients or suppliers have been added to Action Memory yet."
                  impact="Recurring signals will not carry decision context between weekly reports."
                />
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <MemoryEditorDialog
        key={editingMemory?.id ?? "empty"}
        open={editingMemory !== null}
        memory={editingMemory}
        saving={savingKey === editingMemory?.id}
        onOpenChange={(open) => {
          if (!open) {
            setEditingMemory(null);
          }
        }}
        onSubmit={updateMemory}
      />
    </div>
  );
}
