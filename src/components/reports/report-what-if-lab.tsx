"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  FlaskConical,
  Play,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type {
  WhatIfAssumption,
  WhatIfOption,
  WhatIfProjection,
  WhatIfScenarioRecord,
  WhatIfSupplierOption,
} from "@/domain/what-if/types";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { ReportPanel } from "@/components/reports/report-panel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatAud, formatPct } from "@/lib/format";
import { cn } from "@/lib/utils";

type WhatIfLabResponse = {
  baselineMetrics: WeeklyMetricsJSON;
  baselineSource: "snapshot" | "live_rebuild";
  ingredientOptions: WhatIfOption[];
  posItemOptions: WhatIfOption[];
  supplierOptions: WhatIfSupplierOption[];
  scenarios: WhatIfScenarioRecord[];
};

type ReportWhatIfLabProps = {
  reportId: string;
  baselineMetrics: WeeklyMetricsJSON;
};

type AssumptionType = WhatIfAssumption["type"];

type ProjectionPayload = {
  baselineMetrics: WeeklyMetricsJSON;
  baselineSource: "snapshot" | "live_rebuild";
  projection: WhatIfProjection;
};

const ASSUMPTION_TYPE_OPTIONS: Array<{ value: AssumptionType; label: string }> = [
  { value: "ingredient_price", label: "Ingredient unit cost" },
  { value: "portion_change", label: "Portion change" },
  { value: "menu_price", label: "Menu price" },
  { value: "supplier_change", label: "Supplier switch" },
  { value: "food_cost_target", label: "Food cost target" },
];

