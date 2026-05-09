"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowRightLeft,
  FlaskConical,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud, formatDateLabel } from "@/lib/format";
import { BackLink } from "@/components/admin/back-link";
import { AdminBuilderCard } from "@/components/admin/builder-card";
import { AdminDetailHeader } from "@/components/admin/detail-header";
import { AdminEmptyState } from "@/components/admin/empty-state";
import { AdminEditorSection } from "@/components/admin/editor-section";
import {
  AdminReadinessCard,
  type ReadinessCheck,
} from "@/components/admin/readiness-card";
import { AdminRailNote } from "@/components/admin/rail-note";
import { AdminSummaryCard } from "@/components/admin/summary-card";
import { AdminUnsavedChangesDialog } from "@/components/admin/unsaved-changes-dialog";
import { AdminStickyActionBar } from "@/components/admin/sticky-action-bar";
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
import {
  SearchableSelect,
  type SearchableSelectOption,
} from "@/components/admin/searchable-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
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
  SortableTableHead,
  useTableSort,
} from "@/components/admin/sortable-table-head";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { sortItems } from "@/lib/table-sort";
import { useUnsavedChangesGuard } from "@/lib/use-unsaved-changes-guard";

interface IngredientPack {
  id: string;
  packName: string;
  factor: number;
  price: number | null;
  yieldPct: number | null;
  supplier: { id: string; name: string; leadTimeDays: number } | null;
}

interface IngredientConversion {
  label: string;
  factor: number;
}

interface IngredientDetail {
  id: string;
  name: string;
  baseUnit: string;
  defaultYieldPct: number;
  currentPriceAP: number;
  priceUpdatedAt: string;
  isActive: boolean;
  _count: {
    packs: number;
    recipeLines: number;
    purchaseLines: number;
  };
  latestPurchase: {
    invoiceDate: string;
    supplierName: string;
    baseUnitCost: number | string;
  } | null;
  conversions: IngredientConversion[];
  packs: IngredientPack[];
}

const UNITS = ["KG", "G", "L", "ML", "EACH"];
const NO_VENDOR_VALUE = "__none__";
const PACK_DETAIL_COLUMNS = "md:grid-cols-2";

type PackSortKey = "packName" | "vendor" | "factor" | "price" | "apUnit";

interface PackRowData {
  packName: string;
  factor: number;
  price: number;
  vendor: string;
  leadTimeDays: number | null;
  yieldPct: number | null;
  impliedUnitCost: number | null;
}

type PackEditRow = {
  packName: string;
  factor: string;
  price: string;
  supplierId: string;
  yieldPct: string;
};

type ConversionEditRow = {
  label: string;
  factor: string;
};

type IngredientFormState = {
  name: string;
  baseUnit: string;
  defaultYieldPct: number;
  currentPriceAP: number;
  isActive: boolean;
};

const INITIAL_INGREDIENT_FORM: IngredientFormState = {
  name: "",
  baseUnit: "KG",
  defaultYieldPct: 100,
  currentPriceAP: 0,
  isActive: true,
};

function formatRelativeDayLabel(value: string) {
  const diffMs = Date.now() - new Date(value).getTime();
  const diffDays = Math.max(0, Math.floor(diffMs / (24 * 60 * 60 * 1000)));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "1 day ago";
  return `${diffDays} days ago`;
}

