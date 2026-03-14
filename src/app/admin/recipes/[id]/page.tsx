"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, ChefHat, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud } from "@/lib/format";
import { computeLineCost, computeSubRecipeLineCost, formatQty } from "@/lib/recipe-cost";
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
import { SearchableSelect } from "@/components/admin/searchable-select";
import { SortableTableHead, useTableSort } from "@/components/admin/sortable-table-head";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { sortItems } from "@/lib/table-sort";

interface AllIngredient {
  id: string;
  name: string;
  baseUnit: string;
  currentPriceAP: number;
  defaultYieldPct: number;
}

interface AllRecipe {
  id: string;
  name: string;
  theoreticalCostAud: number;
}

interface EditLine {
  ingredientId: string;
  quantityEP: number;
  yieldPctOverride?: number | null;
}

interface EditSubRecipeLine {
  subRecipeId: string;
  quantity: number;
}

interface RecipeDetail {
  id: string;
  name: string;
  yieldServings: number | string;
  isActive: boolean;
  theoreticalCostAud: number;
  ingredients: Array<{
    ingredientId: string;
    quantityEP: number | string;
    yieldPctOverride: number | null;
    ingredient: {
      name: string;
      baseUnit: string;
      defaultYieldPct: number | string;
      currentPriceAP: number | string;
    };
  }>;
  subRecipes: Array<{
    subRecipeId: string;
    quantity: number | string;
    lineCostAud: number;
    subRecipe: { id: string; name: string };
  }>;
}

// rerender-memo-with-default-value: hoist non-primitive defaults
const EMPTY_INGREDIENTS: RecipeDetail["ingredients"] = [];
const EMPTY_SUB_RECIPES: RecipeDetail["subRecipes"] = [];
const EMPTY_ALL_INGREDIENTS: AllIngredient[] = [];
const EMPTY_ALL_RECIPES: AllRecipe[] = [];

type RecipeDetailSortKey = "name" | "netQty" | "grossQty" | "yield" | "cost";

