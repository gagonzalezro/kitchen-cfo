"use client";

import { useEffect, useMemo, useState } from "react";
import { FlaskConical, Loader2, Pencil, Plus, X } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud } from "@/lib/format";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia, EmptyContent } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { TablePagination, useTablePagination } from "@/components/admin/table-pagination";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

interface Ingredient {
  id: string;
  name: string;
  baseUnit: string;
  defaultYieldPct: number;
  currentPriceAP: number;
  isActive: boolean;
  conversions: Record<string, number> | null;
}

const UNITS = ["KG", "G", "L", "ML", "EACH"];

export default function IngredientsPage() {
  const session = useSession();
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Ingredient | null>(null);
  const [form, setForm] = useState({
    name: "",
    baseUnit: "KG",
    defaultYieldPct: 100,
    currentPriceAP: 0,
    isActive: true,
  });
  const [conversionRows, setConversionRows] = useState<Array<{ key: string; value: string }>>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // rerender-functional-setstate: use functional updates for conversionRows
  function addConversionRow() {
    setConversionRows((prev) => [...prev, { key: "", value: "" }]);
  }
  function removeConversionRow(i: number) {
    setConversionRows((prev) => prev.filter((_, idx) => idx !== i));
  }
  function updateConversionRow(i: number, field: "key" | "value", val: string) {
    setConversionRows((prev) =>
      prev.map((row, idx) => (idx === i ? { ...row, [field]: val } : row))
    );
  }

  async function load() {
    setLoading(true);
    const res = await fetch("/api/ingredients");
    if (res.ok) {
      setIngredients(await res.json());
    }
    setLoading(false);
  }

  useEffect(() => {
    if (!session.isPending && session.data) {
      void load();
    }
  }, [session.isPending, session.data]);

  function openCreate() {
    setEditing(null);
    setForm({
      name: "",
      baseUnit: "KG",
      defaultYieldPct: 100,
      currentPriceAP: 0,
      isActive: true,
    });
    setConversionRows([]);
    setError("");
    setOpen(true);
  }

  function openEdit(ingredient: Ingredient) {
    setEditing(ingredient);
    setForm({
      name: ingredient.name,
      baseUnit: ingredient.baseUnit,
      defaultYieldPct: ingredient.defaultYieldPct,
      currentPriceAP: ingredient.currentPriceAP,
      isActive: ingredient.isActive,
    });
    setConversionRows(
      ingredient.conversions
        ? Object.entries(ingredient.conversions).map(([key, value]) => ({
            key,
            value: String(value),
          }))
        : []
    );
    setError("");
    setOpen(true);
  }

  async function handleSave() {
    setSaving(true);
    setError("");

    // Build conversions object from rows, skip blank/invalid entries
    const conversionsObj: Record<string, number> = {};
    for (const row of conversionRows) {
      const k = row.key.trim().toLowerCase();
      const v = Number(row.value);
      if (k && v > 0) conversionsObj[k] = v;
    }
    const conversions = Object.keys(conversionsObj).length > 0 ? conversionsObj : null;

    const url = editing ? `/api/ingredients/${editing.id}` : "/api/ingredients";
    const method = editing ? "PUT" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, conversions }),
    });

    if (res.ok) {
      setOpen(false);
      void load();
    } else {
      const data = await res.json();
      setError(data.error ?? "Save failed");
    }

    setSaving(false);
  }

  const filteredIngredients = useMemo(() => {
    if (!search.trim()) return ingredients;
    const q = search.toLowerCase();
    return ingredients.filter((i) => i.name.toLowerCase().includes(q) || i.baseUnit.toLowerCase().includes(q));
  }, [ingredients, search]);
  const ingredientsPagination = useTablePagination(filteredIngredients);

  const { activeCount, activePct, avgYield, avgPrice } = useMemo(() => {
    if (!ingredients.length) return { activeCount: 0, activePct: 0, avgYield: 0, avgPrice: 0 };
    let active = 0;
    let yieldSum = 0;
    let priceSum = 0;
    for (const ing of ingredients) {
      if (ing.isActive) active++;
      yieldSum += Number(ing.defaultYieldPct);
      priceSum += Number(ing.currentPriceAP);
    }
    return {
      activeCount: active,
      activePct: Math.round((active / ingredients.length) * 100),
      avgYield: yieldSum / ingredients.length,
      avgPrice: priceSum / ingredients.length,
    };
  }, [ingredients]);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Ingredients</h1>
            <p className="text-sm text-muted-foreground">Keep the raw cost model clean. Units, yields and active purchase prices feed every downstream recipe, purchase normalization and report.</p>
          </div>
          <div className="shrink-0 pt-1">
            <Button onClick={openCreate}>
              <Plus data-icon="inline-start" />
              Add Ingredient
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Catalogue Size</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{ingredients.length}</div>
              <p className="text-xs text-muted-foreground">tracked ingredients</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Active Coverage</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{activePct}%</div>
              <p className="text-xs text-muted-foreground">{activeCount} marked live</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Average Yield</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{avgYield.toFixed(0)}%</div>
              <p className="text-xs text-muted-foreground">default edible yield</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Average AP Cost</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatAud(avgPrice)}</div>
              <p className="text-xs text-muted-foreground">current purchase price</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Inline create / edit form */}
      {open ? (
        <Card>
          <CardHeader>
            <CardTitle>{editing ? "Edit Ingredient" : "Create Ingredient"}</CardTitle>
            <CardDescription>
              Capture the purchasing unit, yield and price baseline the costing engine should trust.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="ingredient-name">Ingredient name</Label>
                  <Input
                    id="ingredient-name"
                    value={form.name}
                    onChange={(event) => setForm({ ...form, name: event.target.value })}
                    placeholder="e.g. Chicken thigh, bone-in"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="ingredient-unit">Base unit</Label>
                  <Select
                    value={form.baseUnit}
                    onValueChange={(value) => setForm({ ...form, baseUnit: value })}
                  >
                    <SelectTrigger id="ingredient-unit">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {UNITS.map((unit) => (
                          <SelectItem key={unit} value={unit}>
                            {unit}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="ingredient-price">Price AP (AUD per unit)</Label>
                  <Input
                    id="ingredient-price"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min={0}
                    value={form.currentPriceAP}
                    onChange={(event) =>
                      setForm({ ...form, currentPriceAP: Number(event.target.value) })
                    }
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="ingredient-yield">Default yield %</Label>
                  <Input
                    id="ingredient-yield"
                    type="number"
                    inputMode="decimal"
                    min={1}
                    max={100}
                    value={form.defaultYieldPct}
                    onChange={(event) =>
                      setForm({ ...form, defaultYieldPct: Number(event.target.value) })
                    }
                  />
                </div>

                <div className="rounded-xl border border-border/70 bg-secondary/50 flex items-center justify-between gap-4 px-4 py-4">
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-semibold text-foreground">Use in live calculations</p>
                    <p className="text-sm leading-6 text-muted-foreground">
                      Inactive ingredients stay in history but stop appearing as active costing inputs.
                    </p>
                  </div>
                  <Switch
                    checked={form.isActive}
                    onCheckedChange={(checked) => setForm({ ...form, isActive: checked })}
                    aria-label="Toggle ingredient active state"
                  />
                </div>
              </div>

              {/* Pack size conversions */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex flex-col gap-0.5">
                    <Label>Pack size conversions</Label>
                    <p className="text-xs text-muted-foreground">
                      How many {form.baseUnit.toLowerCase()} per pack — used to normalize invoice quantities.
                    </p>
                  </div>
                  <Button variant="outline" size="sm" type="button" onClick={addConversionRow}>
                    <Plus className="size-3" />
                    Add
                  </Button>
                </div>
                {conversionRows.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {conversionRows.map((row, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <Input
                          placeholder="pack name (e.g. box)"
                          value={row.key}
                          onChange={(e) => updateConversionRow(i, "key", e.target.value)}
                          className="flex-1"
                        />
                        <Input
                          type="number"
                          placeholder={`qty in ${form.baseUnit.toLowerCase()}`}
                          value={row.value}
                          onChange={(e) => updateConversionRow(i, "value", e.target.value)}
                          className="w-28"
                          min="0.001"
                          step="any"
                        />
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          type="button"
                          onClick={() => removeConversionRow(i)}
                          aria-label="Remove conversion"
                        >
                          <X className="size-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>

              {error ? (
                <Alert variant="destructive">
                  <FlaskConical className="h-4 w-4" />
                  <AlertTitle>Ingredient could not be saved</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}

              <Alert>
                <FlaskConical className="h-4 w-4" />
                <AlertTitle>Why this matters</AlertTitle>
                <AlertDescription>Recipe theoretical cost updates as soon as ingredient price or yield changes, so keep this catalogue conservative and clean.</AlertDescription>
              </Alert>

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => { setOpen(false); setError(""); }}
                >
                  Cancel
                </Button>
                <Button className="flex-1" onClick={handleSave} disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 data-icon="inline-start" className="animate-spin" />
                      Saving Ingredient
                    </>
                  ) : editing ? (
                    "Save Ingredient Changes"
                  ) : (
                    "Create Ingredient"
                  )}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Ingredient Library</CardTitle>
          <CardDescription>Review costing inputs before you touch recipes. Every edit updates the engine baseline immediately.</CardDescription>
        </CardHeader>
        <CardContent>
        {!loading && ingredients.length > 0 && (
          <TableToolbar
            searchPlaceholder="Filter ingredients by name or unit..."
            searchValue={search}
            onSearch={(term) => {
              setSearch(term);
              ingredientsPagination.resetPage();
            }}
            count={filteredIngredients.length}
          />
        )}
        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : ingredients.length === 0 ? (
          <div className="py-8">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><FlaskConical /></EmptyMedia>
                <EmptyTitle>No ingredients yet</EmptyTitle>
                <EmptyDescription>Start by adding the core products your kitchen buys every week so recipe costing has something reliable to calculate from.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={openCreate}>
                  <Plus data-icon="inline-start" />
                  Add the first ingredient
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        ) : filteredIngredients.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground">
            No ingredients match your filter.
          </div>
        ) : (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Base Unit</TableHead>
                  <TableHead>Yield</TableHead>
                  <TableHead>Price AP</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-16 text-right">Edit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ingredientsPagination.pageItems.map((ingredient) => (
                  <TableRow key={ingredient.id}>
                    <TableCell className="font-medium text-foreground">{ingredient.name}</TableCell>
                    <TableCell className="text-muted-foreground">{ingredient.baseUnit}</TableCell>
                    <TableCell className="tabular-nums">{ingredient.defaultYieldPct}%</TableCell>
                    <TableCell className="tabular-nums">{formatAud(Number(ingredient.currentPriceAP))}</TableCell>
                    <TableCell className="py-1">
                      <Badge variant={ingredient.isActive ? "default" : "outline"}>
                        {ingredient.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => openEdit(ingredient)}
                        aria-label={`Edit ${ingredient.name}`}
                      >
                        <Pencil />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <TablePagination pagination={ingredientsPagination} />
          </div>
        )}
        </CardContent>
      </Card>
    </div>
  );
}
