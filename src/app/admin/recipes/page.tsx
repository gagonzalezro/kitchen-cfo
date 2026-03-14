"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChefHat, Plus } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud } from "@/lib/format";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia, EmptyContent } from "@/components/ui/empty";
import { TableSkeleton } from "@/components/admin/table-skeleton";
import { MetricCard } from "@/components/admin/metric-card";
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
import { sortItems } from "@/lib/table-sort";

interface Recipe {
  id: string;
  name: string;
  yieldServings: number;
  isActive: boolean;
  theoreticalCostAud: number;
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
}

type StatusFilter = "all" | "active" | "inactive";
type RecipeSortKey =
  | "name"
  | "servings"
  | "cost"
  | "ingredients"
  | "status";

export default function RecipesPage() {
  const session = useSession();
  const router = useRouter();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const { sort, toggleSort } = useTableSort<RecipeSortKey>({
    key: "name",
    direction: "asc",
  });

  async function load() {
    setLoading(true);
    const res = await fetch("/api/recipes");
    if (res.ok) {
      setRecipes(await res.json());
    }
    setLoading(false);
  }

  useEffect(() => {
    if (!session.isPending && session.data) {
      void load();
    }
  }, [session.isPending, session.data]);

  const filteredRecipes = useMemo(() => {
    let result = recipes;
    if (filter === "active") {
      result = result.filter((recipe) => recipe.isActive);
    } else if (filter === "inactive") {
      result = result.filter((recipe) => !recipe.isActive);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter((recipe) => recipe.name.toLowerCase().includes(q));
    }
    return result;
  }, [recipes, filter, search]);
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

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Recipes</h1>
            <p className="text-sm text-muted-foreground">Build the theoretical model dish by dish. Ingredient composition, yields and current costs combine here into the benchmark your weekly reports compare against.</p>
          </div>
          <div className="shrink-0 pt-1">
            <Button onClick={() => router.push("/admin/recipes/new")}>
              <Plus data-icon="inline-start" />
              Add Recipe
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Recipe Count" value={recipes.length} description="tracked menu builds" />
          <MetricCard label="Active Recipes" value={activeRecipes} description="currently live" />
          <MetricCard label="Avg Lines" value={avgLines.toFixed(1)} description="ingredients + sub-recipes" />
          <MetricCard label="Avg Theoretical Cost" value={formatAud(avgCost)} description="per recipe build" />
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recipe Matrix</CardTitle>
          <CardDescription>Use this table as the clean reference point for kitchen production, POS mapping and theoretical cost integrity.</CardDescription>
        </CardHeader>
        <CardContent>
        {!loading && recipes.length > 0 && (
          <TableToolbar
            searchPlaceholder="Filter recipes by name..."
            searchValue={search}
            onSearch={(term) => {
              setSearch(term);
              recipesPagination.resetPage();
            }}
            count={filteredRecipes.length}
            filters={
              <div className="flex items-center gap-1">
                {(["all", "active", "inactive"] as const).map((value) => (
                  <Button
                    key={value}
                    variant={filter === value ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => {
                      setFilter(value);
                      recipesPagination.resetPage();
                    }}
                  >
                    {value === "all" ? "All" : value === "active" ? "Active" : "Inactive"}
                  </Button>
                ))}
              </div>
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
          <div className="py-8 text-center text-sm text-muted-foreground">
            No recipes match your filter.
          </div>
        ) : (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <SortableTableHead column="name" label="Recipe" sort={sort} onSort={toggleSort}>
                    Recipe
                  </SortableTableHead>
                  <SortableTableHead column="servings" label="Servings" sort={sort} onSort={toggleSort}>
                    Servings
                  </SortableTableHead>
                  <SortableTableHead column="cost" label="Theoretical Cost" sort={sort} onSort={toggleSort}>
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
                  return (
                    <TableRow
                      key={recipe.id}
                      className="cursor-pointer"
                      tabIndex={0}
                      role="link"
                      onClick={() => router.push(`/admin/recipes/${recipe.id}`)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(`/admin/recipes/${recipe.id}`); } }}
                    >
                      <TableCell className="font-medium text-foreground">{recipe.name}</TableCell>
                      <TableCell className="tabular-nums text-muted-foreground">{Number(recipe.yieldServings)}</TableCell>
                      <TableCell className="tabular-nums">{formatAud(Number(recipe.theoreticalCostAud))}</TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-0.5">
                          <Badge variant="outline" className="w-fit">{totalLines} {totalLines === 1 ? "line" : "lines"}</Badge>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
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
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={recipe.isActive ? "default" : "outline"}>
                          {recipe.isActive ? "Active" : "Inactive"}
                        </Badge>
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
