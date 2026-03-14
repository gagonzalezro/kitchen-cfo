"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud } from "@/lib/format";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Empty, EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia, EmptyContent } from "@/components/ui/empty";
import { TableSkeleton } from "@/components/admin/table-skeleton";
import { TableToolbar } from "@/components/admin/table-toolbar";
import { MetricCard } from "@/components/admin/metric-card";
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
import { FlaskConical } from "lucide-react";
import { sortItems } from "@/lib/table-sort";

interface Ingredient {
  id: string;
  name: string;
  baseUnit: string;
  defaultYieldPct: number;
  currentPriceAP: number;
  isActive: boolean;
}

type StatusFilter = "all" | "active" | "inactive";
type IngredientSortKey =
  | "name"
  | "baseUnit"
  | "yield"
  | "price"
  | "status";

export default function IngredientsPage() {
  const session = useSession();
  const router = useRouter();
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const { sort, toggleSort } = useTableSort<IngredientSortKey>({
    key: "name",
    direction: "asc",
  });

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

  const filteredIngredients = useMemo(() => {
    let result = ingredients;
    if (filter === "active") {
      result = result.filter((i) => i.isActive);
    } else if (filter === "inactive") {
      result = result.filter((i) => !i.isActive);
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter((i) => i.name.toLowerCase().includes(q) || i.baseUnit.toLowerCase().includes(q));
    }
    return result;
  }, [ingredients, filter, search]);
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

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex max-w-2xl flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Ingredients</h1>
            <p className="text-sm text-muted-foreground">Keep the raw cost model clean. Units, yields and active purchase prices feed every downstream recipe, purchase normalization and report.</p>
          </div>
          <div className="shrink-0 pt-1">
            <Button onClick={() => router.push("/admin/ingredients/new")}>
              <Plus data-icon="inline-start" />
              Add Ingredient
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard label="Catalogue Size" value={ingredients.length} description="tracked ingredients" />
          <MetricCard label="Active Coverage" value={`${activePct}%`} description={`${activeCount} marked live`} />
          <MetricCard label="Average Yield" value={`${avgYield.toFixed(0)}%`} description="default edible yield" />
          <MetricCard label="Average AP Cost" value={formatAud(avgPrice)} description="current purchase price" />
        </div>
      </div>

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
            filters={
              <div className="flex items-center gap-1">
                {(["all", "active", "inactive"] as const).map((value) => (
                  <Button
                    key={value}
                    variant={filter === value ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => {
                      setFilter(value);
                      ingredientsPagination.resetPage();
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
          <div className="py-8 text-center text-sm text-muted-foreground">
            No ingredients match your filter.
          </div>
        ) : (
          <div className="rounded-md border">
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
                    role="link"
                    onClick={() => router.push(`/admin/ingredients/${ingredient.id}`)}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(`/admin/ingredients/${ingredient.id}`); } }}
                  >
                    <TableCell className="font-medium text-foreground">{ingredient.name}</TableCell>
                    <TableCell className="text-muted-foreground">{ingredient.baseUnit}</TableCell>
                    <TableCell className="tabular-nums">{ingredient.defaultYieldPct}%</TableCell>
                    <TableCell className="tabular-nums">{formatAud(Number(ingredient.currentPriceAP))}</TableCell>
                    <TableCell className="py-1">
                      <Badge variant={ingredient.isActive ? "default" : "outline"}>
                        {ingredient.isActive ? "Active" : "Inactive"}
                      </Badge>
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
