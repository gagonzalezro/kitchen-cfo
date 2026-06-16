"use client";

// Admin configuration for the daily prep list: define what the kitchen
// preps, its unit and starting quantity. The suggestion engine takes over
// as chef feedback accumulates.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { AdminPageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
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
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type PrepItemType = "PREPARATION" | "INGREDIENT";

interface PrepItemDto {
  id: string;
  name: string;
  type: PrepItemType;
  ingredientId: string | null;
  ingredient: { id: string; name: string; baseUnit: string } | null;
  unitLabel: string;
  baseQty: string;
  station: string | null;
  sortOrder: number;
  isActive: boolean;
}

interface IngredientOption {
  id: string;
  name: string;
  baseUnit: string;
}

interface FormState {
  id: string | null;
  name: string;
  type: PrepItemType;
  ingredientId: string | undefined;
  unitLabel: string;
  baseQty: string;
  station: string;
  sortOrder: string;
  isActive: boolean;
}

const EMPTY_FORM: FormState = {
  id: null,
  name: "",
  type: "PREPARATION",
  ingredientId: undefined,
  unitLabel: "",
  baseQty: "",
  station: "",
  sortOrder: "0",
  isActive: true,
};

export function PrepConfigPage() {
  const [items, setItems] = useState<PrepItemDto[]>([]);
  const [ingredients, setIngredients] = useState<IngredientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [itemsRes, ingredientsRes] = await Promise.all([
        fetch("/api/prep/items?includeInactive=true"),
        fetch("/api/ingredients"),
      ]);
      if (!itemsRes.ok) throw new Error("Failed to load prep items");
      setItems((await itemsRes.json()) as PrepItemDto[]);
      if (ingredientsRes.ok) {
        const data = (await ingredientsRes.json()) as IngredientOption[];
        setIngredients(data);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setDialogOpen(true);
  };

  const openEdit = (item: PrepItemDto) => {
    setForm({
      id: item.id,
      name: item.name,
      type: item.type,
      ingredientId: item.ingredientId ?? undefined,
      unitLabel: item.unitLabel,
      baseQty: String(Number(item.baseQty)),
      station: item.station ?? "",
      sortOrder: String(item.sortOrder),
      isActive: item.isActive,
    });
    setFieldErrors({});
    setDialogOpen(true);
  };

  const save = async () => {
    const baseQty = Number(form.baseQty);
    const sortOrder = Number(form.sortOrder || 0);
    const errors: Partial<Record<keyof FormState, string>> = {};
    if (!form.name.trim()) errors.name = "Name is required";
    if (!form.unitLabel.trim()) errors.unitLabel = "Unit is required";
    if (!(baseQty > 0)) errors.baseQty = "Starting quantity must be above zero";
    if (!Number.isInteger(sortOrder)) errors.sortOrder = "Sort order must be a whole number";
    if (form.type === "INGREDIENT" && !form.ingredientId) {
      errors.ingredientId = "Ingredient is required for ingredient prep items";
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      toast.error("Fix the highlighted prep item fields");
      return;
    }
    setFieldErrors({});
    setSaving(true);
    try {
      const body = {
        name: form.name.trim(),
        type: form.type,
        ingredientId: form.type === "INGREDIENT" ? (form.ingredientId ?? null) : null,
        unitLabel: form.unitLabel.trim(),
        baseQty,
        station: form.station.trim() || null,
        sortOrder,
        ...(form.id ? { isActive: form.isActive } : {}),
      };
      const res = await fetch(form.id ? `/api/prep/items/${form.id}` : "/api/prep/items", {
        method: form.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        if (res.status === 409) {
          setFieldErrors({ name: data?.error ?? "A prep item with that name already exists" });
        }
        throw new Error(data?.error ?? "Could not save prep item");
      }
      toast.success(form.id ? "Prep item updated" : "Prep item created");
      setDialogOpen(false);
      void load();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save prep item");
    } finally {
      setSaving(false);
    }
  };

  const activeCount = items.filter((i) => i.isActive).length;

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        eyebrow="Operations"
        title="Prep Setup"
        description="Define what your kitchen preps each day. The daily list starts from your quantities and learns from the chef's end-of-day feedback."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/prep">
                <ClipboardList /> Open today&apos;s list
              </Link>
            </Button>
            <Button onClick={openCreate}>
              <Plus /> Add prep item
            </Button>
          </div>
        }
      />

      {loading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-16 w-full rounded-xl" />
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      ) : items.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No prep items yet</EmptyTitle>
            <EmptyDescription>
              Add the preparations your kitchen makes every day — salsas,
              marinated proteins, rice batches — and raw ingredients to portion.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={openCreate}>
              <Plus /> Add your first prep item
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <>
          {/* Mobile: stacked cards */}
          <div className="flex flex-col gap-3 md:hidden">
            {items.map((item) => (
              <Card key={item.id} className={cn("py-0", !item.isActive && "opacity-60")}>
                <CardContent className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{item.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {Number(item.baseQty)} {item.unitLabel}
                      {item.station ? ` · ${item.station}` : ""}
                      {!item.isActive ? " · inactive" : ""}
                    </p>
                  </div>
                  <Badge variant="outline">
                    {item.type === "PREPARATION" ? "Prep" : "Ingredient"}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${item.name}`}
                    onClick={() => openEdit(item)}
                  >
                    <Pencil />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Desktop: table */}
          <Card className="hidden py-0 md:block">
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Station</TableHead>
                    <TableHead className="text-right">Starting qty</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.id} className={item.isActive ? "" : "opacity-60"}>
                      <TableCell className="font-medium">
                        {item.name}
                        {item.ingredient ? (
                          <span className="ml-2 text-xs text-muted-foreground">
                            → {item.ingredient.name}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {item.type === "PREPARATION" ? "Prep" : "Ingredient"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {item.station ?? "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {Number(item.baseQty)} {item.unitLabel}
                      </TableCell>
                      <TableCell>
                        {item.isActive ? (
                          <Badge className="bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/15">
                            Active
                          </Badge>
                        ) : (
                          <Badge variant="secondary">Inactive</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Edit ${item.name}`}
                          onClick={() => openEdit(item)}
                        >
                          <Pencil />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <p className="text-xs text-muted-foreground">
            {activeCount} active item{activeCount === 1 ? "" : "s"} on the daily list.
          </p>
        </>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{form.id ? "Edit prep item" : "New prep item"}</DialogTitle>
            <DialogDescription>
              Configure the item, base quantity, station and optional catalog link.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="prep-name">Name</Label>
              <Input
                id="prep-name"
                placeholder="Salsa verde"
                value={form.name}
                aria-invalid={Boolean(fieldErrors.name)}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
              {fieldErrors.name ? (
                <p className="text-xs text-destructive">{fieldErrors.name}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              <Label>Type</Label>
              <Select
                value={form.type}
                onValueChange={(value) =>
                  setForm((f) => ({ ...f, type: value as PrepItemType }))
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="PREPARATION">Preparation / batch</SelectItem>
                    <SelectItem value="INGREDIENT">Raw ingredient</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>

            {form.type === "INGREDIENT" && ingredients.length > 0 && (
              <div className="flex flex-col gap-2">
                <Label>Catalog ingredient</Label>
                <Select
                  value={form.ingredientId || undefined}
                  onValueChange={(value) =>
                    setForm((f) => ({ ...f, ingredientId: value }))
                  }
                >
                  <SelectTrigger aria-invalid={Boolean(fieldErrors.ingredientId)}>
                    <SelectValue placeholder="Link to an ingredient" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {ingredients.map((ing) => (
                        <SelectItem key={ing.id} value={ing.id}>
                          {ing.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {fieldErrors.ingredientId ? (
                  <p className="text-xs text-destructive">{fieldErrors.ingredientId}</p>
                ) : null}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="prep-qty">Starting quantity</Label>
                <Input
                  id="prep-qty"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  placeholder="4"
                  value={form.baseQty}
                  aria-invalid={Boolean(fieldErrors.baseQty)}
                  onChange={(e) => setForm((f) => ({ ...f, baseQty: e.target.value }))}
                />
                {fieldErrors.baseQty ? (
                  <p className="text-xs text-destructive">{fieldErrors.baseQty}</p>
                ) : null}
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="prep-unit">Unit</Label>
                <Input
                  id="prep-unit"
                  placeholder="L, kg, trays…"
                  value={form.unitLabel}
                  aria-invalid={Boolean(fieldErrors.unitLabel)}
                  onChange={(e) => setForm((f) => ({ ...f, unitLabel: e.target.value }))}
                />
                {fieldErrors.unitLabel ? (
                  <p className="text-xs text-destructive">{fieldErrors.unitLabel}</p>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-[1fr_7rem] gap-3">
              <div className="flex flex-col gap-2">
                <Label htmlFor="prep-station">Station (optional)</Label>
                <Input
                  id="prep-station"
                  placeholder="Salsas, Proteins, Sides…"
                  value={form.station}
                  onChange={(e) => setForm((f) => ({ ...f, station: e.target.value }))}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="prep-sort-order">Order</Label>
                <Input
                  id="prep-sort-order"
                  type="number"
                  inputMode="numeric"
                  value={form.sortOrder}
                  aria-invalid={Boolean(fieldErrors.sortOrder)}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, sortOrder: e.target.value }))
                  }
                />
                {fieldErrors.sortOrder ? (
                  <p className="text-xs text-destructive">{fieldErrors.sortOrder}</p>
                ) : null}
              </div>
            </div>

            {form.id && (
              <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
                <Label htmlFor="prep-active" className="cursor-pointer">
                  Active on the daily list
                </Label>
                <Switch
                  id="prep-active"
                  checked={form.isActive}
                  onCheckedChange={(checked) =>
                    setForm((f) => ({ ...f, isActive: checked }))
                  }
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {form.id ? "Save changes" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
