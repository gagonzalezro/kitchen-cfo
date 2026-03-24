"use client";

import { Suspense, startTransition, useDeferredValue, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud, formatDateLabel } from "@/lib/format";
import { AdminEmptyState } from "@/components/admin/empty-state";
import { AdminPageHeader } from "@/components/admin/page-header";
import { AdminSavedViews } from "@/components/admin/saved-views";
import { AdminTableCellStack } from "@/components/admin/table-cell-stack";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia, EmptyContent } from "@/components/ui/empty";
import { TableSkeleton } from "@/components/admin/table-skeleton";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { TablePagination, useTablePagination } from "@/components/admin/table-pagination";
import { SortableTableHead, useTableSort } from "@/components/admin/sortable-table-head";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Switch } from "@/components/ui/switch";
import { FlaskConical } from "lucide-react";
import { sortItems } from "@/lib/table-sort";
import { useToggleActive } from "@/lib/use-toggle-active";

interface Ingredient {
  id: string;
  name: string;
  baseUnit: string;
  defaultYieldPct: number;
  currentPriceAP: number;
  priceUpdatedAt: string;
  isActive: boolean;
  packCount: number;
  supplierCount: number;
  pricedPackCount: number;
  recipeCount: number;
  purchaseCount: number;
}

type StatusFilter = "all" | "active" | "inactive";
type IngredientSortKey =
  | "name"
  | "baseUnit"
  | "yield"
  | "price"
  | "status";