function createIngredientSnapshot(
  form: IngredientFormState,
  packRows: PackEditRow[],
  conversionRows: ConversionEditRow[],
) {
  return JSON.stringify({
    form: {
      name: form.name,
      baseUnit: form.baseUnit,
      defaultYieldPct: Number(form.defaultYieldPct),
      currentPriceAP: Number(form.currentPriceAP),
      isActive: form.isActive,
    },
    packRows: packRows.map((row) => ({
      packName: row.packName,
      factor: row.factor,
      price: row.price,
        supplierId: row.supplierId,
        yieldPct: row.yieldPct,
    })),
    conversions: conversionRows.map((row) => ({
      label: row.label,
      factor: row.factor,
    })),
  });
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
  const [form, setForm] = useState<IngredientFormState>(
    INITIAL_INGREDIENT_FORM,
  );
  const [packRows, setPackRows] = useState<PackEditRow[]>([]);
  const [conversionRows, setConversionRows] = useState<ConversionEditRow[]>([]);
  const [initialSnapshot, setInitialSnapshot] = useState(() =>
    createIngredientSnapshot(INITIAL_INGREDIENT_FORM, [], []),
  );
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [suppliers, setSuppliers] = useState<
    Array<{ id: string; name: string; leadTimeDays: number }>
  >([]);
  const { sort, toggleSort } = useTableSort<PackSortKey>({
    key: "packName",
    direction: "asc",
  });

  const fetchIngredient = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/ingredients/${id}`);
      if (r.status === 404) {
        setNotFound(true);
        return;
      }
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
    if (isNew) {
      setForm(INITIAL_INGREDIENT_FORM);
      setPackRows([]);
      setConversionRows([]);
      setInitialSnapshot(createIngredientSnapshot(INITIAL_INGREDIENT_FORM, [], []));
      setError("");
      setLoading(false);
      setMode("edit");
      return;
    }
    void fetchIngredient();
  }, [session.isPending, session.data, fetchIngredient, isNew]);

  useEffect(() => {
    if (session.isPending || !session.data) return;
    fetch("/api/suppliers")
      .then((r) => (r.ok ? r.json() : []))
      .then(setSuppliers)
      .catch(() => {});
  }, [session.isPending, session.data]);

  function openEdit() {
    if (!ingredient) return;
    const nextForm = {
      name: ingredient.name,
      baseUnit: ingredient.baseUnit,
      defaultYieldPct: ingredient.defaultYieldPct,
      currentPriceAP: ingredient.currentPriceAP,
      isActive: ingredient.isActive,
    };
    const nextPackRows: PackEditRow[] = ingredient.packs.map((p) => ({
      packName: p.packName,
      factor: String(p.factor),
      price: p.price != null ? String(p.price) : "",
      supplierId: p.supplier?.id ?? "",
      yieldPct: p.yieldPct != null ? String(p.yieldPct) : "",
    }));
    const nextConversionRows: ConversionEditRow[] = ingredient.conversions.map(
      (conversion) => ({
        label: conversion.label,
        factor: String(conversion.factor),
      }),
    );
    setForm(nextForm);
    setPackRows(nextPackRows);
    setConversionRows(nextConversionRows);
    setInitialSnapshot(
      createIngredientSnapshot(nextForm, nextPackRows, nextConversionRows),
    );
    setError("");
    setMode("edit");
  }

  function addPackRow() {
    setPackRows((prev) => [
      ...prev,
      { packName: "", factor: "", price: "", supplierId: "", yieldPct: "" },
    ]);
  }

  function removePackRow(i: number) {
    setPackRows((prev) => prev.filter((_, idx) => idx !== i));
  }

  function addConversionRow() {
    setConversionRows((prev) => [...prev, { label: "", factor: "" }]);
  }

  function removeConversionRow(i: number) {
    setConversionRows((prev) => prev.filter((_, idx) => idx !== i));
  }

  function updateConversionRow(
    i: number,
    field: keyof ConversionEditRow,
    value: string,
  ) {
    setConversionRows((prev) =>
      prev.map((row, idx) => (idx === i ? { ...row, [field]: value } : row)),
    );
  }

  function updatePackRow(
    i: number,
    field: "packName" | "factor" | "price" | "yieldPct",
    val: string,
  ) {
    setPackRows((prev) => {
      const next = prev.map((row, idx) =>
        idx === i ? { ...row, [field]: val } : row,
      );
      // Auto-compute currentPriceAP from price ÷ factor
      if (field === "price" || field === "factor") {
        const row = next[i];
        const price = Number(row.price);
        const factor = Number(row.factor);
        if (price > 0 && factor > 0) {
          setForm((f) => ({
            ...f,
            currentPriceAP: Number((price / factor).toFixed(4)),
          }));
        }
      }
      return next;
    });
  }

  // Atomically sets supplierId from supplier selection (functional setState per rerender-functional-setstate)
  function selectSupplier(i: number, supplierId: string) {
    setPackRows((prev) =>
      prev.map((row, idx) =>
        idx === i
          ? {
              ...row,
              supplierId: supplierId === NO_VENDOR_VALUE ? "" : supplierId,
            }
          : row,
      ),
    );
  }

  async function handleSave() {
    setSaving(true);
    setError("");

    const regularPacks = packRows
      .filter((row) => row.packName.trim() && Number(row.factor) > 0)
      .map((row) => ({
        packName: row.packName.trim(),
        factor: Number(row.factor),
        supplierId: row.supplierId || null,
        price: row.price ? Number(row.price) : null,
        yieldPct: row.yieldPct ? Number(row.yieldPct) : null,
      }));

    const conversions = conversionRows
      .filter((row) => row.label.trim() && Number(row.factor) > 0)
      .map((row) => ({
        label: row.label.trim(),
        factor: Number(row.factor),
      }));

    const url = isNew ? "/api/ingredients" : `/api/ingredients/${id}`;
    const method = isNew ? "POST" : "PUT";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, packs: regularPacks, conversions }),
    });

    if (res.ok) {
      if (isNew) {
        const data = (await res.json()) as { id: string };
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
    const data = (await res.json()) as { details?: string; error?: string };
    setDeleteError(data.details ?? data.error ?? "Delete failed");
    setDeleting(false);
  }
  const currentSnapshot = useMemo(
    () => createIngredientSnapshot(form, packRows, conversionRows),
    [form, packRows, conversionRows],
  );
  const isDirty = mode === "edit" && currentSnapshot !== initialSnapshot;
  const unsavedChanges = useUnsavedChangesGuard({
    isDirty,
    onNavigate: (href) => router.push(href),
  });
  const dirtyStatusLabel = isDirty
    ? "Unsaved changes"
    : isNew
      ? "New draft"
      : "No unsaved changes";
  const dirtyStatusVariant = isDirty ? "secondary" : "outline";

  function handleCancelEdit() {
    unsavedChanges.requestDiscard(() => {
      setError("");
      if (isNew) {
        router.push("/admin/ingredients");
      } else {
        setMode("view");
      }
    });
  }

  const activeConversions = ingredient?.conversions ?? [];

  const packRowsSorted = useMemo(() => {
    const rows: PackRowData[] = (ingredient?.packs ?? [])
      .map((p) => ({
        packName: p.packName,
        factor: Number(p.factor),
        price: p.price != null ? Number(p.price) : 0,
        vendor: p.supplier?.name ?? "",
        leadTimeDays: p.supplier?.leadTimeDays ?? null,
        yieldPct: p.yieldPct != null ? Number(p.yieldPct) : null,
        impliedUnitCost:
          p.price != null && Number(p.factor) > 0
            ? Number(p.price) / Number(p.factor)
            : null,
      }));

    return sortItems(rows, sort, {
      packName: (row) => row.packName,
      factor: (row) => row.factor,
      price: (row) => row.price,
      vendor: (row) => row.vendor,
      apUnit: (row) => row.impliedUnitCost ?? -1,
    });
  }, [ingredient, sort]);

  const supplierOptions = useMemo<SearchableSelectOption[]>(
    () => [
      {
        value: NO_VENDOR_VALUE,
        label: "No vendor",
        searchText: "no vendor no supplier",
      },
      ...suppliers.map((supplier) => ({
        value: supplier.id,
        label: supplier.name,
        searchText: supplier.name,
      })),
    ],
    [suppliers],
  );
  const packDiagnostics = useMemo(
    () =>
      packRows.map((row) => {
        const issues: string[] = [];
        const factor = Number(row.factor);
        const price = row.price ? Number(row.price) : null;
        const yieldPct = row.yieldPct ? Number(row.yieldPct) : null;

        if (!row.packName.trim()) {
          issues.push("Add pack name");
        }

        if (!(factor > 0)) {
          issues.push("Enter base qty");
        }

        if (yieldPct !== null && (yieldPct <= 0 || yieldPct > 100)) {
          issues.push("Yield must be between 1 and 100");
        }

        return {
          isStructured: issues.length === 0,
          issues,
          hasPrice: price !== null && price > 0,
          unitCost: price !== null && factor > 0 ? price / factor : null,
        };
      }),
    [packRows],
  );
  const structuredPackCount = packDiagnostics.filter(
    (row) => row.isStructured,
  ).length;
  const pricedPackCount = packDiagnostics.filter((row) => row.hasPrice).length;
  const packAttentionCount = packDiagnostics.filter(
    (row) => row.issues.length > 0,
  ).length;
  const supplierCount = useMemo(
    () =>
      ingredient
        ? new Set(
            ingredient.packs
              .map((pack) => pack.supplier?.id)
              .filter((supplierId): supplierId is string => Boolean(supplierId)),
          ).size
        : 0,
    [ingredient],
  );
  const priceFreshnessLabel = ingredient
    ? formatRelativeDayLabel(ingredient.priceUpdatedAt)
    : "—";
  const ingredientChecks = useMemo<ReadinessCheck[]>(
    () => [
      {
        label: "Core setup",
        detail:
          form.name.trim() &&
          form.defaultYieldPct >= 1 &&
          form.defaultYieldPct <= 100
            ? "Name, unit and default yield look consistent."
            : "Name is required and default yield should stay between 1 and 100.",
        status:
          form.name.trim() &&
          form.defaultYieldPct >= 1 &&
          form.defaultYieldPct <= 100
            ? "complete"
            : "attention",
      },
      {
        label: "Pack structure",
        detail:
          packRows.length > 0
            ? `${structuredPackCount} structured pack${structuredPackCount === 1 ? "" : "s"} ready for purchase matching.`
            : "No pack rows yet. Add at least one buying format to improve purchase intake.",
        status:
          structuredPackCount > 0
            ? "complete"
            : packRows.length > 0
              ? "attention"
              : "pending",
      },
      {
        label: "Pack quality",
        detail:
          packAttentionCount === 0
            ? "No pack rows currently need attention."
            : `${packAttentionCount} row${packAttentionCount === 1 ? "" : "s"} still need input or correction.`,
        status: packAttentionCount === 0 ? "complete" : "attention",
      },
      {
        label: "Cost coverage",
        detail:
          pricedPackCount > 0
            ? `${pricedPackCount} pack${pricedPackCount === 1 ? "" : "s"} include supplier pricing.`
            : "Pack pricing is optional, but adding it makes AP baselines more trustworthy.",
        status: pricedPackCount > 0 ? "complete" : "pending",
      },
    ],
    [
      form.name,
      form.defaultYieldPct,
      packRows.length,
      structuredPackCount,
      packAttentionCount,
      pricedPackCount,
    ],
  );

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
        <BackLink href="/admin/ingredients" label="Ingredients" />
        <AdminEmptyState
          icon={<FlaskConical />}
          title="Ingredient not found"
          description="This ingredient no longer exists or is not available for the current restaurant."
          className="py-10"
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <AdminDetailHeader
        backHref="/admin/ingredients"
        backLabel="Ingredients"
        backOnClick={
          mode === "edit"
            ? () =>
                unsavedChanges.requestDiscard(() =>
                  router.push("/admin/ingredients"),
                )
            : undefined
        }
        title={isNew ? "New Ingredient" : ingredient!.name}
        badge={
          !isNew ? (
            <Badge variant={ingredient!.isActive ? "default" : "outline"}>
              {ingredient!.isActive ? "Active" : "Inactive"}
            </Badge>
          ) : null
        }
        meta={
          !isNew ? (
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Base unit:</span>{" "}
              {ingredient!.baseUnit}
              <span className="mx-2 text-border">·</span>
              <span className="font-medium text-foreground">
                Price AP:
              </span>{" "}
              {formatAud(Number(ingredient!.currentPriceAP))}/
              {ingredient!.baseUnit.toLowerCase()}
              <span className="mx-2 text-border">·</span>
              <span className="font-medium text-foreground">
                Default yield:
              </span>{" "}
              {ingredient!.defaultYieldPct}%
            </p>
          ) : null
        }
        trailing={
          !isNew && mode === "view" ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleToggleActive}
                disabled={toggling}
              >
                {toggling ? (
                  <Loader2 data-icon="inline-start" className="animate-spin" />
                ) : null}
                {ingredient!.isActive ? "Deactivate" : "Activate"}
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                  >
                    <Trash2 data-icon="inline-start" />
                    Delete
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      Delete &ldquo;{ingredient!.name}&rdquo;?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      This permanently removes the ingredient and cannot be
                      undone. Ingredients linked to recipes or purchases cannot
                      be deleted — deactivate them instead.
                      {deleteError ? (
                        <span className="mt-2 block font-medium text-destructive">
                          {deleteError}
                        </span>
                      ) : null}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel onClick={() => setDeleteError("")}>
                      Cancel
                    </AlertDialogCancel>
                    <AlertDialogAction
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                      onClick={handleDelete}
                      disabled={deleting}
                    >
                      {deleting ? (
                        <Loader2
                          data-icon="inline-start"
                          className="animate-spin"
                        />
                      ) : null}
                      Delete ingredient
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Button variant="outline" size="sm" onClick={openEdit}>
                <Pencil data-icon="inline-start" />
                Edit
              </Button>
            </div>
          ) : null
        }
      />

      {!isNew && mode === "view" ? (
        <>
          <div className="metric-strip lg:grid-cols-4">
            <div className="metric-tile metric-tile-primary">
              <p className="metric-label">Current AP</p>
              <p className="metric-value">
                {formatAud(Number(ingredient!.currentPriceAP))}
              </p>
              <p className="metric-meta">
                updated {priceFreshnessLabel.toLowerCase()}
              </p>
            </div>
            <div className="metric-tile">
              <p className="metric-label">Buying formats</p>
              <p className="metric-value">{packRowsSorted.length}</p>
              <p className="metric-meta">
                pack definitions available for purchase matching
              </p>
            </div>
            <div className="metric-tile">
              <p className="metric-label">Recipes using this</p>
              <p className="metric-value">{ingredient!._count.recipeLines}</p>
              <p className="metric-meta">
                recipe line{ingredient!._count.recipeLines === 1 ? "" : "s"} currently depending on this ingredient
              </p>
            </div>
            <div className="metric-tile metric-tile-secondary">
              <p className="metric-label">Latest purchase</p>
              <p className="metric-value text-[1.4rem]">
                {ingredient!.latestPurchase
                  ? formatDateLabel(ingredient!.latestPurchase.invoiceDate)
                  : "Never"}
              </p>
              <p className="metric-meta">
                {ingredient!.latestPurchase
                  ? `${ingredient!.latestPurchase.supplierName} · ${formatAud(Number(ingredient!.latestPurchase.baseUnitCost))}/${ingredient!.baseUnit.toLowerCase()}`
                  : "no purchase evidence recorded yet"}
              </p>
            </div>
          </div>

          {activeConversions.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium text-muted-foreground">Unit conversions:</span>
              {activeConversions.map((conversion) => (
                <Badge
                  key={conversion.label}
                  variant="secondary"
                  className="rounded-full px-3 py-1 text-xs"
                >
                  1 {conversion.label} = {conversion.factor}{" "}
                  {ingredient!.baseUnit.toLowerCase()}
                </Badge>
              ))}
            </div>
          ) : null}

          <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
            <CardHeader>
              <CardTitle>Buying context</CardTitle>
              <CardDescription>
                Review pricing freshness, supplier coverage and purchase history
                before changing the live AP benchmark used by recipes.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <div className="shell-card-muted px-4 py-4">
                <p className="metric-label">Supplier coverage</p>
                <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
                  {supplierCount}
                </p>
                <p className="metric-meta">
                  distinct supplier{supplierCount === 1 ? "" : "s"} across saved packs
                </p>
              </div>
              <div className="shell-card-muted px-4 py-4">
                <p className="metric-label">Priced packs</p>
                <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
                  {packRowsSorted.filter((row) => row.price > 0).length}
                </p>
                <p className="metric-meta">
                  buying formats already carrying supplier price evidence
                </p>
              </div>
              <div className="shell-card-muted px-4 py-4">
                <p className="metric-label">Purchase history</p>
                <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
                  {ingredient!._count.purchaseLines}
                </p>
                <p className="metric-meta">
                  normalized purchase line{ingredient!._count.purchaseLines === 1 ? "" : "s"} recorded for this ingredient
                </p>
              </div>
              <div className="shell-card-muted px-4 py-4">
                <p className="metric-label">Default yield</p>
                <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
                  {ingredient!.defaultYieldPct}%
                </p>
                <p className="metric-meta">
                  fallback edible yield when a pack override is not defined
                </p>
              </div>
            </CardContent>
          </Card>

          {packRowsSorted.length > 0 ? (
            <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
              <CardHeader>
                <CardTitle>Packs &amp; Vendors</CardTitle>
                <CardDescription>
                  Pack sizes, vendor sources, and their base-unit factor for this
                  ingredient.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="table-shell-muted">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <SortableTableHead
                          column="packName"
                          label="Pack name"
                          sort={sort}
                          onSort={toggleSort}
                        >
                          Pack name
                        </SortableTableHead>
                        <SortableTableHead
                          column="vendor"
                          label="Vendor"
                          sort={sort}
                          onSort={toggleSort}
                          className="hidden md:table-cell"
                        >
                          Vendor
                        </SortableTableHead>
                        <SortableTableHead
                          column="factor"
                          label={`Factor (${ingredient!.baseUnit.toLowerCase()})`}
                          sort={sort}
                          onSort={toggleSort}
                          align="right"
                          className="hidden md:table-cell"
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
                        <SortableTableHead
                          column="apUnit"
                          label={`AP / ${ingredient!.baseUnit.toLowerCase()}`}
                          sort={sort}
                          onSort={toggleSort}
                          align="right"
                          className="hidden lg:table-cell"
                        >
                          AP / {ingredient!.baseUnit.toLowerCase()}
                        </SortableTableHead>
                        <TableHead className="hidden text-right text-[0.7rem] font-medium uppercase tracking-[0.12em] text-muted-foreground lg:table-cell">
                          Yield
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {packRowsSorted.map((row) => (
                        <TableRow key={row.packName}>
                          <TableCell className="font-medium">
                            <div className="flex flex-col gap-1">
                              <span>{row.packName}</span>
                              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground md:hidden">
                                <span>{row.vendor || "No vendor"}</span>
                                <span>
                                  {row.factor}{" "}
                                  {ingredient!.baseUnit.toLowerCase()}
                                </span>
                                {row.impliedUnitCost != null ? (
                                  <span>
                                    {formatAud(row.impliedUnitCost)}/
                                    {ingredient!.baseUnit.toLowerCase()}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="hidden text-muted-foreground md:table-cell">
                            {row.vendor ? (
                              <div className="flex flex-col gap-0.5">
                                <span>{row.vendor}</span>
                                {row.leadTimeDays != null ? (
                                  <span className="text-xs text-muted-foreground/70">
                                    {row.leadTimeDays}d lead time
                                  </span>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-border">—</span>
                            )}
                          </TableCell>
                          <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">
                            {row.factor}
                          </TableCell>
                          <TableCell className="text-right tabular-nums font-semibold">
                            {row.price > 0 ? (
                              formatAud(row.price)
                            ) : (
                              <span className="text-border">—</span>
                            )}
                          </TableCell>
                          <TableCell className="hidden text-right tabular-nums text-muted-foreground lg:table-cell">
                            {row.impliedUnitCost != null ? (
                              `${formatAud(row.impliedUnitCost)}/${ingredient!.baseUnit.toLowerCase()}`
                            ) : (
                              <span className="text-border">—</span>
                            )}
                          </TableCell>
                          <TableCell className="hidden text-right tabular-nums text-muted-foreground lg:table-cell">
                            {row.yieldPct != null ? (
                              <div className="flex flex-col gap-0.5">
                                <span>{row.yieldPct}%</span>
                                <span className="text-[0.68rem] uppercase tracking-[0.14em] text-muted-foreground/70">
                                  override
                                </span>
                              </div>
                            ) : (
                              <div className="flex flex-col gap-0.5">
                                <span>{ingredient!.defaultYieldPct}%</span>
                                <span className="text-[0.68rem] uppercase tracking-[0.14em] text-muted-foreground/70">
                                  default
                                </span>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
              <CardContent className="py-6">
                <AdminEmptyState
                  icon={<FlaskConical />}
                  title="No packs defined"
                  description="Add at least one pack to capture vendor-specific buying formats and improve purchase matching."
                  action={
                    <Button variant="outline" size="sm" onClick={openEdit}>
                      <Plus data-icon="inline-start" />
                      Add Pack
                    </Button>
                  }
                  className="border-0 bg-transparent px-0 py-2"
                />
              </CardContent>
            </Card>
          )}
        </>
      ) : (
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1.32fr)_minmax(18rem,0.68fr)] 2xl:grid-cols-[minmax(0,1.36fr)_minmax(18rem,0.64fr)]">
          <div className="flex flex-col gap-6">
            <AdminStickyActionBar
              summary={
                <div className="grid gap-x-5 gap-y-2 text-sm text-muted-foreground sm:grid-cols-2 2xl:flex 2xl:flex-wrap 2xl:items-center">
                  <Badge variant={dirtyStatusVariant} className="px-2 py-1">
                    {dirtyStatusLabel}
                  </Badge>
                  <span>
                    <span className="font-semibold text-foreground">
                      {packRows.length}
                    </span>{" "}
                    {packRows.length === 1 ? "pack" : "packs"}
                  </span>
                  <span>
                    <span className="font-semibold text-foreground">
                      {conversionRows.filter((row) => row.label.trim() && Number(row.factor) > 0).length}
                    </span>{" "}
                    conversions
                  </span>
                  <span>
                    <span className="font-semibold text-foreground">
                      {form.baseUnit}
                    </span>{" "}
                    base unit
                  </span>
                  <span>
                    <span className="font-semibold text-foreground">
                      {formatAud(Number(form.currentPriceAP))}
                    </span>{" "}
                    / {form.baseUnit.toLowerCase()}
                  </span>
                  {!isNew ? <span>priced {priceFreshnessLabel.toLowerCase()}</span> : null}
                </div>
              }
            >
              <Button variant="outline" onClick={handleCancelEdit}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? (
                  <>
                    <Loader2
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                    {isNew ? "Creating Ingredient" : "Saving Ingredient"}
                  </>
                ) : isNew ? (
                  "Create Ingredient"
                ) : (
                  "Save Ingredient Changes"
                )}
              </Button>
            </AdminStickyActionBar>

            <AdminEditorSection
              title="Core setup"
              description="Set the pricing baseline first. Packs below should only refine how the market buys this ingredient."
            >
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(16rem,0.85fr)]">
                <div className="grid gap-5 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <Label htmlFor="ingredient-name">Ingredient name</Label>
                    <Input
                      id="ingredient-name"
                      value={form.name}
                      onChange={(e) =>
                        setForm({ ...form, name: e.target.value })
                      }
                      placeholder="e.g. Chicken thigh, bone-in"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="ingredient-unit">Base unit</Label>
                    <Select
                      value={form.baseUnit}
                      onValueChange={(v) => setForm({ ...form, baseUnit: v })}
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
                    <Label htmlFor="ingredient-price">
                      Price AP (AUD per unit)
                    </Label>
                    <Input
                      id="ingredient-price"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min={0}
                      value={form.currentPriceAP}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          currentPriceAP: Number(e.target.value),
                        })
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
                      onChange={(e) =>
                        setForm({
                          ...form,
                          defaultYieldPct: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 rounded-2xl border border-border/50 bg-card/60 px-5 py-5 sm:col-span-2">
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-semibold text-foreground">
                        Use in live calculations
                      </p>
                      <p className="text-sm leading-6 text-muted-foreground">
                        Inactive ingredients stay in history but stop appearing
                        as active costing inputs.
                      </p>
                    </div>
                    <Switch
                      checked={form.isActive}
                      onCheckedChange={(checked) =>
                        setForm({ ...form, isActive: checked })
                      }
                      aria-label="Toggle ingredient active state"
                    />
                  </div>
                </div>

                <AdminSummaryCard
                  title="Costing snapshot"
                  rows={[
                    { label: "Base unit", value: form.baseUnit },
                    {
                      label: "Default yield",
                      value: `${form.defaultYieldPct || 0}%`,
                    },
                    { label: "Structured packs", value: structuredPackCount },
                    {
                      label: "Recipes using",
                      value: isNew ? "—" : ingredient!._count.recipeLines,
                    },
                  ]}
                  footer={{
                    label: "Current AP",
                    value: formatAud(Number(form.currentPriceAP)),
                  }}
                  className="max-w-none bg-background/18"
                />
              </div>
            </AdminEditorSection>

            <AdminEditorSection
              title="Invoice conversions"
              description={`Optional. Define explicit invoice or vendor labels that normalize into ${form.baseUnit}. Example: box, case, tray, bucket.`}
              action={
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={addConversionRow}
                >
                  <Plus data-icon="inline-start" />
                  Add conversion
                </Button>
              }
            >
              {conversionRows.length > 0 ? (
                <div className="flex flex-col gap-4">
                  {conversionRows.map((row, index) => (
                    <Card
                      key={`conversion-${index}`}
                      className="gap-0 rounded-xl border-border/45 bg-card/40 shadow-none"
                    >
                      <CardContent className="grid gap-4 px-5 py-5 md:grid-cols-[minmax(0,1fr)_12rem_auto] md:items-end">
                        <div className="flex flex-col gap-2">
                          <Label htmlFor={`conversion-label-${index}`}>Invoice label</Label>
                          <Input
                            id={`conversion-label-${index}`}
                            value={row.label}
                            onChange={(event) =>
                              updateConversionRow(index, "label", event.target.value)
                            }
                            placeholder="e.g. case, tray, bucket"
                          />
                        </div>
                        <div className="flex flex-col gap-2">
                          <Label htmlFor={`conversion-factor-${index}`}>
                            Base quantity
                          </Label>
                          <Input
                            id={`conversion-factor-${index}`}
                            type="number"
                            inputMode="decimal"
                            min="0.001"
                            step="any"
                            value={row.factor}
                            onChange={(event) =>
                              updateConversionRow(index, "factor", event.target.value)
                            }
                            placeholder={`qty in ${form.baseUnit.toLowerCase()}`}
                          />
                        </div>
                        <div className="flex items-center gap-3 md:justify-end">
                          <Badge variant="outline" className="rounded-full px-2.5 py-1">
                            1 {row.label.trim() || "label"} ={" "}
                            {row.factor || "—"} {form.baseUnit.toLowerCase()}
                          </Badge>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            type="button"
                            onClick={() => removeConversionRow(index)}
                            aria-label={`Remove conversion ${index + 1}`}
                            className="size-8 shrink-0 rounded-full p-1 text-muted-foreground hover:text-foreground"
                          >
                            <X />
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : (
                <AdminEmptyState
                  icon={<ArrowRightLeft />}
                  title="No explicit conversions yet"
                  description="Add only the invoice labels your suppliers actually use. Purchase normalization will reuse these mappings directly."
                  action={
                    <Button variant="outline" size="sm" onClick={addConversionRow}>
                      <Plus data-icon="inline-start" />
                      Add conversion
                    </Button>
                  }
                  className="border-0 bg-transparent px-0 py-2"
                />
              )}
            </AdminEditorSection>

            <AdminEditorSection
              title="Packs & vendors"
              description="Scan the buying formats fast, then open only the packs that need editing."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={addPackRow}
                >
                  <Plus data-icon="inline-start" />
                  Add Pack
                </Button>
              }
            >
              {packRows.length > 0 ? (
                <div className="flex flex-col gap-5">
                  <div className="metric-strip lg:grid-cols-3">
                    <div className="metric-tile">
                      <p className="metric-label">Structured packs</p>
                      <p className="metric-value">{structuredPackCount}</p>
                      <p className="metric-meta">
                        buying formats mapped for invoice matching
                      </p>
                    </div>
                    <div className="metric-tile metric-tile-primary">
                      <p className="metric-label">Priced packs</p>
                      <p className="metric-value">{pricedPackCount}</p>
                      <p className="metric-meta">
                        supplier price already on record
                      </p>
                    </div>
                    <div className="metric-tile metric-tile-secondary">
                      <p className="metric-label">Needs attention</p>
                      <p className="metric-value">{packAttentionCount}</p>
                      <p className="metric-meta">
                        rows still missing conversion or yield hygiene
                      </p>
                    </div>
                  </div>

                  {packRows.map((row, i) => {
                    const diagnostic = packDiagnostics[i];
                    const isInvalid = diagnostic
                      ? diagnostic.issues.length > 0
                      : false;
                    const selectedSupplier = row.supplierId
                      ? suppliers.find((supplier) => supplier.id === row.supplierId)
                      : null;
                    const supplierLabel = row.supplierId
                      ? (selectedSupplier?.name ?? "Vendor linked")
                      : "No vendor selected";
                    const unitCostDelta =
                      diagnostic?.unitCost != null
                        ? diagnostic.unitCost - Number(form.currentPriceAP)
                        : null;

                    return (
                      <AdminBuilderCard
                        key={i}
                        className="min-w-0 overflow-hidden"
                        eyebrow={`Pack ${i + 1}`}
                        title={row.packName.trim() || "Name this buying format"}
                        description={
                          row.supplierId
                            ? `${supplierLabel} · ${row.factor || "—"} ${form.baseUnit.toLowerCase()} per pack`
                            : "Choose the vendor and define how this pack converts into the ingredient base unit."
                        }
                        meta={
                          <>
                            {row.factor ? (
                              <Badge
                                variant="outline"
                                className="rounded-full px-2.5 py-1 text-[0.68rem]"
                              >
                                1 pack = {row.factor} {form.baseUnit.toLowerCase()}
                              </Badge>
                            ) : null}
                            {selectedSupplier ? (
                              <Badge
                                variant="outline"
                                className="rounded-full px-2.5 py-1 text-[0.68rem]"
                              >
                                {selectedSupplier.leadTimeDays}d lead time
                              </Badge>
                            ) : null}
                            {diagnostic?.unitCost != null ? (
                              <Badge
                                variant="secondary"
                                className="rounded-full px-2.5 py-1 text-[0.68rem]"
                              >
                                {formatAud(diagnostic.unitCost)} /{" "}
                                {form.baseUnit.toLowerCase()}
                              </Badge>
                            ) : null}
                            {unitCostDelta !== null ? (
                              <Badge
                                variant="outline"
                                className="rounded-full px-2.5 py-1 text-[0.68rem]"
                              >
                                {unitCostDelta > 0 ? "+" : ""}
                                {formatAud(unitCostDelta)} vs live
                              </Badge>
                            ) : null}
                            {diagnostic?.issues.length
                              ? diagnostic.issues.map((issue) => (
                                  <Badge
                                    key={`${i}-${issue}`}
                                    variant="outline"
                                    className="rounded-full px-2.5 py-1 text-[0.68rem] whitespace-normal wrap-break-word"
                                  >
                                    {issue}
                                  </Badge>
                                ))
                              : null}
                          </>
                        }
                        status={isInvalid ? "attention" : "ready"}
                        collapsible
                        defaultOpen={isInvalid || !row.packName.trim() || i === 0}
                        expandLabel="Edit"
                        collapseLabel="Collapse"
                        density="compact"
                        action={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            type="button"
                            onClick={() => removePackRow(i)}
                            aria-label="Remove pack"
                            className="size-8 shrink-0 rounded-full p-1 text-muted-foreground hover:text-foreground"
                          >
                            <X />
                          </Button>
                        }
                      >
                        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.12fr)_minmax(17rem,0.88fr)]">
                          <div className="flex min-w-0 flex-col gap-4">
                            <div
                              className={`grid gap-4 ${PACK_DETAIL_COLUMNS}`}
                            >
                              <div className="flex min-w-0 flex-col gap-2">
                                <Label htmlFor={`pack-name-${i}`}>
                                  Pack name
                                </Label>
                                <Input
                                  id={`pack-name-${i}`}
                                  placeholder="Pack name (e.g. Case 6 x 2L)"
                                  value={row.packName}
                                  onChange={(e) =>
                                    updatePackRow(i, "packName", e.target.value)
                                  }
                                  className="min-w-0"
                                  aria-label={`Pack name ${i + 1}`}
                                />
                              </div>

                              <div className="flex min-w-0 flex-col gap-2">
                                <Label>Vendor</Label>
                                <SearchableSelect
                                  value={row.supplierId || NO_VENDOR_VALUE}
                                  onValueChange={(value) =>
                                    selectSupplier(i, value)
                                  }
                                  options={supplierOptions}
                                  placeholder="Select vendor"
                                  searchPlaceholder="Filter supplier by name..."
                                  emptyText="No suppliers match that search."
                                  ariaLabel={`Vendor ${i + 1}`}
                                  className="min-w-0"
                                />
                              </div>
                            </div>

                            <div className="grid items-start gap-4 md:grid-cols-3">
                              <div className="flex min-w-0 flex-col gap-2">
                                <Label>Base qty</Label>
                                <Input
                                  type="number"
                                  inputMode="decimal"
                                  placeholder={`qty in ${form.baseUnit.toLowerCase()}`}
                                  value={row.factor}
                                  onChange={(e) =>
                                    updatePackRow(i, "factor", e.target.value)
                                  }
                                  className="min-w-0"
                                  min="0.001"
                                  step="any"
                                  aria-label={`Factor ${i + 1}`}
                                />
                              </div>
                              <div className="flex min-w-0 flex-col gap-2">
                                <Label>Cost / pack</Label>
                                <Input
                                  type="number"
                                  inputMode="decimal"
                                  placeholder="cost/pack"
                                  value={row.price}
                                  onChange={(e) =>
                                    updatePackRow(i, "price", e.target.value)
                                  }
                                  className="min-w-0"
                                  min="0"
                                  step="0.01"
                                  aria-label={`Cost per pack ${i + 1}`}
                                />
                              </div>
                              <div className="flex min-w-0 flex-col gap-2">
                                <Label>Yield %</Label>
                                <Input
                                  type="number"
                                  inputMode="decimal"
                                  placeholder="yield %"
                                  value={row.yieldPct}
                                  onChange={(e) =>
                                    updatePackRow(i, "yieldPct", e.target.value)
                                  }
                                  className="min-w-0"
                                  min="1"
                                  max="100"
                                  step="1"
                                  aria-label={`Yield ${i + 1}`}
                                />
                              </div>
                            </div>
                          </div>

                          <div className="shell-card-muted px-4 py-4">
                            <div className="flex flex-col gap-3">
                              <div>
                                <p className="eyebrow">Conversion summary</p>
                                <p className="mt-2 text-[1.02rem] font-semibold tracking-[-0.03em] text-foreground">
                                  {row.factor
                                    ? `1 pack = ${row.factor} ${form.baseUnit.toLowerCase()}`
                                    : `Define the ${form.baseUnit.toLowerCase()} conversion`}
                                </p>
                              </div>

                              <Separator className="bg-border/55" />

                              <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-1">
                                <div className="flex items-start justify-between gap-3">
                                  <p className="metric-label">Vendor</p>
                                  <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                    {supplierLabel}
                                  </p>
                                </div>
                                <div className="flex items-start justify-between gap-3">
                                  <p className="metric-label">Lead time</p>
                                  <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                    {selectedSupplier
                                      ? `${selectedSupplier.leadTimeDays} day${selectedSupplier.leadTimeDays === 1 ? "" : "s"}`
                                      : "Not assigned"}
                                  </p>
                                </div>
                                <div className="flex items-start justify-between gap-3">
                                  <p className="metric-label">AP / unit</p>
                                  <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                    {diagnostic?.unitCost != null
                                      ? `${formatAud(diagnostic.unitCost)} / ${form.baseUnit.toLowerCase()}`
                                      : "Needs factor + cost"}
                                  </p>
                                </div>
                                <div className="flex items-start justify-between gap-3">
                                  <p className="metric-label">Yield</p>
                                  <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                    {row.yieldPct
                                      ? `${row.yieldPct}%`
                                      : "Uses ingredient default"}
                                  </p>
                                </div>
                                <div className="flex items-start justify-between gap-3">
                                  <p className="metric-label">Vs live AP</p>
                                  <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                    {unitCostDelta === null
                                      ? "Needs factor + cost"
                                      : `${unitCostDelta > 0 ? "+" : ""}${formatAud(unitCostDelta)} / ${form.baseUnit.toLowerCase()}`}
                                  </p>
                                </div>
                              </div>

                              {!diagnostic?.hasPrice ? (
                                <p className="text-sm leading-6 text-muted-foreground">
                                  Add supplier price so invoice matching can
                                  update live AP with stronger evidence.
                                </p>
                              ) : (
                                <p className="text-sm leading-6 text-muted-foreground">
                                  {unitCostDelta !== null && Math.abs(unitCostDelta) > 0.001
                                    ? "This pack would move the current live AP benchmark."
                                    : "This pack already aligns with the current live AP benchmark."}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      </AdminBuilderCard>
                    );
                  })}
                </div>
              ) : (
                <AdminEmptyState
                  icon={<FlaskConical />}
                  title="No packs added yet"
                  description="Add a buying format when this ingredient is purchased as a case, tub or supplier-specific invoice unit."
                  className="border-border/60 bg-background/50 py-6"
                />
              )}
            </AdminEditorSection>

            {error ? (
              <Alert variant="destructive">
                <FlaskConical className="h-4 w-4" />
                <AlertTitle>Ingredient could not be saved</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
          </div>

          <div className="flex flex-col gap-5 xl:sticky xl:top-28 xl:self-start">
            <AdminReadinessCard
              title="Costing readiness"
              description="Use this rail to confirm the ingredient can safely feed recipes, invoice matching and live AP."
              rows={[
                { label: "Base unit", value: form.baseUnit },
                {
                  label: "Default yield",
                  value: `${form.defaultYieldPct || 0}%`,
                },
                { label: "Structured packs", value: structuredPackCount },
                {
                  label: "Current AP",
                  value: formatAud(Number(form.currentPriceAP)),
                },
                {
                  label: "Recipes using",
                  value: isNew ? "—" : ingredient!._count.recipeLines,
                  emphasis: "secondary",
                },
                {
                  label: "Purchase history",
                  value: isNew ? "—" : ingredient!._count.purchaseLines,
                  emphasis: "secondary",
                },
              ]}
              checks={ingredientChecks}
            />

            <AdminRailNote
              icon={<FlaskConical className="h-4 w-4" />}
              title="Pricing discipline"
              description="Small yield or AP changes ripple through every recipe. Keep this catalogue conservative, current and easy to audit."
            />
          </div>
        </div>
      )}

      <AdminUnsavedChangesDialog
        open={unsavedChanges.dialogOpen}
        onCancel={unsavedChanges.cancelDiscard}
        onConfirm={unsavedChanges.confirmDiscard}
      />
    </div>
  );
}