function makeClientId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `assumption-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function findOptionLabel(options: WhatIfOption[], id: string) {
  return options.find((option) => option.id === id)?.name ?? "Unknown";
}

function describeAssumption(
  assumption: WhatIfAssumption,
  ingredientOptions: WhatIfOption[],
  posItemOptions: WhatIfOption[],
) {
  switch (assumption.type) {
    case "ingredient_price":
      return `${findOptionLabel(ingredientOptions, assumption.ingredientId)} -> ${formatAud(assumption.nextUnitCost)}`;
    case "portion_change":
      return `${findOptionLabel(ingredientOptions, assumption.ingredientId)} -> ${assumption.deltaPct > 0 ? "+" : ""}${formatPct(assumption.deltaPct)}`;
    case "ingredient_yield":
      return `${findOptionLabel(ingredientOptions, assumption.ingredientId)} -> ${formatPct(assumption.nextYieldPct)}`;
    case "menu_price":
      return `${findOptionLabel(posItemOptions, assumption.posItemId)} -> ${assumption.deltaPct > 0 ? "+" : ""}${formatPct(assumption.deltaPct)}`;
    case "supplier_change":
      return `${findOptionLabel(ingredientOptions, assumption.ingredientId)} -> ${formatAud(assumption.nextUnitCost)}${assumption.supplierLabel ? ` (${assumption.supplierLabel})` : ""}${assumption.supplierSource === "pack_price" ? " · pack price" : assumption.supplierSource === "purchase_history" ? " · last purchase" : ""}`;
    case "sales_volume":
      return `${findOptionLabel(posItemOptions, assumption.posItemId)} -> ${assumption.deltaPct > 0 ? "+" : ""}${formatPct(assumption.deltaPct)}`;
    case "food_cost_target":
      return `Target -> ${formatPct(assumption.nextTargetPct)}`;
  }
}

function metricDeltaTone(value: number) {
  if (value < 0) return "text-emerald-400";
  if (value > 0) return "text-amber-300";
  return "text-muted-foreground";
}

export function ReportWhatIfLab({
  reportId,
  baselineMetrics,
}: ReportWhatIfLabProps) {
  const [loading, setLoading] = useState(true);
  const [baselineSource, setBaselineSource] = useState<"snapshot" | "live_rebuild">("snapshot");
  const [ingredientOptions, setIngredientOptions] = useState<WhatIfOption[]>([]);
  const [posItemOptions, setPosItemOptions] = useState<WhatIfOption[]>([]);
  const [supplierOptions, setSupplierOptions] = useState<WhatIfSupplierOption[]>([]);
  const [scenarios, setScenarios] = useState<WhatIfScenarioRecord[]>([]);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [name, setName] = useState("Margin recovery");
  const [notes, setNotes] = useState("");
  const [assumptions, setAssumptions] = useState<WhatIfAssumption[]>([]);
  const [projection, setProjection] = useState<WhatIfProjection | null>(null);
  const [simulating, setSimulating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingScenarioId, setDeletingScenarioId] = useState<string | null>(null);
  const [draftType, setDraftType] = useState<AssumptionType>("ingredient_price");
  const [draftIngredientId, setDraftIngredientId] = useState("");
  const [draftPosItemId, setDraftPosItemId] = useState("");
  const [draftSupplierOptionId, setDraftSupplierOptionId] = useState("");
  const [draftValue, setDraftValue] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/reports/${reportId}/what-if`);
      const data = (await response.json()) as WhatIfLabResponse | { error?: string };
      if (!response.ok) {
        toast.error("Failed to load What-If lab");
        return;
      }

      const payload = data as WhatIfLabResponse;
      setBaselineSource(payload.baselineSource);
      setIngredientOptions(payload.ingredientOptions);
      setPosItemOptions(payload.posItemOptions);
      setSupplierOptions(payload.supplierOptions);
      setScenarios(payload.scenarios);
    } catch {
      toast.error("Failed to load What-If lab");
    } finally {
      setLoading(false);
    }
  }, [reportId]);

  useEffect(() => {
    void load();
  }, [load]);

  const availableSupplierOptions = useMemo(
    () => supplierOptions.filter((option) => option.ingredientId === draftIngredientId),
    [draftIngredientId, supplierOptions],
  );

  useEffect(() => {
    if (draftType !== "supplier_change") {
      setDraftSupplierOptionId("");
      return;
    }

    if (
      draftSupplierOptionId &&
      !availableSupplierOptions.some((option) => option.id === draftSupplierOptionId)
    ) {
      setDraftSupplierOptionId("");
      setDraftValue("");
    }
  }, [availableSupplierOptions, draftSupplierOptionId, draftType]);

  const canAddAssumption = useMemo(() => {
    if (draftType === "food_cost_target") {
      return draftValue.trim().length > 0;
    }
    if (draftType === "supplier_change") {
      return (
        Boolean(draftIngredientId) &&
        Boolean(draftSupplierOptionId) &&
        draftValue.trim().length > 0
      );
    }
    if (
      draftType === "ingredient_price" ||
      draftType === "ingredient_yield" ||
      draftType === "portion_change"
    ) {
      return Boolean(draftIngredientId) && draftValue.trim().length > 0;
    }
    return Boolean(draftPosItemId) && draftValue.trim().length > 0;
  }, [
    draftIngredientId,
    draftPosItemId,
    draftSupplierOptionId,
    draftType,
    draftValue,
  ]);

  const comparisonRows = useMemo(
    () =>
      projection
        ? [
            {
              label: "Sales",
              baseline: formatAud(baselineMetrics.salesTotal),
              projected: formatAud(projection.projectedMetrics.salesTotal),
              delta: formatAud(projection.delta.salesTotal),
              positiveDirection: "up",
            },
            {
              label: "Food cost",
              baseline: formatPct(baselineMetrics.foodCostRealPct),
              projected: formatPct(projection.projectedMetrics.foodCostRealPct),
              delta: `${projection.delta.foodCostRealPct > 0 ? "+" : ""}${formatPct(projection.delta.foodCostRealPct)}`,
              positiveDirection: "down",
            },
            {
              label: "Variance",
              baseline: formatAud(baselineMetrics.varianceAud),
              projected: formatAud(projection.projectedMetrics.varianceAud),
              delta: formatAud(projection.delta.varianceAud),
              positiveDirection: "down",
            },
            {
              label: "Recoverable",
              baseline: formatAud(baselineMetrics.recoverableMarginAud ?? baselineMetrics.potentialSavingsAud),
              projected: formatAud(projection.projectedMetrics.recoverableMarginAud ?? projection.projectedMetrics.potentialSavingsAud),
              delta: formatAud(projection.delta.recoverableMarginAud),
              positiveDirection: "up",
            },
          ]
        : [],
    [baselineMetrics, projection],
  );

  function resetDraft() {
    setDraftIngredientId("");
    setDraftPosItemId("");
    setDraftSupplierOptionId("");
    setDraftValue("");
  }

  function resetScenario() {
    setActiveScenarioId(null);
    setName("Margin recovery");
    setNotes("");
    setAssumptions([]);
    setProjection(null);
    resetDraft();
  }

  function addAssumption() {
    if (!canAddAssumption) return;

    const numericValue = Number(draftValue);
    if (Number.isNaN(numericValue)) {
      toast.error("Enter a valid numeric value");
      return;
    }

    const id = makeClientId();
    let nextAssumption: WhatIfAssumption;

    switch (draftType) {
      case "ingredient_price":
        nextAssumption = {
          id,
          type: draftType,
          ingredientId: draftIngredientId,
          nextUnitCost: numericValue,
        };
        break;
      case "ingredient_yield":
        nextAssumption = {
          id,
          type: draftType,
          ingredientId: draftIngredientId,
          nextYieldPct: numericValue,
        };
        break;
      case "portion_change":
        nextAssumption = {
          id,
          type: draftType,
          ingredientId: draftIngredientId,
          deltaPct: numericValue,
        };
        break;
      case "menu_price":
        nextAssumption = {
          id,
          type: draftType,
          posItemId: draftPosItemId,
          deltaPct: numericValue,
        };
        break;
      case "supplier_change":
        {
          const selectedSupplier = supplierOptions.find(
            (option) => option.id === draftSupplierOptionId,
          );
          if (!selectedSupplier) {
            toast.error("Choose a supplier option");
            return;
          }

        nextAssumption = {
          id,
          type: draftType,
          ingredientId: draftIngredientId,
          supplierId: selectedSupplier.supplierId,
          nextUnitCost: numericValue,
          supplierLabel: selectedSupplier.supplierName,
          supplierSource: selectedSupplier.source,
        };
        break;
        }
      case "sales_volume":
        nextAssumption = {
          id,
          type: draftType,
          posItemId: draftPosItemId,
          deltaPct: numericValue,
        };
        break;
      case "food_cost_target":
        nextAssumption = {
          id,
          type: draftType,
          nextTargetPct: numericValue,
        };
        break;
    }

    setAssumptions((current) => [...current, nextAssumption]);
    setProjection(null);
    resetDraft();
  }

  function removeAssumption(id: string) {
    setAssumptions((current) => current.filter((assumption) => assumption.id !== id));
    setProjection(null);
  }

  function handleSupplierOptionChange(optionId: string) {
    const selectedOption = supplierOptions.find((option) => option.id === optionId);
    setDraftSupplierOptionId(optionId);
    if (selectedOption) {
      setDraftValue(String(selectedOption.nextUnitCost));
    }
  }

  async function simulateScenario() {
    if (assumptions.length === 0) {
      toast.error("Add at least one assumption");
      return;
    }

    setSimulating(true);
    try {
      const response = await fetch(`/api/reports/${reportId}/what-if/simulate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assumptions }),
      });
      const data = (await response.json()) as ProjectionPayload | { error?: string };

      if (!response.ok) {
        toast.error((data as { error?: string }).error ?? "Failed to simulate scenario");
        return;
      }

      const payload = data as ProjectionPayload;
      setBaselineSource(payload.baselineSource);
      setProjection(payload.projection);
      toast.success("Projection updated");
    } catch {
      toast.error("Failed to simulate scenario");
    } finally {
      setSimulating(false);
    }
  }

  async function saveScenario() {
    if (assumptions.length === 0) {
      toast.error("Add at least one assumption");
      return;
    }
    if (!name.trim()) {
      toast.error("Scenario name is required");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(
        activeScenarioId
          ? `/api/reports/${reportId}/what-if/${activeScenarioId}`
          : `/api/reports/${reportId}/what-if`,
        {
          method: activeScenarioId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            notes: notes.trim() || undefined,
            assumptions,
          }),
        },
      );

      const data = (await response.json()) as
        | { scenario: WhatIfScenarioRecord; baselineSource: "snapshot" | "live_rebuild" }
        | { error?: string };

      if (!response.ok) {
        toast.error((data as { error?: string }).error ?? "Failed to save scenario");
        return;
      }

      const payload = data as {
        scenario: WhatIfScenarioRecord;
        baselineSource: "snapshot" | "live_rebuild";
      };
      setBaselineSource(payload.baselineSource);
      setProjection(payload.scenario.projection);
      setActiveScenarioId(payload.scenario.id);
      setScenarios((current) => {
        const withoutCurrent = current.filter((scenario) => scenario.id !== payload.scenario.id);
        return [payload.scenario, ...withoutCurrent];
      });
      toast.success(activeScenarioId ? "Scenario updated" : "Scenario saved");
    } catch {
      toast.error("Failed to save scenario");
    } finally {
      setSaving(false);
    }
  }

  function loadScenario(scenario: WhatIfScenarioRecord) {
    setActiveScenarioId(scenario.id);
    setName(scenario.name);
    setNotes(scenario.notes ?? "");
    setAssumptions(scenario.assumptions);
    setProjection(scenario.projection);
  }

  async function deleteScenario(scenarioId: string) {
    setDeletingScenarioId(scenarioId);
    try {
      const response = await fetch(`/api/reports/${reportId}/what-if/${scenarioId}`, {
        method: "DELETE",
      });
      const data = (await response.json()) as { error?: string };

      if (!response.ok) {
        toast.error(data.error ?? "Failed to delete scenario");
        return;
      }

      setScenarios((current) => current.filter((scenario) => scenario.id !== scenarioId));
      if (activeScenarioId === scenarioId) {
        resetScenario();
      }
      toast.success("Scenario deleted");
    } catch {
      toast.error("Failed to delete scenario");
    } finally {
      setDeletingScenarioId(null);
    }
  }

  return (
    <ReportPanel
      icon={FlaskConical}
      title="Strategy lab"
      description="Run deterministic What-If scenarios on top of this report without altering the historical report itself."
      className="border-border/45 bg-card/30"
      action={
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={resetScenario}>
            <RotateCcw data-icon="inline-start" />
            New scenario
          </Button>
          <Button size="sm" onClick={simulateScenario} disabled={simulating || assumptions.length === 0}>
            <Play data-icon="inline-start" />
            {simulating ? "Running..." : "Run projection"}
          </Button>
        </div>
      }
    >
      {baselineSource === "live_rebuild" ? (
        <Alert className="border-amber-400/25 bg-amber-400/8 text-amber-100">
          <AlertTriangle />
          <AlertTitle>Legacy baseline</AlertTitle>
          <AlertDescription>
            This report predates embedded What-If snapshots, so the lab rebuilt its baseline from live data plus the saved price snapshot.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.12fr)_minmax(20rem,0.88fr)]">
        <Card className="gap-0 border-border/50 bg-background/35 shadow-none">
          <CardHeader className="gap-3 border-b border-border/40 px-5 py-5">
            <CardTitle className="text-base tracking-[-0.02em]">Scenario editor</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 px-5 py-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="what-if-name">Scenario name</Label>
                <Input
                  id="what-if-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Margin recovery"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="what-if-type">Assumption type</Label>
                <Select value={draftType} onValueChange={(value) => setDraftType(value as AssumptionType)}>
                  <SelectTrigger id="what-if-type">
                    <SelectValue placeholder="Choose assumption type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {ASSUMPTION_TYPE_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="what-if-notes">Notes</Label>
              <Textarea
                id="what-if-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                rows={2}
                placeholder="Optional context for this hypothesis."
              />
            </div>

            <div className="rounded-2xl border border-border/45 bg-secondary/35 p-4">
              <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_10rem]">
                {(
                  draftType === "ingredient_price" ||
                  draftType === "ingredient_yield" ||
                  draftType === "portion_change" ||
                  draftType === "supplier_change"
                ) && (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="what-if-ingredient">Ingredient</Label>
                    <Select value={draftIngredientId} onValueChange={setDraftIngredientId}>
                      <SelectTrigger id="what-if-ingredient">
                        <SelectValue placeholder="Select ingredient" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {ingredientOptions.map((option) => (
                            <SelectItem key={option.id} value={option.id}>
                              {option.name}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {(draftType === "menu_price" || draftType === "sales_volume") && (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="what-if-pos-item">Menu item</Label>
                    <Select value={draftPosItemId} onValueChange={setDraftPosItemId}>
                      <SelectTrigger id="what-if-pos-item">
                        <SelectValue placeholder="Select menu item" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {posItemOptions.map((option) => (
                            <SelectItem key={option.id} value={option.id}>
                              {option.name}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {draftType === "supplier_change" && (
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="what-if-supplier">Supplier option</Label>
                    <Select
                      value={draftSupplierOptionId}
                      onValueChange={handleSupplierOptionChange}
                      disabled={!draftIngredientId || availableSupplierOptions.length === 0}
                    >
                      <SelectTrigger id="what-if-supplier">
                        <SelectValue
                          placeholder={
                            draftIngredientId
                              ? "Select supplier"
                              : "Select ingredient first"
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {availableSupplierOptions.map((option) => (
                            <SelectItem key={option.id} value={option.id}>
                              {option.supplierName} · {formatAud(option.nextUnitCost)}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    {draftIngredientId && availableSupplierOptions.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        No supplier evidence is available for this ingredient yet.
                      </p>
                    ) : null}
                    {draftSupplierOptionId ? (
                      <p className="text-xs text-muted-foreground">
                        {
                          supplierOptions.find((option) => option.id === draftSupplierOptionId)
                            ?.detail
                        }
                      </p>
                    ) : null}
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <Label htmlFor="what-if-value">
                    {draftType === "ingredient_price"
                      ? "New unit cost"
                      : draftType === "supplier_change"
                        ? "Supplier unit cost"
                      : draftType === "ingredient_yield"
                        ? "New yield %"
                        : draftType === "portion_change"
                          ? "Portion delta %"
                        : draftType === "food_cost_target"
                          ? "New target %"
                          : "Delta %"}
                  </Label>
                  <Input
                    id="what-if-value"
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    value={draftValue}
                    onChange={(event) => setDraftValue(event.target.value)}
                    placeholder={
                      draftType === "ingredient_price"
                        ? "18.50"
                        : draftType === "supplier_change"
                          ? "Preloaded from supplier evidence"
                        : draftType === "ingredient_yield"
                          ? "82"
                          : draftType === "portion_change"
                            ? "-8"
                          : draftType === "food_cost_target"
                            ? "29"
                            : "15"
                    }
                  />
                </div>

                <div className="flex items-end">
                  <Button className="w-full" onClick={addAssumption} disabled={!canAddAssumption}>
                    <ArrowRightLeft data-icon="inline-start" />
                    Add
                  </Button>
                </div>
              </div>
            </div>

            {assumptions.length > 0 ? (
              <div className="flex flex-col gap-2">
                {assumptions.map((assumption) => (
                  <div
                    key={assumption.id}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-border/45 bg-background/30 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">
                        {ASSUMPTION_TYPE_OPTIONS.find((option) => option.value === assumption.type)?.label}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {describeAssumption(assumption, ingredientOptions, posItemOptions)}
                      </p>
                    </div>
                    <Button variant="ghost" size="sm" onClick={() => removeAssumption(assumption.id)}>
                      <Trash2 data-icon="inline-start" />
                      Remove
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <Empty className="border-border/45 bg-background/20 py-8">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FlaskConical />
                  </EmptyMedia>
                  <EmptyTitle>No assumptions yet</EmptyTitle>
                  <EmptyDescription>
                    Add a cost, portion, menu price, supplier or target change before running a projection.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}

            <div className="flex flex-wrap gap-2">
              <Button onClick={saveScenario} disabled={saving || assumptions.length === 0}>
                <Save data-icon="inline-start" />
                {saving ? "Saving..." : activeScenarioId ? "Update scenario" : "Save scenario"}
              </Button>
              <Button variant="outline" onClick={resetScenario}>
                <RotateCcw data-icon="inline-start" />
                Reset
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="gap-0 border-border/50 bg-background/35 shadow-none">
          <CardHeader className="gap-3 border-b border-border/40 px-5 py-5">
            <CardTitle className="text-base tracking-[-0.02em]">Projection</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 px-5 py-5">
            {projection ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  {comparisonRows.map((row) => {
                    const isDeltaNegative = row.delta.includes("-");
                    const deltaTone =
                      row.positiveDirection === "down"
                        ? isDeltaNegative
                          ? "text-emerald-400"
                          : "text-amber-300"
                        : isDeltaNegative
                          ? "text-amber-300"
                          : "text-emerald-400";

                    return (
                      <div
                        key={row.label}
                        className="rounded-2xl border border-border/45 bg-secondary/30 px-4 py-3"
                      >
                        <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
                          {row.label}
                        </p>
                        <div className="mt-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs text-muted-foreground">Baseline</p>
                            <p className="text-sm font-medium">{row.baseline}</p>
                          </div>
                          <div className="min-w-0 text-right">
                            <p className="text-xs text-muted-foreground">Projected</p>
                            <p className="text-sm font-medium">{row.projected}</p>
                          </div>
                        </div>
                        <p className={cn("mt-3 text-sm font-medium", deltaTone)}>
                          Delta {row.delta}
                        </p>
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-2xl border border-border/45 bg-background/25 px-4 py-4">
                  <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">
                    Projected action focus
                  </p>
                  {projection.projectedActions.length > 0 ? (
                    <div className="mt-3 flex flex-col gap-2">
                      {projection.projectedActions.map((action) => (
                        <div
                          key={`${action.title}-${action.owner}`}
                          className="flex items-center justify-between gap-3 rounded-xl border border-border/35 bg-secondary/20 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium">{action.title}</p>
                            <p className="text-xs text-muted-foreground">
                              {action.owner} · {action.due}
                            </p>
                          </div>
                          <Badge variant="outline" className={metricDeltaTone(action.impactAud)}>
                            {formatAud(action.impactAud)}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 text-sm text-muted-foreground">
                      This projection does not produce higher-priority follow-up actions than the baseline.
                    </p>
                  )}
                </div>
              </>
            ) : (
              <Empty className="border-border/45 bg-background/20 py-10">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <FlaskConical />
                  </EmptyMedia>
                  <EmptyTitle>No projection yet</EmptyTitle>
                  <EmptyDescription>
                    Run the scenario to compare baseline metrics against the projected outcome.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold">Saved scenarios</h4>
            <p className="text-xs text-muted-foreground">
              Reopen, update or delete saved projections for this report.
            </p>
          </div>
          <Badge variant="secondary">{loading ? "..." : scenarios.length}</Badge>
        </div>

        {loading ? (
          <div className="rounded-2xl border border-border/45 bg-background/20 px-4 py-6 text-sm text-muted-foreground">
            Loading What-If scenarios...
          </div>
        ) : scenarios.length > 0 ? (
          <div className="grid gap-3 xl:grid-cols-2">
            {scenarios.map((scenario) => (
              <Card
                key={scenario.id}
                className={cn(
                  "gap-0 border-border/45 bg-background/25 shadow-none",
                  activeScenarioId === scenario.id && "border-primary/50",
                )}
              >
                <CardContent className="flex flex-col gap-3 px-4 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{scenario.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {scenario.assumptions.length} assumption{scenario.assumptions.length === 1 ? "" : "s"}
                      </p>
                    </div>
                    <Badge variant="outline">
                      {formatPct(scenario.projection.projectedMetrics.foodCostRealPct)}
                    </Badge>
                  </div>

                  {scenario.notes ? (
                    <p className="text-xs text-muted-foreground">{scenario.notes}</p>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    {scenario.assumptions.slice(0, 2).map((assumption) => (
                      <Badge key={assumption.id} variant="secondary" className="max-w-full truncate">
                        {describeAssumption(assumption, ingredientOptions, posItemOptions)}
                      </Badge>
                    ))}
                    {scenario.assumptions.length > 2 ? (
                      <Badge variant="secondary">+{scenario.assumptions.length - 2} more</Badge>
                    ) : null}
                  </div>

                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => loadScenario(scenario)}>
                      <FlaskConical data-icon="inline-start" />
                      Load
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void deleteScenario(scenario.id)}
                      disabled={deletingScenarioId === scenario.id}
                    >
                      <Trash2 data-icon="inline-start" />
                      {deletingScenarioId === scenario.id ? "Deleting..." : "Delete"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Empty className="border-border/45 bg-background/20 py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FlaskConical />
              </EmptyMedia>
              <EmptyTitle>No saved scenarios</EmptyTitle>
              <EmptyDescription>
                Save a projection to compare different strategic options over time.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    </ReportPanel>
  );
}