function IngredientsPageContent() {
  const session = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [loading, setLoading] = useState(true);
  const { sort, toggleSort } = useTableSort<IngredientSortKey>({
    key: "name",
    direction: "asc",
  });
  const { toggle: toggleActive, togglingId } = useToggleActive<Ingredient>("/api/ingredients", setIngredients);
  const rawFilter = searchParams.get("view");
  const filter: StatusFilter =
    rawFilter === "active" || rawFilter === "inactive" ? rawFilter : "all";
  const search = searchParams.get("q") ?? "";
  const deferredSearch = useDeferredValue(search);

  useEffect(() => {
    if (session.isPending || !session.data) return;

    let cancelled = false;

    async function loadInitial() {
      const res = await fetch("/api/ingredients");
      const data = res.ok ? await res.json() : null;

      if (cancelled) return;

      if (data) {
        setIngredients(data);
      }

      setLoading(false);
    }

    void loadInitial();

    return () => {
      cancelled = true;
    };
  }, [session.isPending, session.data]);

  const filteredIngredients = useMemo(() => {
    let result = ingredients;
    if (filter === "active") {
      result = result.filter((i) => i.isActive);
    } else if (filter === "inactive") {
      result = result.filter((i) => !i.isActive);
    }
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      result = result.filter((i) => i.name.toLowerCase().includes(q) || i.baseUnit.toLowerCase().includes(q));
    }
    return result;
  }, [ingredients, filter, deferredSearch]);
  const sortedIngredients = useMemo(
    () =>
      sortItems(filteredIngredients, sort, {
        name: (ingredient) => ingredient.name,
        baseUnit: (ingredient) => ingredient.baseUnit,
        yield: (ingredient) => ingredient.defaultYieldPct,
        price: (ingredient) => ingredient.currentPriceAP,
        status: (ingredient) => (ingredient.isActive ? "Active" : "Inactive"),
      }),
    [filteredIngredients, sort]
  );
  const ingredientsPagination = useTablePagination(sortedIngredients);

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
  const viewOptions = useMemo(
    () => [
      {
        value: "all" as const,
        label: "All",
        description: "Every ingredient in the catalogue, regardless of live status.",
        count: ingredients.length,
      },
      {
        value: "active" as const,
        label: "Active",
        description: "Only ingredients currently feeding live costing calculations.",
        count: activeCount,
      },
      {
        value: "inactive" as const,
        label: "Inactive",
        description: "Archived ingredients kept for history but excluded from live costing.",
        count: Math.max(ingredients.length - activeCount, 0),
      },
    ],
    [ingredients.length, activeCount]
  );

  function updateViewParams(next: { view?: StatusFilter; q?: string }) {
    const params = new URLSearchParams(searchParams.toString());
    const nextView = next.view ?? filter;
    const nextQuery = next.q ?? search;

    if (nextView === "all") {
      params.delete("view");
    } else {
      params.set("view", nextView);
    }

    if (nextQuery.trim()) {
      params.set("q", nextQuery);
    } else {
      params.delete("q");
    }

    const query = params.toString();
    ingredientsPagination.resetPage();
    startTransition(() => {
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    });
  }

  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Cost Inputs"
        title="Ingredients"
        description="Keep the raw cost model clean. Units, yields and active purchase prices feed every downstream recipe, purchase normalization and report."
        action={
          <Button onClick={() => router.push("/admin/ingredients/new")}>
            <Plus data-icon="inline-start" />
            Add Ingredient
          </Button>
        }
        metrics={[
          {
            label: "Catalogue Size",
            value: ingredients.length,
            description: "tracked ingredients",
          },
          {
            label: "Active Coverage",
            value: `${activePct}%`,
            description: `${activeCount} marked live`,
          },
          {
            label: "Average Yield",
            value: `${avgYield.toFixed(0)}%`,
            description: "default edible yield",
          },
          {
            label: "Average AP Cost",
            value: formatAud(avgPrice),
            description: "current purchase price",
          },
        ]}
      />

      <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
        <CardHeader>
          <CardTitle>Ingredient Library</CardTitle>
          <CardDescription>Review costing inputs before you touch recipes. Every edit updates the engine baseline immediately.</CardDescription>
        </CardHeader>
        <CardContent>
        {!loading && ingredients.length > 0 && (
          <TableToolbar
            searchPlaceholder="Filter ingredients by name or unit..."
            searchValue={search}
            onSearch={(term) => updateViewParams({ q: term })}
            count={filteredIngredients.length}
            filters={
              <AdminSavedViews
                label="Saved views"
                value={filter}
                onValueChange={(value) => updateViewParams({ view: value })}
                options={viewOptions}
              />
            }
          />
        )}
        {loading ? (
          <TableSkeleton columns={5} />
        ) : ingredients.length === 0 ? (
          <div className="py-8">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><FlaskConical /></EmptyMedia>
                <EmptyTitle>No ingredients yet</EmptyTitle>
                <EmptyDescription>Start by adding the core products your kitchen buys every week so recipe costing has something reliable to calculate from.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={() => router.push("/admin/ingredients/new")}>
                  <Plus data-icon="inline-start" />
                  Add the first ingredient
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        ) : filteredIngredients.length === 0 ? (
          <div className="py-8">
            <AdminEmptyState
              icon={<FlaskConical />}
              title="No ingredients match your filter"
              description="Try another search term or reset the status filter."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => updateViewParams({ q: "", view: "all" })}
                >
                  Clear filters
                </Button>
              }
              className="border-0 bg-transparent py-2"
            />
          </div>
        ) : (
          <div className="table-shell-muted">
            <Table>
                <TableHeader>
                  <TableRow>
                    <SortableTableHead column="name" label="Name" sort={sort} onSort={toggleSort}>
                      Name
                    </SortableTableHead>
                    <SortableTableHead column="baseUnit" label="Base Unit" sort={sort} onSort={toggleSort}>
                      Base Unit
                    </SortableTableHead>
                    <SortableTableHead column="yield" label="Yield" sort={sort} onSort={toggleSort}>
                      Yield
                    </SortableTableHead>
                    <SortableTableHead column="price" label="Price AP" sort={sort} onSort={toggleSort}>
                      Price AP
                    </SortableTableHead>
                    <SortableTableHead column="status" label="Status" sort={sort} onSort={toggleSort}>
                      Status
                    </SortableTableHead>
                  </TableRow>
                </TableHeader>
              <TableBody>
                {ingredientsPagination.pageItems.map((ingredient) => (
                  <TableRow
                    key={ingredient.id}
                    className="cursor-pointer"
                    tabIndex={0}
                    onClick={() => router.push(`/admin/ingredients/${ingredient.id}`)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(`/admin/ingredients/${ingredient.id}`); } }}
                  >
                    <TableCell>
                      <AdminTableCellStack
                        title={ingredient.name}
                        description={`${ingredient.recipeCount} recipe line${ingredient.recipeCount === 1 ? "" : "s"} · ${ingredient.purchaseCount} purchase line${ingredient.purchaseCount === 1 ? "" : "s"}`}
                      />
                    </TableCell>
                    <TableCell>
                      <AdminTableCellStack
                        title={ingredient.baseUnit}
                        description={
                          ingredient.packCount > 0
                            ? `${ingredient.packCount} pack${ingredient.packCount === 1 ? "" : "s"} · ${ingredient.supplierCount} supplier${ingredient.supplierCount === 1 ? "" : "s"}`
                            : "No structured pack conversions"
                        }
                        titleClassName="uppercase text-muted-foreground"
                      />
                    </TableCell>
                    <TableCell>
                      <AdminTableCellStack
                        title={`${Number(ingredient.defaultYieldPct)}%`}
                        description="Default edible yield"
                        titleClassName="tabular-nums"
                      />
                    </TableCell>
                    <TableCell>
                      <AdminTableCellStack
                        title={formatAud(Number(ingredient.currentPriceAP))}
                        description={`Updated ${formatDateLabel(ingredient.priceUpdatedAt)}`}
                        titleClassName="tabular-nums"
                      />
                    </TableCell>
                    <TableCell
                      className="py-1"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-2">
                        <Switch
                          size="sm"
                          checked={ingredient.isActive}
                          disabled={togglingId === ingredient.id}
                          onCheckedChange={() => toggleActive(ingredient)}
                          aria-label={`${ingredient.isActive ? "Deactivate" : "Activate"} ${ingredient.name}`}
                        />
                        <span className="text-xs text-muted-foreground">
                          {ingredient.isActive ? "Active" : "Inactive"}
                        </span>
                      </div>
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

export default function IngredientsPage() {
  return (
    <Suspense fallback={<TableSkeleton columns={5} />}>
      <IngredientsPageContent />
    </Suspense>
  );
}
