"use client";

import { useEffect, useMemo, useState } from "react";
import { ChefHat, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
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
  currentPriceAP: number;
  defaultYieldPct: number;
}

interface RecipeIngredient {
  ingredientId: string;
  quantityEP: number;
  yieldPctOverride?: number | null;
}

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
    ingredient: { name: string; currentPriceAP: number | string };
  }>;
}

export default function RecipesPage() {
  const session = useSession();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [allIngredients, setAllIngredients] = useState<Ingredient[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Recipe | null>(null);
  const [name, setName] = useState("");
  const [yieldServings, setYieldServings] = useState(1);
  const [lines, setLines] = useState<RecipeIngredient[]>([{ ingredientId: "", quantityEP: 0 }]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    const [recipeRes, ingredientRes] = await Promise.all([
      fetch("/api/recipes"),
      fetch("/api/ingredients"),
    ]);

    if (recipeRes.ok) {
      setRecipes(await recipeRes.json());
    }

    if (ingredientRes.ok) {
      setAllIngredients(await ingredientRes.json());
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
    setName("");
    setYieldServings(1);
    setLines([{ ingredientId: "", quantityEP: 0 }]);
    setError("");
    setOpen(true);
  }

  function openEdit(recipe: Recipe) {
    setEditing(recipe);
    setName(recipe.name);
    setYieldServings(recipe.yieldServings);
    setLines(
      recipe.ingredients.map((line) => ({
        ingredientId: line.ingredientId,
        quantityEP: Number(line.quantityEP),
        yieldPctOverride: line.yieldPctOverride ?? null,
      }))
    );
    setError("");
    setOpen(true);
  }

  async function handleSave() {
    setSaving(true);
    setError("");
    const url = editing ? `/api/recipes/${editing.id}` : "/api/recipes";
    const method = editing ? "PUT" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, yieldServings, ingredients: lines }),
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

  function updateLine(index: number, field: keyof RecipeIngredient, value: string | number) {
    setLines((current) => current.map((line, itemIndex) => (
      itemIndex === index ? { ...line, [field]: value } : line
    )));
  }

  const filteredRecipes = useMemo(() => {
    if (!search.trim()) return recipes;
    const q = search.toLowerCase();
    return recipes.filter((r) => r.name.toLowerCase().includes(q));
  }, [recipes, search]);
  const recipesPagination = useTablePagination(filteredRecipes);

  const { activeRecipes, avgIngredients, avgCost } = useMemo(() => {
    if (!recipes.length) return { activeRecipes: 0, avgIngredients: 0, avgCost: 0 };
    let active = 0;
    let ingredientSum = 0;
    let costSum = 0;
    for (const recipe of recipes) {
      if (recipe.isActive) active++;
      ingredientSum += recipe.ingredients.length;
      costSum += Number(recipe.theoreticalCostAud);
    }
    return {
      activeRecipes: active,
      avgIngredients: ingredientSum / recipes.length,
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
            <Button onClick={openCreate}>
              <Plus data-icon="inline-start" />
              Add Recipe
            </Button>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Recipe Count</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{recipes.length}</div>
              <p className="text-xs text-muted-foreground">tracked menu builds</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Active Recipes</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{activeRecipes}</div>
              <p className="text-xs text-muted-foreground">currently live</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Avg Ingredients</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{avgIngredients.toFixed(1)}</div>
              <p className="text-xs text-muted-foreground">lines per recipe</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Avg Theoretical Cost</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatAud(avgCost)}</div>
              <p className="text-xs text-muted-foreground">per recipe build</p>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Inline create / edit form */}
      {open ? (
        <Card>
          <CardHeader>
            <CardTitle>{editing ? "Edit Recipe" : "Create Recipe"}</CardTitle>
            <CardDescription>
              Capture the edible-portion line items that define the theoretical cost of the dish.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col gap-6">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <Label htmlFor="recipe-name">Recipe name</Label>
                  <Input
                    id="recipe-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="e.g. Quesadilla de Pollo"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="recipe-yield">Yield (servings)</Label>
                  <Input
                    id="recipe-yield"
                    type="number"
                    min={1}
                    value={yieldServings}
                    onChange={(event) => setYieldServings(Number(event.target.value))}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-secondary/50 flex flex-col gap-4 px-4 py-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-col gap-1">
                    <p className="text-sm font-semibold text-foreground">Ingredient build</p>
                    <p className="text-sm leading-6 text-muted-foreground">
                      Add edible-portion quantities for each ingredient used in the recipe.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setLines([...lines, { ingredientId: "", quantityEP: 0 }])}
                  >
                    <Plus data-icon="inline-start" />
                    Add Line
                  </Button>
                </div>

                <div className="flex flex-col gap-3">
                  {lines.map((line, index) => (
                    <div
                      key={`${line.ingredientId}-${index}`}
                      className="grid gap-3 rounded-[1.2rem] border border-border/70 bg-background/72 p-3 md:grid-cols-[minmax(0,1fr)_8rem_auto]"
                    >
                      <Select
                        value={line.ingredientId || undefined}
                        onValueChange={(value) => updateLine(index, "ingredientId", value)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select ingredient" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {allIngredients.map((ingredient) => (
                              <SelectItem key={ingredient.id} value={ingredient.id}>
                                {ingredient.name} ({ingredient.baseUnit})
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>

                      <Input
                        type="number"
                        step="0.001"
                        min={0}
                        placeholder="Qty EP"
                        value={line.quantityEP}
                        onChange={(event) =>
                          updateLine(index, "quantityEP", Number(event.target.value))
                        }
                      />

                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="justify-self-end self-center"
                        onClick={() => setLines(lines.filter((_, itemIndex) => itemIndex !== index))}
                        disabled={lines.length === 1}
                        aria-label={`Remove recipe line ${index + 1}`}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

              {error ? (
                <Alert variant="destructive">
                  <ChefHat className="h-4 w-4" />
                  <AlertTitle>Recipe could not be saved</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}

              <Alert>
                <ChefHat className="h-4 w-4" />
                <AlertTitle>Recipe costing note</AlertTitle>
                <AlertDescription>Theoretical cost is recalculated from current ingredient prices every time this recipe is saved, so treat this as the clean production blueprint.</AlertDescription>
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
                      Saving Recipe
                    </>
                  ) : editing ? (
                    "Save Recipe Changes"
                  ) : (
                    "Create Recipe"
                  )}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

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
        ) : recipes.length === 0 ? (
          <div className="py-8">
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><ChefHat /></EmptyMedia>
                <EmptyTitle>No recipes configured yet</EmptyTitle>
                <EmptyDescription>Create the menu items you want the engine to measure so sales and purchases can roll up into a meaningful weekly benchmark.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={openCreate}>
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
                  <TableHead>Recipe</TableHead>
                  <TableHead>Servings</TableHead>
                  <TableHead>Theoretical Cost</TableHead>
                  <TableHead>Ingredients</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-16 text-right">Edit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {recipesPagination.pageItems.map((recipe) => (
                  <TableRow key={recipe.id}>
                    <TableCell className="font-medium text-foreground">{recipe.name}</TableCell>
                    <TableCell className="tabular-nums text-muted-foreground">{recipe.yieldServings}</TableCell>
                    <TableCell className="tabular-nums">{formatAud(Number(recipe.theoreticalCostAud))}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{recipe.ingredients.length} {recipe.ingredients.length === 1 ? "line" : "lines"}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={recipe.isActive ? "default" : "outline"}>
                        {recipe.isActive ? "Active" : "Inactive"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => openEdit(recipe)}
                        aria-label={`Edit ${recipe.name}`}
                      >
                        <Pencil />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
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