export default function RecipeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const session = useSession();
  const isNew = id === "new";
  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [allIngredients, setAllIngredients] = useState<AllIngredient[]>(EMPTY_ALL_INGREDIENTS);
  const [allRecipes, setAllRecipes] = useState<AllRecipe[]>(EMPTY_ALL_RECIPES);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");

  // Edit form state
  const [editName, setEditName] = useState("");
  const [editYieldServings, setEditYieldServings] = useState(1);
  const [editLines, setEditLines] = useState<EditLine[]>([]);
  const [editSubRecipeLines, setEditSubRecipeLines] = useState<EditSubRecipeLine[]>([]);
  const [editError, setEditError] = useState("");
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const { sort, toggleSort } = useTableSort<RecipeDetailSortKey>({
    key: "name",
    direction: "asc",
  });

  // async-parallel: fetch recipe + ingredients + all recipes in one shot
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      if (isNew) {
        const [ingredientRes, recipesRes] = await Promise.all([
          fetch("/api/ingredients"),
          fetch("/api/recipes"),
        ]);
        if (ingredientRes.ok) setAllIngredients(await ingredientRes.json());
        if (recipesRes.ok) setAllRecipes(await recipesRes.json());
        setEditLines([{ ingredientId: "", quantityEP: 0 }]);
        setMode("edit");
        return;
      }
      const [recipeRes, ingredientRes, recipesRes] = await Promise.all([
        fetch(`/api/recipes/${id}`),
        fetch("/api/ingredients"),
        fetch("/api/recipes"),
      ]);
      if (recipeRes.status === 404) { setNotFound(true); return; }
      if (!recipeRes.ok) throw new Error("Failed to load");
      setRecipe(await recipeRes.json());
      if (ingredientRes.ok) setAllIngredients(await ingredientRes.json());
      if (recipesRes.ok) setAllRecipes(await recipesRes.json());
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [id, isNew]);

  useEffect(() => {
    if (session.isPending || !session.data) return;
    void fetchData();
  }, [session.isPending, session.data, fetchData]);

  function openEdit() {
    if (!recipe) return;
    setEditName(recipe.name);
    setEditYieldServings(Number(recipe.yieldServings));
    setEditLines(
      recipe.ingredients.map((ri) => ({
        ingredientId: ri.ingredientId,
        quantityEP: Number(ri.quantityEP),
        yieldPctOverride: ri.yieldPctOverride ?? null,
      }))
    );
    setEditSubRecipeLines(
      recipe.subRecipes.map((sr) => ({
        subRecipeId: sr.subRecipeId,
        quantity: Number(sr.quantity),
      }))
    );
    setEditError("");
    setMode("edit");
  }

  function updateEditLine(index: number, field: keyof EditLine, value: string | number) {
    setEditLines((current) =>
      current.map((line, i) => (i === index ? { ...line, [field]: value } : line))
    );
  }

  function updateEditSubRecipeLine(index: number, field: keyof EditSubRecipeLine, value: string | number) {
    setEditSubRecipeLines((current) =>
      current.map((line, i) => (i === index ? { ...line, [field]: value } : line))
    );
  }

  async function handleSave() {
    setSaving(true);
    setEditError("");
    const url = isNew ? "/api/recipes" : `/api/recipes/${id}`;
    const method = isNew ? "POST" : "PUT";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: editName,
        yieldServings: editYieldServings,
        ingredients: editLines
          .filter((l) => l.ingredientId)
          .map((l) => ({
            ingredientId: l.ingredientId,
            quantityEP: l.quantityEP,
            yieldPctOverride: l.yieldPctOverride || null,
          })),
        subRecipes: editSubRecipeLines
          .filter((s) => s.subRecipeId && s.quantity > 0)
          .map((s) => ({ subRecipeId: s.subRecipeId, quantity: s.quantity })),
      }),
    });

    if (res.ok) {
      if (isNew) {
        const data = await res.json() as { id: string };
        router.push(`/admin/recipes/${data.id}`);
      } else {
        await fetchData();
        setMode("view");
      }
    } else {
      const data = await res.json();
      setEditError(data.error ?? "Save failed");
    }

    setSaving(false);
  }

  async function handleDelete() {
    setDeleting(true);
    setDeleteError("");
    const res = await fetch(`/api/recipes/${id}`, { method: "DELETE" });
    if (res.status === 204) {
      router.push("/admin/recipes");
      return;
    }
    const data = await res.json() as { details?: string; error?: string };
    setDeleteError(data.details ?? data.error ?? "Delete failed");
    setDeleting(false);
  }

  async function handleToggleActive() {
    if (!recipe) return;
    setToggling(true);
    const res = await fetch(`/api/recipes/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !recipe.isActive }),
    });
    if (res.ok) {
      await fetchData();
    }
    setToggling(false);
  }

  // js-combine-iterations: ingredient rows + sub-recipe rows + batchTotal in one pass
  const { ingredientRows, subRecipeRows, batchTotal } = useMemo(() => {
    const ingredients = recipe?.ingredients ?? EMPTY_INGREDIENTS;
    const subRecipes = recipe?.subRecipes ?? EMPTY_SUB_RECIPES;
    let sum = 0;

    const ingredientRows = ingredients.map((ri) => {
      const qtyEP = Number(ri.quantityEP);
      const baseUnit = ri.ingredient.baseUnit;
      const yieldPct = ri.yieldPctOverride != null
        ? Number(ri.yieldPctOverride)
        : Number(ri.ingredient.defaultYieldPct);
      const grossQty = yieldPct > 0 ? qtyEP / (yieldPct / 100) : qtyEP;
      const cost = computeLineCost(qtyEP, yieldPct, Number(ri.ingredient.currentPriceAP));
      sum += cost;
      return { name: ri.ingredient.name, baseUnit, qtyEP, grossQty, yieldPct, cost };
    });

    const subRecipeRows = subRecipes.map((sr) => {
      sum += sr.lineCostAud;
      return { name: sr.subRecipe.name, quantity: Number(sr.quantity), cost: sr.lineCostAud };
    });

    return { ingredientRows, subRecipeRows, batchTotal: sum };
  }, [recipe]);

  const sortedIngredientRows = useMemo(
    () =>
      sortItems(ingredientRows, sort, {
        name: (row) => row.name,
        netQty: (row) => row.qtyEP,
        grossQty: (row) => row.grossQty,
        yield: (row) => row.yieldPct,
        cost: (row) => row.cost,
      }),
    [ingredientRows, sort]
  );

  const availableSubRecipes = useMemo(
    () => allRecipes.filter((candidate) => candidate.id !== id),
    [allRecipes, id]
  );

  const ingredientOptions = useMemo(
    () =>
      allIngredients.map((ingredient) => ({
        value: ingredient.id,
        label: `${ingredient.name} (${ingredient.baseUnit})`,
        searchText: `${ingredient.name} ${ingredient.baseUnit}`,
      })),
    [allIngredients]
  );

  const subRecipeOptions = useMemo(
    () =>
      availableSubRecipes.map((recipeOption) => ({
        value: recipeOption.id,
        label: recipeOption.name,
      })),
    [availableSubRecipes]
  );

  // Edit form live costs
  const editCosts = useMemo(() => {
    const lineCosts = editLines.map((line) => {
      const ing = allIngredients.find((i) => i.id === line.ingredientId);
      if (!ing) return 0;
      const yieldPct = line.yieldPctOverride
        ? Number(line.yieldPctOverride)
        : Number(ing.defaultYieldPct);
      return computeLineCost(line.quantityEP, yieldPct, Number(ing.currentPriceAP));
    });
    const subRecipeCosts = editSubRecipeLines.map((sr) => {
      const r = allRecipes.find((x) => x.id === sr.subRecipeId);
      if (!r) return 0;
      return computeSubRecipeLineCost(Number(r.theoreticalCostAud), sr.quantity);
    });
    const batchTotal = [...lineCosts, ...subRecipeCosts].reduce((s, c) => s + c, 0);
    const perServing = editYieldServings > 0 ? batchTotal / editYieldServings : 0;
    return { lineCosts, subRecipeCosts, batchTotal, perServing };
  }, [editLines, editSubRecipeLines, allIngredients, allRecipes, editYieldServings]);

  if (loading) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-5 w-32" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-4 w-48" />
        </div>
        <Skeleton className="h-64 w-full" />
        <div className="flex justify-end">
          <Skeleton className="h-28 w-72" />
        </div>
      </div>
    );
  }

  if (!isNew && (notFound || !recipe)) {
    return (
      <div className="flex flex-col gap-4">
        <button
          onClick={() => router.push("/admin/recipes")}
          className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Recipes
        </button>
        <p className="text-sm text-muted-foreground">Recipe not found.</p>
      </div>
    );
  }

  const yieldServings = isNew ? 1 : Number(recipe!.yieldServings);
  const costPerServing = yieldServings > 0 ? batchTotal / yieldServings : 0;

  return (
    <div className="flex flex-col gap-6">
      <button
        onClick={() => router.push("/admin/recipes")}
        className="flex w-fit items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Recipes
      </button>

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {isNew ? "New Recipe" : recipe!.name}
            </h1>
            {!isNew ? (
              <Badge variant={recipe!.isActive ? "default" : "outline"}>
                {recipe!.isActive ? "Active" : "Inactive"}
              </Badge>
            ) : null}
          </div>
          {!isNew ? (
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Yield:</span>{" "}
              {yieldServings} {yieldServings === 1 ? "serving" : "servings"}
              <span className="mx-2 text-border">·</span>
              <span className="font-medium text-foreground">Theoretical cost:</span>{" "}
              {formatAud(recipe!.theoreticalCostAud)} per serving
            </p>
          ) : null}
        </div>
        {!isNew && mode === "view" ? (
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleToggleActive} disabled={toggling}>
              {toggling ? <Loader2 className="size-4 animate-spin" /> : null}
              {recipe!.isActive ? "Deactivate" : "Activate"}
            </Button>
            <Button variant="outline" size="sm" onClick={openEdit}>
              <Pencil className="size-4" />
              Edit Recipe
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
                  <AlertDialogTitle>Delete &ldquo;{recipe!.name}&rdquo;?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This permanently removes the recipe. Recipes linked to POS items, with sales history, or used as sub-recipes in other recipes cannot be deleted — deactivate them instead.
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
                    Delete recipe
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        ) : null}
      </div>

      {!isNew && mode === "view" ? (
        <>
          {/* Ingredient + sub-recipe breakdown table */}
          <Card>
            <CardHeader>
              <CardTitle>Ingredient Breakdown</CardTitle>
              <CardDescription>
                Net and gross quantities with yield-adjusted cost at current AP prices. Sub-recipes expand their cost contribution automatically.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <SortableTableHead column="name" label="Item name" sort={sort} onSort={toggleSort}>
                        Item name
                      </SortableTableHead>
                      <SortableTableHead column="netQty" label="Net quantity" sort={sort} onSort={toggleSort} align="right">
                        Net quantity
                      </SortableTableHead>
                      <SortableTableHead column="grossQty" label="Gross quantity" sort={sort} onSort={toggleSort} align="right">
                        Gross quantity
                      </SortableTableHead>
                      <SortableTableHead column="yield" label="Yield %" sort={sort} onSort={toggleSort} align="right">
                        Yield %
                      </SortableTableHead>
                      <SortableTableHead column="cost" label="Cost" sort={sort} onSort={toggleSort} align="right">
                        Cost
                      </SortableTableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedIngredientRows.map((row) => (
                      <TableRow key={row.name}>
                        <TableCell className="font-medium">{row.name}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {formatQty(row.qtyEP, row.baseUnit)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {formatQty(row.grossQty, row.baseUnit)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {row.yieldPct}%
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-semibold">
                          {formatAud(row.cost)}
                        </TableCell>
                      </TableRow>
                    ))}
                    {subRecipeRows.map((row) => (
                      <TableRow key={`sr-${row.name}`}>
                        <TableCell className="font-medium">
                          {row.name}
                          <Badge variant="outline" className="ml-2 text-[0.6rem] font-normal">sub-recipe</Badge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {row.quantity} {row.quantity === 1 ? "serving" : "servings"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">—</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">—</TableCell>
                        <TableCell className="text-right tabular-nums font-semibold">
                          {formatAud(row.cost)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          {/* Cost summary */}
          <div className="flex justify-end">
            <div className="w-full max-w-xs rounded-xl border border-border/70 bg-secondary/50 px-5 py-4">
              <p className="mb-3 text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Cost Summary
              </p>
              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Yield quantity</span>
                  <span className="tabular-nums font-medium">{yieldServings}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Batch total</span>
                  <span className="tabular-nums font-medium">{formatAud(batchTotal)}</span>
                </div>
                <div className="my-1 h-px bg-border/70" />
                <div className="flex justify-between text-sm font-semibold">
                  <span>Cost per serving</span>
                  <span className="tabular-nums">{formatAud(costPerServing)}</span>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        /* Edit / create form */
        <Card>
          <CardHeader>
            <CardTitle>{isNew ? "New Recipe" : "Edit Recipe"}</CardTitle>
            <CardDescription>
              Capture the edible-portion line items that define the theoretical cost of the dish.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-6">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="edit-recipe-name">Recipe name</Label>
                  <Input
                    id="edit-recipe-name"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="e.g. Quesadilla de Pollo"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="edit-recipe-yield">Yield (servings)</Label>
                  <Input
                    id="edit-recipe-yield"
                    type="number"
                    step="0.01"
                    min={0.01}
                    value={editYieldServings}
                    onChange={(e) => setEditYieldServings(Number(e.target.value))}
                  />
                </div>
              </div>

              {/* Ingredient lines */}
              <div className="rounded-xl border border-border/70 bg-secondary/50 flex flex-col gap-4 px-4 py-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-semibold text-foreground">Ingredient lines</p>
                    <p className="text-sm leading-6 text-muted-foreground">
                      Add edible-portion quantities for each ingredient used in the recipe.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEditLines([...editLines, { ingredientId: "", quantityEP: 0 }])}
                  >
                    <Plus data-icon="inline-start" />
                    Add Line
                  </Button>
                </div>

                <div className="flex flex-col gap-3">
                  {editLines.map((line, index) => {
                    const selectedIngredient = allIngredients.find((i) => i.id === line.ingredientId);
                    const lineCost = editCosts.lineCosts[index];
                    return (
                      <div
                        key={`${line.ingredientId}-${index}`}
                        className="grid gap-3 rounded-[1.2rem] border border-border/70 bg-background/72 p-3 md:grid-cols-[minmax(0,1fr)_10rem_7rem_6rem_auto]"
                      >
                        <SearchableSelect
                          value={line.ingredientId || undefined}
                          onValueChange={(v) => updateEditLine(index, "ingredientId", v)}
                          options={ingredientOptions}
                          placeholder="Select ingredient"
                          searchPlaceholder="Type an ingredient name..."
                          emptyText="No ingredients match your search."
                          ariaLabel={`Ingredient line ${index + 1}`}
                        />

                        <div className="flex items-center gap-1.5">
                          <Input
                            type="number"
                            step="0.001"
                            min={0}
                            placeholder="Qty EP"
                            value={line.quantityEP}
                            onChange={(e) => updateEditLine(index, "quantityEP", Number(e.target.value))}
                          />
                          {selectedIngredient ? (
                            <span className="shrink-0 text-xs text-muted-foreground">
                              {selectedIngredient.baseUnit}
                            </span>
                          ) : null}
                        </div>

                        <Input
                          type="number"
                          step="1"
                          min={1}
                          max={100}
                          placeholder="Yield %"
                          value={line.yieldPctOverride ?? ""}
                          onChange={(e) =>
                            updateEditLine(
                              index,
                              "yieldPctOverride",
                              e.target.value ? Number(e.target.value) : ""
                            )
                          }
                        />

                        <span className="self-center text-right text-sm tabular-nums text-muted-foreground">
                          {lineCost > 0 ? formatAud(lineCost) : "—"}
                        </span>

                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="justify-self-end self-center"
                          onClick={() => setEditLines(editLines.filter((_, i) => i !== index))}
                          disabled={editLines.length === 1 && editSubRecipeLines.length === 0}
                          aria-label={`Remove ingredient line ${index + 1}`}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Sub-recipe lines */}
              <div className="rounded-xl border border-border/70 bg-secondary/50 flex flex-col gap-4 px-4 py-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-semibold text-foreground">Sub-recipe lines</p>
                    <p className="text-sm leading-6 text-muted-foreground">
                      Reference other recipes as components. Enter how many servings of the sub-recipe this recipe uses per batch.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setEditSubRecipeLines([...editSubRecipeLines, { subRecipeId: "", quantity: 1 }])}
                  >
                    <Plus data-icon="inline-start" />
                    Add Sub-recipe
                  </Button>
                </div>

                {editSubRecipeLines.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No sub-recipes added yet.</p>
                ) : (
                  <div className="flex flex-col gap-3">
                    {editSubRecipeLines.map((srLine, index) => {
                      const srCost = editCosts.subRecipeCosts[index];
                      return (
                        <div
                          key={`sr-${srLine.subRecipeId}-${index}`}
                          className="grid gap-3 rounded-[1.2rem] border border-border/70 bg-background/72 p-3 md:grid-cols-[minmax(0,1fr)_10rem_6rem_auto]"
                        >
                          <SearchableSelect
                            value={srLine.subRecipeId || undefined}
                            onValueChange={(v) => updateEditSubRecipeLine(index, "subRecipeId", v)}
                            options={subRecipeOptions}
                            placeholder="Select sub-recipe"
                            searchPlaceholder="Type a sub-recipe name..."
                            emptyText="No sub-recipes match your search."
                            ariaLabel={`Sub-recipe line ${index + 1}`}
                          />

                          <div className="flex items-center gap-1.5">
                            <Input
                              type="number"
                              step="0.01"
                              min={0.01}
                              placeholder="Servings"
                              value={srLine.quantity}
                              onChange={(e) => updateEditSubRecipeLine(index, "quantity", Number(e.target.value))}
                            />
                            <span className="shrink-0 text-xs text-muted-foreground">srv</span>
                          </div>

                          <span className="self-center text-right text-sm tabular-nums text-muted-foreground">
                            {srCost > 0 ? formatAud(srCost) : "—"}
                          </span>

                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="justify-self-end self-center"
                            onClick={() => setEditSubRecipeLines(editSubRecipeLines.filter((_, i) => i !== index))}
                            aria-label={`Remove sub-recipe line ${index + 1}`}
                          >
                            <Trash2 />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Live cost summary */}
              {editCosts.batchTotal > 0 && (
                <div className="flex items-center justify-end gap-6 border-t border-border/70 pt-3 text-sm">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-muted-foreground">Batch cost</span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {formatAud(editCosts.batchTotal)}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-muted-foreground">Per serving</span>
                    <span className="font-semibold tabular-nums text-foreground">
                      {formatAud(editCosts.perServing)}
                    </span>
                  </div>
                </div>
              )}

              {editError ? (
                <Alert variant="destructive">
                  <ChefHat className="h-4 w-4" />
                  <AlertTitle>Recipe could not be saved</AlertTitle>
                  <AlertDescription>{editError}</AlertDescription>
                </Alert>
              ) : null}

              <Alert>
                <ChefHat className="h-4 w-4" />
                <AlertTitle>Recipe costing note</AlertTitle>
                <AlertDescription>
                  Theoretical cost is recalculated from current ingredient prices every time this recipe is saved. Sub-recipe costs update automatically when the sub-recipe changes.
                </AlertDescription>
              </Alert>

              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className="flex-1"
                  onClick={() => {
                    if (isNew) { router.push("/admin/recipes"); }
                    else { setMode("view"); setEditError(""); }
                  }}
                >
                  Cancel
                </Button>
                <Button className="flex-1" onClick={handleSave} disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 data-icon="inline-start" className="animate-spin" />
                      {isNew ? "Creating Recipe" : "Saving Recipe"}
                    </>
                  ) : (
                    isNew ? "Create Recipe" : "Save Recipe Changes"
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
