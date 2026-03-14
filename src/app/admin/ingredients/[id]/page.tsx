"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, FlaskConical, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud } from "@/lib/format";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { SortableTableHead, useTableSort } from "@/components/admin/sortable-table-head";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { sortItems } from "@/lib/table-sort";

interface IngredientDetail {
  id: string;
  name: string;
  baseUnit: string;
  defaultYieldPct: number;
  currentPriceAP: number;
  isActive: boolean;
  conversions: Record<string, number> | null;
}

const UNITS = ["KG", "G", "L", "ML", "EACH"];

type ConversionSortKey = "unit" | "factor" | "price";

interface ConversionRowData {
  key: string;
  factor: number;
  price: number;
}

export default function IngredientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const session = useSession();
  const isNew = id === "new";
  const [ingredient, setIngredient] = useState<IngredientDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");

  // Edit form state
  const [form, setForm] = useState({
    name: "",
    baseUnit: "KG",
    defaultYieldPct: 100,
    currentPriceAP: 0,
    isActive: true,
  });
  const [conversionRows, setConversionRows] = useState<Array<{ key: string; value: string; price: string }>>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const { sort, toggleSort } = useTableSort<ConversionSortKey>({
    key: "unit",
    direction: "asc",
  });

  const fetchIngredient = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/ingredients/${id}`);
      if (r.status === 404) { setNotFound(true); return; }
      if (!r.ok) throw new Error("Failed to load");
      setIngredient(await r.json());
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (session.isPending || !session.data) return;
    if (isNew) { setLoading(false); setMode("edit"); return; }
    void fetchIngredient();
  }, [session.isPending, session.data, fetchIngredient, isNew]);

  function openEdit() {
    if (!ingredient) return;
    setForm({
      name: ingredient.name,
      baseUnit: ingredient.baseUnit,
      defaultYieldPct: ingredient.defaultYieldPct,
      currentPriceAP: ingredient.currentPriceAP,
      isActive: ingredient.isActive,
    });
    const priceAP = Number(ingredient.currentPriceAP);
    setConversionRows(
      ingredient.conversions
        ? Object.entries(ingredient.conversions).map(([key, value]) => ({
            key,
            value: String(value),
            price: priceAP > 0 ? String(Number((value * priceAP).toFixed(2))) : "",
          }))
        : []
    );
    setError("");
    setMode("edit");
  }

  function addConversionRow() {
    setConversionRows((prev) => [...prev, { key: "", value: "", price: "" }]);
  }

  function removeConversionRow(i: number) {
    setConversionRows((prev) => prev.filter((_, idx) => idx !== i));
  }

  function updateConversionRow(i: number, field: "key" | "value" | "price", val: string) {
    setConversionRows((prev) =>
      prev.map((row, idx) => (idx === i ? { ...row, [field]: val } : row))
    );
    if (field === "price") {
      const factor = Number(conversionRows[i]?.value ?? 0);
      const price = Number(val);
      if (price > 0 && factor > 0) {
        setForm((prev) => ({ ...prev, currentPriceAP: Number((price / factor).toFixed(4)) }));
      }
    } else if (field === "value") {
      const price = Number(conversionRows[i]?.price ?? 0);
      const factor = Number(val);
      if (price > 0 && factor > 0) {
        setForm((prev) => ({ ...prev, currentPriceAP: Number((price / factor).toFixed(4)) }));
      }
    }
  }

  async function handleSave() {
    setSaving(true);
    setError("");

    const conversionsObj: Record<string, number> = {};
    for (const row of conversionRows) {
      const k = row.key.trim().toLowerCase();
      const v = Number(row.value);
      if (k && v > 0) conversionsObj[k] = v;
    }
    const conversions = Object.keys(conversionsObj).length > 0 ? conversionsObj : null;

    const url = isNew ? "/api/ingredients" : `/api/ingredients/${id}`;
    const method = isNew ? "POST" : "PUT";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, conversions }),
    });

    if (res.ok) {
      if (isNew) {
        const data = await res.json() as { id: string };
        router.push(`/admin/ingredients/${data.id}`);
      } else {
        await fetchIngredient();
        setMode("view");
      }
    } else {
      const data = await res.json();
      setError(data.error ?? "Save failed");
    }

    setSaving(false);
  }

  async function handleToggleActive() {
    if (!ingredient) return;
    setToggling(true);
    const res = await fetch(`/api/ingredients/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !ingredient.isActive }),
    });
    if (res.ok) {
      await fetchIngredient();
    }
    setToggling(false);
  }

  async function handleDelete() {
    setDeleting(true);
    setDeleteError("");
    const res = await fetch(`/api/ingredients/${id}`, { method: "DELETE" });
    if (res.status === 204) {
      router.push("/admin/ingredients");
      return;
    }
    const data = await res.json() as { details?: string; error?: string };
    setDeleteError(data.details ?? data.error ?? "Delete failed");
    setDeleting(false);
  }

  const conversionRowsSorted = useMemo(() => {
    const rows: ConversionRowData[] = ingredient?.conversions
      ? Object.entries(ingredient.conversions).map(([key, value]) => ({
          key,
          factor: value,
          price: value * Number(ingredient.currentPriceAP),
        }))
      : [];

    return sortItems(rows, sort, {
      unit: (row) => row.key,
      factor: (row) => row.factor,
      price: (row) => row.price,
    });
  }, [ingredient, sort]);

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-5 w-32" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-48" />
        </div>
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (!isNew && (notFound || !ingredient)) {
    return (
      <div className="flex flex-col gap-4">
        <button
          onClick={() => router.push("/admin/ingredients")}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Ingredients
        </button>
        <p className="text-sm text-muted-foreground">Ingredient not found.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <button
        onClick={() => router.push("/admin/ingredients")}
        className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Ingredients
      </button>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {isNew ? "New Ingredient" : ingredient!.name}
            </h1>
            {!isNew ? (
              <Badge variant={ingredient!.isActive ? "default" : "outline"}>
                {ingredient!.isActive ? "Active" : "Inactive"}
              </Badge>
            ) : null}
          </div>
          {!isNew ? (
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Base unit:</span> {ingredient!.baseUnit}
              <span className="mx-2 text-border">·</span>
              <span className="font-medium text-foreground">Price AP:</span>{" "}
              {formatAud(Number(ingredient!.currentPriceAP))}/{ingredient!.baseUnit.toLowerCase()}
              <span className="mx-2 text-border">·</span>
              <span className="font-medium text-foreground">Default yield:</span> {ingredient!.defaultYieldPct}%
            </p>
          ) : null}
        </div>
        {!isNew && mode === "view" ? (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleToggleActive} disabled={toggling}>
              {toggling ? <Loader2 className="size-4 animate-spin" /> : null}
              {ingredient!.isActive ? "Deactivate" : "Activate"}
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" className="text-destructive hover:text-destructive">
                  <Trash2 className="size-4" />
                  Delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete &ldquo;{ingredient!.name}&rdquo;?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This permanently removes the ingredient and cannot be undone.
                    Ingredients linked to recipes or purchases cannot be deleted — deactivate them instead.
                    {deleteError ? (
                      <span className="mt-2 block font-medium text-destructive">{deleteError}</span>
                    ) : null}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel onClick={() => setDeleteError("")}>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={handleDelete}
                    disabled={deleting}
                  >
                    {deleting ? <Loader2 className="size-4 animate-spin" /> : null}
                    Delete ingredient
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button variant="outline" size="sm" onClick={openEdit}>
              <Pencil className="size-4" />
              Edit
            </Button>
          </div>
        ) : null}
      </div>

      {!isNew && mode === "view" ? (
        ingredient!.conversions && Object.keys(ingredient!.conversions).length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Unit Conversions</CardTitle>
              <CardDescription>Pack sizes and their base-unit factor for this ingredient.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <SortableTableHead column="unit" label="Unit name" sort={sort} onSort={toggleSort}>
                        Unit name
                      </SortableTableHead>
                      <SortableTableHead
                        column="factor"
                        label={`Factor (${ingredient!.baseUnit.toLowerCase()})`}
                        sort={sort}
                        onSort={toggleSort}
                        align="right"
                      >
                        Factor ({ingredient!.baseUnit.toLowerCase()})
                      </SortableTableHead>
                      <SortableTableHead
                        column="price"
                        label="Cost per pack"
                        sort={sort}
                        onSort={toggleSort}
                        align="right"
                      >
                        Cost per pack
                      </SortableTableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {conversionRowsSorted.map((row) => (
                      <TableRow key={row.key}>
                        <TableCell className="font-medium capitalize">{row.key}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">{row.factor}</TableCell>
                        <TableCell className="text-right tabular-nums font-semibold">
                          {formatAud(row.price)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="py-6">
              <p className="text-sm text-muted-foreground">
                No unit conversions defined.{" "}
                <button onClick={openEdit} className="underline hover:text-foreground">
                  Add one
                </button>{" "}
                to support pack-level buying.
              </p>
            </CardContent>
          </Card>
        )
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>{isNew ? "New Ingredient" : "Edit Ingredient"}</CardTitle>
            <CardDescription>
              {isNew
                ? "Capture the purchasing unit, yield and price baseline the costing engine should trust."
                : "Update the purchasing unit, yield and price baseline."}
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
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Chicken thigh, bone-in"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="ingredient-unit">Base unit</Label>
                  <Select value={form.baseUnit} onValueChange={(v) => setForm({ ...form, baseUnit: v })}>
                    <SelectTrigger id="ingredient-unit"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {UNITS.map((unit) => (
                          <SelectItem key={unit} value={unit}>{unit}</SelectItem>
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
                    onChange={(e) => setForm({ ...form, currentPriceAP: Number(e.target.value) })}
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
                    onChange={(e) => setForm({ ...form, defaultYieldPct: Number(e.target.value) })}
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

              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div className="flex flex-col gap-0.5">
                    <Label>Unit conversions</Label>
                    <p className="text-xs text-muted-foreground">
                      Pack sizes and vendor product names with their base-unit factor and cost per pack.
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
                      <div key={i} className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-2">
                          <Input
                            placeholder="name (e.g. box, case)"
                            value={row.key}
                            onChange={(e) => updateConversionRow(i, "key", e.target.value)}
                            className="flex-1"
                          />
                          <Input
                            type="number"
                            placeholder={`qty in ${form.baseUnit.toLowerCase()}`}
                            value={row.value}
                            onChange={(e) => updateConversionRow(i, "value", e.target.value)}
                            className="w-24"
                            min="0.001"
                            step="any"
                          />
                          <Input
                            type="number"
                            placeholder="cost/pack"
                            value={row.price}
                            onChange={(e) => updateConversionRow(i, "price", e.target.value)}
                            className="w-24"
                            min="0"
                            step="0.01"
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
                        {Number(row.price) > 0 && Number(row.value) > 0 ? (
                          <p className="text-[0.65rem] text-muted-foreground pl-1">
                            = {formatAud(Number(row.price) / Number(row.value))} per {form.baseUnit.toLowerCase()}
                          </p>
                        ) : null}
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
                <AlertDescription>
                  Recipe theoretical cost updates as soon as ingredient price or yield changes, so keep this catalogue conservative and clean.
                </AlertDescription>
              </Alert>

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    if (isNew) { router.push("/admin/ingredients"); }
                    else { setMode("view"); setError(""); }
                  }}
                >
                  Cancel
                </Button>
                <Button className="flex-1" onClick={handleSave} disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 data-icon="inline-start" className="animate-spin" />
                      {isNew ? "Creating Ingredient" : "Saving Ingredient"}
                    </>
                  ) : (
                    isNew ? "Create Ingredient" : "Save Ingredient Changes"
                  )}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
