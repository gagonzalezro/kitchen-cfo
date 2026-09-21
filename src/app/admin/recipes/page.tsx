"use client";

import { Suspense, useDeferredValue, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChefHat, Plus } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud } from "@/lib/format";
import { useViewParams } from "@/lib/use-view-params";
import { AdminEmptyState } from "@/components/admin/empty-state";
import { AdminPageHeader } from "@/components/admin/page-header";
import { AdminSavedViews } from "@/components/admin/saved-views";
import { AdminTableCellStack } from "@/components/admin/table-cell-stack";
import { RecipeFastTrackPanel } from "@/components/admin/recipe-fast-track-panel";
import type { RecipeFastTrackResponse } from "@/services/admin/recipe-fast-track";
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
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { sortItems } from "@/lib/table-sort";
import { useToggleActive } from "@/lib/use-toggle-active";

interface Recipe {
  id: string;
  name: string;
  yieldServings: number;
  isActive: boolean;
  batchCostAud: number;
  theoreticalCostAud: number;
  posItemCount: number;
  parentRecipeCount: number;
  ingredients: Array<{
    ingredientId: string;
    quantityEP: number | string;
    yieldPctOverride?: number | null;
    ingredient: { name: string; baseUnit: string; defaultYieldPct: number | string; currentPriceAP: number | string };
  }>;
  subRecipes: Array<{
    subRecipeId: string;
    quantity: number | string;
    subRecipe: { id: string; name: string };
  }>;
  posItems: Array<{
    recipeFactor: number | string;
    posItem: { id: string; name: string; posCode: string };
  }>;
}

type StatusFilter = "all" | "active" | "inactive";
type RecipeSortKey =
  | "name"
  | "servings"
  | "cost"
  | "ingredients"
  | "status";

function RecipesPageContent() {
  const session = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [fastTrack, setFastTrack] = useState<RecipeFastTrackResponse | null>(null);
  const [fastTrackLoading, setFastTrackLoading] = useState(true);
  const [fastTrackError, setFastTrackError] = useState<string | null>(null);
  const [fastTrackAttempt, setFastTrackAttempt] = useState(0);
  const { sort, toggleSort } = useTableSort<RecipeSortKey>({
    key: "name",
    direction: "asc",
  });
  const { toggle: toggleActive, togglingId } = useToggleActive<Recipe>("/api/recipes", setRecipes);
  const rawFilter = searchParams.get("view");
  const filter: StatusFilter =
    rawFilter === "active" || rawFilter === "inactive" ? rawFilter : "all";
  const search = searchParams.get("q") ?? "";
  const deferredSearch = useDeferredValue(search);

  useEffect(() => {
    if (session.isPending || !session.data) return;

    let cancelled = false;

    async function loadInitial() {
      const res = await fetch("/api/recipes");
      const data = res.ok ? await res.json() : null;

      if (cancelled) return;

      if (data) {
        setRecipes(data);
      }

      setLoading(false);
    }

    async function loadFastTrack() {
      try {
        const res = await fetch("/api/recipes/fast-track");
        if (cancelled) return;
        if (!res.ok) {
          setFastTrackError("Could not load the revenue ranking.");
          return;
        }
        const data = (await res.json()) as RecipeFastTrackResponse;
        setFastTrack(data);
        setFastTrackError(null);
      } catch {
        if (!cancelled) setFastTrackError("Could not load the revenue ranking.");
      } finally {
        if (!cancelled) setFastTrackLoading(false);
      }
    }

    void loadInitial();
    void loadFastTrack();

    return () => {
      cancelled = true;
    };
  }, [session.isPending, session.data, fastTrackAttempt]);

  const filteredRecipes = useMemo(() => {
    let result = recipes;
    if (filter === "active") {
      result = result.filter((recipe) => recipe.isActive);
    } else if (filter === "inactive") {
      result = result.filter((recipe) => !recipe.isActive);
    }
    if (deferredSearch.trim()) {
      const q = deferredSearch.toLowerCase();
      result = result.filter(
        (recipe) =>
          recipe.name.toLowerCase().includes(q) ||
          recipe.posItems.some((mapping) =>
            `${mapping.posItem.name} ${mapping.posItem.posCode}`
              .toLowerCase()
              .includes(q),
          ),
      );
    }
    return result;
  }, [recipes, filter, deferredSearch]);
  const sortedRecipes = useMemo(
    () =>
      sortItems(filteredRecipes, sort, {
        name: (recipe) => recipe.name,
        servings: (recipe) => Number(recipe.yieldServings),
        cost: (recipe) => Number(recipe.theoreticalCostAud),
        ingredients: (recipe) => recipe.ingredients.length + recipe.subRecipes.length,
        status: (recipe) => (recipe.isActive ? "Active" : "Inactive"),
      }),
    [filteredRecipes, sort]
  );
  const recipesPagination = useTablePagination(sortedRecipes);

  const { activeRecipes, avgLines, avgCost } = useMemo(() => {
    if (!recipes.length) return { activeRecipes: 0, avgLines: 0, avgCost: 0 };
    let active = 0;
    let lineSum = 0;
    let costSum = 0;
    for (const recipe of recipes) {
      if (recipe.isActive) active++;
      lineSum += recipe.ingredients.length + recipe.subRecipes.length;
      costSum += Number(recipe.theoreticalCostAud);
    }
    return {
      activeRecipes: active,
      avgLines: lineSum / recipes.length,
      avgCost: costSum / recipes.length,
    };
  }, [recipes]);
  const viewOptions = useMemo(
    () => [
      {
        value: "all" as const,
        label: "All",
        description: "Everything in the theoretical model, including archived recipe builds.",
        count: recipes.length,
      },
      {
        value: "active" as const,
        label: "Active",
        description: "Recipes currently considered live in the operating model.",
        count: activeRecipes,
      },
      {
        value: "inactive" as const,
        label: "Inactive",
        description: "Recipes kept for historical reference but not treated as live.",
        count: Math.max(recipes.length - activeRecipes, 0),
      },
    ],
    [recipes.length, activeRecipes]
  );

  const updateViewParams = useViewParams<StatusFilter>({
    currentView: filter,
    currentSearch: search,
    defaultView: "all",
    resetPage: recipesPagination.resetPage,
  });

  return (
    <div className="flex flex-col gap-8">
      <AdminPageHeader
        eyebrow="Theoretical Model"
        title="Recipes"
        description="Build the theoretical model dish by dish. Ingredient composition, yields and current costs combine here into the benchmark your weekly reports compare against."
        action={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => router.push("/admin/recipes/interview")}>
              <ChefHat data-icon="inline-start" />
              Recipe Builder
            </Button>
            <Button onClick={() => router.push("/admin/recipes/new")}>
              <Plus data-icon="inline-start" />
              Add Recipe
            </Button>
          </div>
        }
        metrics={[
          {
            label: "Recipe Count",
            value: recipes.length,
            description: "tracked menu builds",
          },
          {
            label: "Active Recipes",
            value: activeRecipes,
            description: "currently live",
          },
          {
            label: "Avg Lines",
            value: avgLines.toFixed(1),
            description: "ingredients + sub-recipes",
          },
          {
            label: "Avg Theoretical Cost",
            value: formatAud(avgCost),
            description: "per recipe build",
          },
        ]}
      />

      <RecipeFastTrackPanel
        data={fastTrack}
        loading={fastTrackLoading}
        error={fastTrackError}
        onRetry={() => {
          setFastTrackLoading(true);
          setFastTrackError(null);
          setFastTrackAttempt((attempt) => attempt + 1);
        }}
      />

      <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
        <CardHeader>
          <CardTitle>Recipe Matrix</CardTitle>
          <CardDescription>Use this table as the clean reference point for kitchen production, POS mapping and theoretical cost integrity.</CardDescription>
        </CardHeader>
        <CardContent>
        {!loading && recipes.length > 0 && (
          <TableToolbar
            searchPlaceholder="Filter recipes by name..."
            searchValue={search}
            onSearch={(term) => updateViewParams({ q: term })}
            count={filteredRecipes.length}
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
        ) : recipes.length === 0 ? (
          <div className="py-8">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><ChefHat /></EmptyMedia>
                <EmptyTitle>No recipes configured yet</EmptyTitle>
                <EmptyDescription>Create the menu items you want the engine to measure so sales and purchases can roll up into a meaningful weekly benchmark.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={() => router.push("/admin/recipes/new")}>
                  <Plus data-icon="inline-start" />
                  Create the first recipe
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        ) : filteredRecipes.length === 0 ? (
          <div className="py-8">
            <AdminEmptyState
              icon={<ChefHat />}
              title="No recipes match your filter"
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
                  <SortableTableHead column="name" label="Recipe" sort={sort} onSort={toggleSort}>
                    Recipe
                  </SortableTableHead>
                  <SortableTableHead column="servings" label="Servings" sort={sort} onSort={toggleSort} align="right">
                    Servings
                  </SortableTableHead>
                  <SortableTableHead column="cost" label="Theoretical Cost" sort={sort} onSort={toggleSort} align="right">
                    Theoretical Cost
                  </SortableTableHead>
                  <SortableTableHead column="ingredients" label="Lines" sort={sort} onSort={toggleSort}>
                    Lines
                  </SortableTableHead>
                  <SortableTableHead column="status" label="Status" sort={sort} onSort={toggleSort}>
                    Status
                  </SortableTableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recipesPagination.pageItems.map((recipe) => {
                  const totalLines = recipe.ingredients.length + recipe.subRecipes.length;
                  const mappedPosItems = recipe.posItems.slice(0, 2);
                  return (
                    <TableRow
                      key={recipe.id}
                      className="cursor-pointer"
                      tabIndex={0}
                      onClick={() => router.push(`/admin/recipes/${recipe.id}`)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(`/admin/recipes/${recipe.id}`); } }}
                    >
                      <TableCell>
                        <AdminTableCellStack
                          title={recipe.name}
                          description={`${recipe.posItemCount} POS mapping${recipe.posItemCount === 1 ? "" : "s"} · ${recipe.parentRecipeCount} parent recipe${recipe.parentRecipeCount === 1 ? "" : "s"}`}
                          meta={
                            mappedPosItems.length > 0 ? (
                              <>
                                {mappedPosItems.map((mapping) => (
                                  <span key={mapping.posItem.id}>
                                    {mapping.posItem.posCode} · {mapping.posItem.name}
                                  </span>
                                ))}
                                {recipe.posItemCount > mappedPosItems.length ? (
                                  <span>+{recipe.posItemCount - mappedPosItems.length} more</span>
                                ) : null}
                              </>
                            ) : (
                              <span>No POS items linked yet</span>
                            )
                          }
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <AdminTableCellStack
                          title={Number(recipe.yieldServings)}
                          description="Servings per batch"
                          titleClassName="tabular-nums text-muted-foreground"
                          className="items-end"
                          descriptionClassName="text-right"
                        />
                      </TableCell>
                      <TableCell className="text-right">
                        <AdminTableCellStack
                          title={formatAud(Number(recipe.theoreticalCostAud))}
                          description={`Batch ${formatAud(Number(recipe.batchCostAud))}`}
                          titleClassName="tabular-nums"
                          className="items-end"
                          descriptionClassName="text-right"
                        />
                      </TableCell>
                      <TableCell>
                        <AdminTableCellStack
                          title={<Badge variant="outline" className="w-fit">{totalLines} {totalLines === 1 ? "line" : "lines"}</Badge>}
                          description={`${recipe.ingredients.length} ingredient line${recipe.ingredients.length === 1 ? "" : "s"} · ${recipe.subRecipes.length} sub-recipe${recipe.subRecipes.length === 1 ? "" : "s"}`}
                          meta={
                            <>
                              {recipe.ingredients.slice(0, 3).map((ri) => (
                                <span key={ri.ingredientId}>
                                  {ri.ingredient.name} {Number(ri.quantityEP)}{ri.ingredient.baseUnit ? ` ${ri.ingredient.baseUnit}` : ""}
                                </span>
                              ))}
                              {recipe.subRecipes.slice(0, 2).map((sr) => (
                                <span key={sr.subRecipeId} className="italic">
                                  {sr.subRecipe.name}
                                </span>
                              ))}
                              {totalLines > 5 ? <span>+{totalLines - 5} more</span> : null}
                            </>
                          }
                          titleClassName="w-fit"
                          metaClassName="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground"
                        />
                      </TableCell>
                      <TableCell
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-2">
                          <Switch
                            size="sm"
                            checked={recipe.isActive}
                            disabled={togglingId === recipe.id}
                            onCheckedChange={() => toggleActive(recipe)}
                            aria-label={`${recipe.isActive ? "Deactivate" : "Activate"} ${recipe.name}`}
                          />
                          <span className="text-xs text-muted-foreground">
                            {recipe.isActive ? "Active" : "Inactive"}
                          </span>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <TablePagination pagination={recipesPagination} />
          </div>
        )}
        </CardContent>
      </Card>

    </div>
  );
}

export default function RecipesPage() {
  return (
    <Suspense fallback={<TableSkeleton columns={5} />}>
      <RecipesPageContent />
    </Suspense>
  );
}
