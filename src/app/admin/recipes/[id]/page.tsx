"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ChefHat, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useSession } from "@/lib/auth-client";
import { formatAud } from "@/lib/format";
import {
  computeLineCost,
  computeSubRecipeLineCost,
  formatQty,
} from "@/lib/recipe-cost";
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
import { AdminStickyActionBar } from "@/components/admin/sticky-action-bar";
import { AdminUnsavedChangesDialog } from "@/components/admin/unsaved-changes-dialog";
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
import {
  SearchableSelect,
  type SearchableSelectOption,
} from "@/components/admin/searchable-select";
import {
  SortableTableHead,
  useTableSort,
} from "@/components/admin/sortable-table-head";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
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
import { useUnsavedChangesGuard } from "@/lib/use-unsaved-changes-guard";

interface AllIngredient {
  id: string;
  name: string;
  baseUnit: string;
  currentPriceAP: number;
  defaultYieldPct: number;
  isActive: boolean;
}

interface AllRecipe {
  id: string;
  name: string;
  theoreticalCostAud: number;
  isActive: boolean;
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
      isActive: boolean;
    };
  }>;
  subRecipes: Array<{
    subRecipeId: string;
    quantity: number | string;
    lineCostAud: number;
    subRecipe: {
      id: string;
      name: string;
      yieldServings: number | string;
      isActive: boolean;
    };
  }>;
}

// rerender-memo-with-default-value: hoist non-primitive defaults
const EMPTY_INGREDIENTS: RecipeDetail["ingredients"] = [];
const EMPTY_SUB_RECIPES: RecipeDetail["subRecipes"] = [];
const EMPTY_ALL_INGREDIENTS: AllIngredient[] = [];
const EMPTY_ALL_RECIPES: AllRecipe[] = [];
const INITIAL_EDIT_LINES: EditLine[] = [{ ingredientId: "", quantityEP: 0 }];
const INITIAL_SUB_RECIPE_LINES: EditSubRecipeLine[] = [];

type RecipeDetailSortKey = "name" | "netQty" | "grossQty" | "yield" | "cost";

function formatIssueList(issues: string[]) {
  if (issues.length <= 1) return issues[0] ?? "";
  if (issues.length === 2) return `${issues[0]} and ${issues[1]}`;
  return `${issues.slice(0, -1).join(", ")}, and ${issues.at(-1)}`;
}

function mergeSelectedOptions<T extends { id: string }>(
  activeOptions: SearchableSelectOption[],
  selectedIds: string[],
  itemsById: Map<string, T>,
  toOption: (item: T) => SearchableSelectOption,
) {
  if (selectedIds.length === 0) return activeOptions;

  const seen = new Set(activeOptions.map((option) => option.value));
  const mergedOptions = [...activeOptions];

  for (const selectedId of selectedIds) {
    if (!selectedId || seen.has(selectedId)) continue;
    const selectedItem = itemsById.get(selectedId);
    if (!selectedItem) continue;
    mergedOptions.push(toOption(selectedItem));
    seen.add(selectedId);
  }

  return mergedOptions;
}

function toIngredientOption(ingredient: AllIngredient): SearchableSelectOption {
  return {
    value: ingredient.id,
    label: `${ingredient.name} (${ingredient.baseUnit})`,
    searchText: `${ingredient.name} ${ingredient.baseUnit}`,
  };
}

function toSubRecipeOption(recipeOption: AllRecipe): SearchableSelectOption {
  return {
    value: recipeOption.id,
    label: recipeOption.name,
  };
}

function createRecipeSnapshot(
  editName: string,
  editYieldServings: number,
  editLines: EditLine[],
  editSubRecipeLines: EditSubRecipeLine[],
) {
  return JSON.stringify({
    name: editName,
    yieldServings: Number(editYieldServings),
    editLines: editLines.map((line) => ({
      ingredientId: line.ingredientId,
      quantityEP: Number(line.quantityEP),
      yieldPctOverride:
        line.yieldPctOverride != null ? Number(line.yieldPctOverride) : null,
    })),
    editSubRecipeLines: editSubRecipeLines.map((line) => ({
      subRecipeId: line.subRecipeId,
      quantity: Number(line.quantity),
    })),
  });
}

export default function RecipeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const session = useSession();
  const isNew = id === "new";
  const [recipe, setRecipe] = useState<RecipeDetail | null>(null);
  const [allIngredients, setAllIngredients] = useState<AllIngredient[]>(
    EMPTY_ALL_INGREDIENTS,
  );
  const [allRecipes, setAllRecipes] = useState<AllRecipe[]>(EMPTY_ALL_RECIPES);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");

  // Edit form state
  const [editName, setEditName] = useState("");
  const [editYieldServings, setEditYieldServings] = useState(1);
  const [editLines, setEditLines] = useState<EditLine[]>(INITIAL_EDIT_LINES);
  const [editSubRecipeLines, setEditSubRecipeLines] = useState<
    EditSubRecipeLine[]
  >(INITIAL_SUB_RECIPE_LINES);
  const [initialSnapshot, setInitialSnapshot] = useState(() =>
    createRecipeSnapshot("", 1, INITIAL_EDIT_LINES, INITIAL_SUB_RECIPE_LINES),
  );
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
        setEditName("");
        setEditYieldServings(1);
        setEditLines(INITIAL_EDIT_LINES);
        setEditSubRecipeLines(INITIAL_SUB_RECIPE_LINES);
        setInitialSnapshot(
          createRecipeSnapshot(
            "",
            1,
            INITIAL_EDIT_LINES,
            INITIAL_SUB_RECIPE_LINES,
          ),
        );
        setEditError("");
        setMode("edit");
        return;
      }
      const [recipeRes, ingredientRes, recipesRes] = await Promise.all([
        fetch(`/api/recipes/${id}`),
        fetch("/api/ingredients"),
        fetch("/api/recipes"),
      ]);
      if (recipeRes.status === 404) {
        setNotFound(true);
        return;
      }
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
    const nextEditName = recipe.name;
    const nextYieldServings = Number(recipe.yieldServings);
    const nextEditLines = recipe.ingredients.map((ri) => ({
      ingredientId: ri.ingredientId,
      quantityEP: Number(ri.quantityEP),
      yieldPctOverride: ri.yieldPctOverride ?? null,
    }));
    const nextSubRecipeLines = recipe.subRecipes.map((sr) => ({
      subRecipeId: sr.subRecipeId,
      quantity: Number(sr.quantity),
    }));
    setEditName(nextEditName);
    setEditYieldServings(nextYieldServings);
    setEditLines(nextEditLines);
    setEditSubRecipeLines(nextSubRecipeLines);
    setInitialSnapshot(
      createRecipeSnapshot(
        nextEditName,
        nextYieldServings,
        nextEditLines,
        nextSubRecipeLines,
      ),
    );
    setEditError("");
    setMode("edit");
  }

  function updateEditLine(
    index: number,
    field: keyof EditLine,
    value: string | number,
  ) {
    setEditLines((current) =>
      current.map((line, i) =>
        i === index ? { ...line, [field]: value } : line,
      ),
    );
  }

  function updateEditSubRecipeLine(
    index: number,
    field: keyof EditSubRecipeLine,
    value: string | number,
  ) {
    setEditSubRecipeLines((current) =>
      current.map((line, i) =>
        i === index ? { ...line, [field]: value } : line,
      ),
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
        const data = (await res.json()) as { id: string };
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
    const data = (await res.json()) as { details?: string; error?: string };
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
      const currentPriceAP = Number(ri.ingredient.currentPriceAP);
      const defaultYieldPct = Number(ri.ingredient.defaultYieldPct);
      const yieldPct =
        ri.yieldPctOverride != null
          ? Number(ri.yieldPctOverride)
          : defaultYieldPct;
      const grossQty = yieldPct > 0 ? qtyEP / (yieldPct / 100) : qtyEP;
      const cost = computeLineCost(qtyEP, yieldPct, currentPriceAP);
      sum += cost;
      return {
        name: ri.ingredient.name,
        baseUnit,
        qtyEP,
        grossQty,
        yieldPct,
        yieldSource: ri.yieldPctOverride != null ? "override" : "default",
        currentPriceAP,
        defaultYieldPct,
        isActive: ri.ingredient.isActive,
        cost,
      };
    });

    const subRecipeRows = subRecipes.map((sr) => {
      sum += sr.lineCostAud;
      const yieldServings = Number(sr.subRecipe.yieldServings);
      return {
        name: sr.subRecipe.name,
        quantity: Number(sr.quantity),
        yieldServings,
        costPerServing: yieldServings > 0 ? sr.lineCostAud / yieldServings : 0,
        isActive: sr.subRecipe.isActive,
        cost: sr.lineCostAud,
      };
    });

    return {
      ingredientRows: ingredientRows.map((row) => ({
        ...row,
        sharePct: sum > 0 ? (row.cost / sum) * 100 : 0,
      })),
      subRecipeRows: subRecipeRows.map((row) => ({
        ...row,
        sharePct: sum > 0 ? (row.cost / sum) * 100 : 0,
      })),
      batchTotal: sum,
    };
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
    [ingredientRows, sort],
  );

  const ingredientById = useMemo(
    () =>
      new Map(allIngredients.map((ingredient) => [ingredient.id, ingredient])),
    [allIngredients],
  );

  const recipeById = useMemo(
    () =>
      new Map(
        allRecipes.map((recipeOption) => [recipeOption.id, recipeOption]),
      ),
    [allRecipes],
  );
  const ingredientSelectionCounts = useMemo(() => {
    const counts = new Map<string, number>();

    for (const line of editLines) {
      if (!line.ingredientId) continue;
      counts.set(line.ingredientId, (counts.get(line.ingredientId) ?? 0) + 1);
    }

    return counts;
  }, [editLines]);
  const subRecipeSelectionCounts = useMemo(() => {
    const counts = new Map<string, number>();

    for (const line of editSubRecipeLines) {
      if (!line.subRecipeId) continue;
      counts.set(line.subRecipeId, (counts.get(line.subRecipeId) ?? 0) + 1);
    }

    return counts;
  }, [editSubRecipeLines]);

  const selectedIngredientIds = useMemo(
    () => editLines.map((line) => line.ingredientId).filter(Boolean),
    [editLines],
  );

  const selectedSubRecipeIds = useMemo(
    () => editSubRecipeLines.map((line) => line.subRecipeId).filter(Boolean),
    [editSubRecipeLines],
  );

  const availableSubRecipes = useMemo(
    () =>
      allRecipes.filter(
        (candidate) => candidate.id !== id && candidate.isActive,
      ),
    [allRecipes, id],
  );

  const ingredientOptions = useMemo(
    () =>
      mergeSelectedOptions(
        allIngredients
          .filter((ingredient) => ingredient.isActive)
          .map(toIngredientOption),
        selectedIngredientIds,
        ingredientById,
        toIngredientOption,
      ),
    [allIngredients, selectedIngredientIds, ingredientById],
  );

  const subRecipeOptions = useMemo(
    () =>
      mergeSelectedOptions(
        availableSubRecipes.map(toSubRecipeOption),
        selectedSubRecipeIds,
        recipeById,
        toSubRecipeOption,
      ),
    [availableSubRecipes, selectedSubRecipeIds, recipeById],
  );

  // Edit form live costs
  const editCosts = useMemo(() => {
    const lineCosts = editLines.map((line) => {
      const ing = ingredientById.get(line.ingredientId);
      if (!ing) return 0;
      const yieldPct = line.yieldPctOverride
        ? Number(line.yieldPctOverride)
        : Number(ing.defaultYieldPct);
      return computeLineCost(
        line.quantityEP,
        yieldPct,
        Number(ing.currentPriceAP),
      );
    });
    const subRecipeCosts = editSubRecipeLines.map((sr) => {
      const r = recipeById.get(sr.subRecipeId);
      if (!r) return 0;
      return computeSubRecipeLineCost(
        Number(r.theoreticalCostAud),
        sr.quantity,
      );
    });
    const batchTotal = [...lineCosts, ...subRecipeCosts].reduce(
      (s, c) => s + c,
      0,
    );
    const perServing =
      editYieldServings > 0 ? batchTotal / editYieldServings : 0;
    return { lineCosts, subRecipeCosts, batchTotal, perServing };
  }, [
    editLines,
    editSubRecipeLines,
    ingredientById,
    recipeById,
    editYieldServings,
  ]);
  const ingredientDriverTotal = useMemo(
    () => editCosts.lineCosts.reduce((sum, cost) => sum + cost, 0),
    [editCosts.lineCosts],
  );
  const subRecipeDriverTotal = useMemo(
    () => editCosts.subRecipeCosts.reduce((sum, cost) => sum + cost, 0),
    [editCosts.subRecipeCosts],
  );
  const ingredientLineDiagnostics = useMemo(
    () =>
      editLines.map((line, index) => {
        const issues: string[] = [];
        const selectedIngredient = ingredientById.get(line.ingredientId);

        if (!line.ingredientId) {
          issues.push("Select ingredient");
        }

        if (!(Number(line.quantityEP) > 0)) {
          issues.push("Enter EP quantity");
        }

        if (
          line.yieldPctOverride != null &&
          (Number(line.yieldPctOverride) <= 0 ||
            Number(line.yieldPctOverride) > 100)
        ) {
          issues.push("Yield must be between 1 and 100");
        }

        if (
          line.ingredientId &&
          (ingredientSelectionCounts.get(line.ingredientId) ?? 0) > 1
        ) {
          issues.push("Duplicate ingredient");
        }

        return {
          index,
          isComplete: issues.length === 0,
          issues,
          selectedIngredient,
        };
      }),
    [editLines, ingredientById, ingredientSelectionCounts],
  );
  const subRecipeLineDiagnostics = useMemo(
    () =>
      editSubRecipeLines.map((line, index) => {
        const issues: string[] = [];
        const selectedSubRecipe = recipeById.get(line.subRecipeId);

        if (!line.subRecipeId) {
          issues.push("Select sub-recipe");
        }

        if (!(Number(line.quantity) > 0)) {
          issues.push("Enter servings");
        }

        if (
          line.subRecipeId &&
          (subRecipeSelectionCounts.get(line.subRecipeId) ?? 0) > 1
        ) {
          issues.push("Duplicate sub-recipe");
        }

        return {
          index,
          isComplete: issues.length === 0,
          issues,
          selectedSubRecipe,
        };
      }),
    [editSubRecipeLines, recipeById, subRecipeSelectionCounts],
  );
  const completeIngredientLines = ingredientLineDiagnostics.filter(
    (line) => line.isComplete,
  ).length;
  const completeSubRecipeLines = subRecipeLineDiagnostics.filter(
    (line) => line.isComplete,
  ).length;
  const invalidIngredientLines =
    ingredientLineDiagnostics.length - completeIngredientLines;
  const invalidSubRecipeLines =
    subRecipeLineDiagnostics.length - completeSubRecipeLines;
  const totalReadyCostDrivers =
    completeIngredientLines + completeSubRecipeLines;
  const recipeChecks = useMemo<ReadinessCheck[]>(
    () => [
      {
        label: "Recipe identity",
        detail: editName.trim()
          ? "Recipe name is captured."
          : "Add the recipe name before saving.",
        status: editName.trim() ? "complete" : "attention",
      },
      {
        label: "Batch yield",
        detail:
          editYieldServings > 0
            ? `${editYieldServings} serving${editYieldServings === 1 ? "" : "s"} captured as the base batch output.`
            : "Yield must be greater than zero.",
        status: editYieldServings > 0 ? "complete" : "attention",
      },
      {
        label: "Ingredient lines",
        detail:
          invalidIngredientLines === 0
            ? `${completeIngredientLines} ingredient line${completeIngredientLines === 1 ? "" : "s"} ready.`
            : `${invalidIngredientLines} ingredient row${invalidIngredientLines === 1 ? "" : "s"} still need attention.`,
        status:
          invalidIngredientLines === 0
            ? completeIngredientLines > 0
              ? "complete"
              : "pending"
            : "attention",
      },
      {
        label: "Sub-recipes",
        detail:
          invalidSubRecipeLines === 0
            ? editSubRecipeLines.length > 0
              ? `${completeSubRecipeLines} sub-recipe line${completeSubRecipeLines === 1 ? "" : "s"} ready.`
              : "No sub-recipes referenced in this batch."
            : `${invalidSubRecipeLines} sub-recipe row${invalidSubRecipeLines === 1 ? "" : "s"} still need attention.`,
        status:
          invalidSubRecipeLines === 0
            ? editSubRecipeLines.length > 0
              ? "complete"
              : "pending"
            : "attention",
      },
      {
        label: "Cost driver coverage",
        detail:
          totalReadyCostDrivers > 0
            ? `${totalReadyCostDrivers} cost driver${totalReadyCostDrivers === 1 ? "" : "s"} will feed the batch cost.`
            : "Add at least one complete ingredient or sub-recipe line.",
        status: totalReadyCostDrivers > 0 ? "complete" : "attention",
      },
    ],
    [
      editName,
      editYieldServings,
      invalidIngredientLines,
      completeIngredientLines,
      invalidSubRecipeLines,
      editSubRecipeLines.length,
      completeSubRecipeLines,
      totalReadyCostDrivers,
    ],
  );
  const currentSnapshot = useMemo(
    () =>
      createRecipeSnapshot(
        editName,
        editYieldServings,
        editLines,
        editSubRecipeLines,
      ),
    [editName, editYieldServings, editLines, editSubRecipeLines],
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
      setEditError("");
      if (isNew) {
        router.push("/admin/recipes");
      } else {
        setMode("view");
      }
    });
  }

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
        <BackLink href="/admin/recipes" label="Recipes" />
        <AdminEmptyState
          icon={<ChefHat />}
          title="Recipe not found"
          description="This recipe no longer exists or is not available for the current restaurant."
          className="py-10"
        />
      </div>
    );
  }

  const yieldServings = isNew ? 1 : Number(recipe!.yieldServings);
  const costPerServing = yieldServings > 0 ? batchTotal / yieldServings : 0;

  return (
    <div className="flex flex-col gap-6">
      <AdminDetailHeader
        backHref="/admin/recipes"
        backLabel="Recipes"
        backOnClick={
          mode === "edit"
            ? () =>
                unsavedChanges.requestDiscard(() =>
                  router.push("/admin/recipes"),
                )
            : undefined
        }
        title={isNew ? "New Recipe" : recipe!.name}
        badge={
          !isNew ? (
            <Badge variant={recipe!.isActive ? "default" : "outline"}>
              {recipe!.isActive ? "Active" : "Inactive"}
            </Badge>
          ) : null
        }
        meta={
          !isNew ? (
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">Yield:</span>{" "}
              {yieldServings} {yieldServings === 1 ? "serving" : "servings"}
              <span className="mx-2 text-border">·</span>
              <span className="font-medium text-foreground">
                Theoretical cost:
              </span>{" "}
              {formatAud(recipe!.theoreticalCostAud)} per serving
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
                {recipe!.isActive ? "Deactivate" : "Activate"}
              </Button>
              <Button variant="outline" size="sm" onClick={openEdit}>
                <Pencil data-icon="inline-start" />
                Edit Recipe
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
                      Delete &ldquo;{recipe!.name}&rdquo;?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      This permanently removes the recipe. Recipes linked to POS
                      items, with sales history, or used as sub-recipes in other
                      recipes cannot be deleted — deactivate them instead.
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
                      Delete recipe
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          ) : null
        }
      />

      {!isNew && mode === "view" ? (
        <>
          {/* Ingredient + sub-recipe breakdown table */}
          <Card className="rounded-2xl border-border/50 shadow-none">
            <CardHeader>
              <CardTitle>Ingredient Breakdown</CardTitle>
              <CardDescription>
                Net and gross quantities with yield-adjusted cost at current AP
                prices. Sub-recipes expand their cost contribution
                automatically.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <SortableTableHead
                        column="name"
                        label="Item name"
                        sort={sort}
                        onSort={toggleSort}
                      >
                        Item name
                      </SortableTableHead>
                      <SortableTableHead
                        column="netQty"
                        label="Net quantity"
                        sort={sort}
                        onSort={toggleSort}
                        align="right"
                        className="hidden md:table-cell"
                      >
                        Net quantity
                      </SortableTableHead>
                      <SortableTableHead
                        column="grossQty"
                        label="Gross / batch"
                        sort={sort}
                        onSort={toggleSort}
                        align="right"
                        className="hidden md:table-cell"
                      >
                        Gross / batch
                      </SortableTableHead>
                      <SortableTableHead
                        column="yield"
                        label="Yield / rate"
                        sort={sort}
                        onSort={toggleSort}
                        align="right"
                        className="hidden md:table-cell"
                      >
                        Yield / rate
                      </SortableTableHead>
                      <SortableTableHead
                        column="cost"
                        label="Cost"
                        sort={sort}
                        onSort={toggleSort}
                        align="right"
                      >
                        Cost
                      </SortableTableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedIngredientRows.map((row) => (
                      <TableRow key={row.name}>
                        <TableCell className="font-medium">
                          <div className="flex flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span>{row.name}</span>
                              {!row.isActive ? (
                                <Badge
                                  variant="outline"
                                  className="text-[0.62rem] uppercase"
                                >
                                  inactive
                                </Badge>
                              ) : null}
                            </div>
                            <div className="hidden flex-wrap items-center gap-2 text-xs text-muted-foreground md:flex">
                              <span>
                                Live AP {formatAud(row.currentPriceAP)}/
                                {row.baseUnit.toLowerCase()}
                              </span>
                              <span>Default yield {row.defaultYieldPct}%</span>
                            </div>
                            <div className="flex flex-col gap-0.5 text-xs text-muted-foreground md:hidden">
                              <span>
                                Net: {formatQty(row.qtyEP, row.baseUnit)}
                              </span>
                              <span>
                                Gross: {formatQty(row.grossQty, row.baseUnit)}
                              </span>
                              <span>
                                Live AP {formatAud(row.currentPriceAP)}/
                                {row.baseUnit.toLowerCase()}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">
                          {formatQty(row.qtyEP, row.baseUnit)}
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">
                          {formatQty(row.grossQty, row.baseUnit)}
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">
                          <div className="flex flex-col gap-0.5">
                            <span>{row.yieldPct}%</span>
                            <span className="text-[0.68rem] uppercase tracking-[0.14em] text-muted-foreground/70">
                              {row.yieldSource}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-semibold">
                          <div className="flex flex-col gap-0.5">
                            <span>{formatAud(row.cost)}</span>
                            <span className="text-[0.72rem] font-normal text-muted-foreground">
                              {row.sharePct.toFixed(1)}% of batch
                            </span>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                    {subRecipeRows.map((row) => (
                      <TableRow key={`sr-${row.name}`}>
                        <TableCell className="font-medium">
                          <div className="flex flex-col gap-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span>{row.name}</span>
                              <Badge
                                variant="outline"
                                className="text-[0.6rem] font-normal"
                              >
                                sub-recipe
                              </Badge>
                              {!row.isActive ? (
                                <Badge
                                  variant="outline"
                                  className="text-[0.62rem] uppercase"
                                >
                                  inactive
                                </Badge>
                              ) : null}
                            </div>
                            <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                              <span>
                                {row.quantity}{" "}
                                {row.quantity === 1 ? "serving" : "servings"}
                              </span>
                              <span>
                                Batch yield {row.yieldServings}{" "}
                                {row.yieldServings === 1
                                  ? "serving"
                                  : "servings"}
                              </span>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">
                          {row.quantity}{" "}
                          {row.quantity === 1 ? "serving" : "servings"}
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">
                          {row.yieldServings}{" "}
                          {row.yieldServings === 1 ? "serve" : "serves"}
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">
                          {formatAud(row.costPerServing)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-semibold">
                          <div className="flex flex-col gap-0.5">
                            <span>{formatAud(row.cost)}</span>
                            <span className="text-[0.72rem] font-normal text-muted-foreground">
                              {row.sharePct.toFixed(1)}% of batch
                            </span>
                          </div>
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
            <AdminSummaryCard
              title="Cost Summary"
              rows={[
                { label: "Yield quantity", value: yieldServings },
                { label: "Batch total", value: formatAud(batchTotal) },
              ]}
              footer={{
                label: "Cost per serving",
                value: formatAud(costPerServing),
              }}
            />
          </div>
        </>
      ) : (
        <div className="grid gap-8 xl:grid-cols-[minmax(0,1.24fr)_minmax(18rem,0.76fr)] 2xl:grid-cols-[minmax(0,1.28fr)_minmax(18rem,0.72fr)]">
          <div className="flex flex-col gap-6">
            <AdminStickyActionBar
              summary={
                <div className="grid gap-x-5 gap-y-2 text-sm text-muted-foreground sm:grid-cols-2 2xl:flex 2xl:flex-wrap 2xl:items-center">
                  <Badge variant={dirtyStatusVariant} className="px-2 py-1">
                    {dirtyStatusLabel}
                  </Badge>
                  <span>
                    <span className="font-semibold text-foreground">
                      {editLines.filter((line) => line.ingredientId).length}
                    </span>{" "}
                    ingredients
                  </span>
                  <span>
                    <span className="font-semibold text-foreground">
                      {
                        editSubRecipeLines.filter((line) => line.subRecipeId)
                          .length
                      }
                    </span>{" "}
                    sub-recipes
                  </span>
                  <span>
                    Batch{" "}
                    <span className="font-semibold text-foreground">
                      {formatAud(editCosts.batchTotal)}
                    </span>
                  </span>
                  <span>
                    Per serving{" "}
                    <span className="font-semibold text-foreground">
                      {formatAud(editCosts.perServing)}
                    </span>
                  </span>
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
                    {isNew ? "Creating Recipe" : "Saving Recipe"}
                  </>
                ) : isNew ? (
                  "Create Recipe"
                ) : (
                  "Save Recipe Changes"
                )}
              </Button>
            </AdminStickyActionBar>

            <AdminEditorSection
              title="Core setup"
              description="Define the recipe name and the batch yield the costing engine should treat as the base output."
            >
              <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(16rem,0.85fr)]">
                <div className="grid gap-5 sm:grid-cols-3">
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
                      onChange={(e) =>
                        setEditYieldServings(Number(e.target.value))
                      }
                    />
                  </div>
                </div>

                <AdminSummaryCard
                  title="Costing snapshot"
                  rows={[
                    { label: "Yield", value: editYieldServings || 0 },
                    { label: "Ready drivers", value: totalReadyCostDrivers },
                    {
                      label: "Ingredient value",
                      value: formatAud(ingredientDriverTotal),
                    },
                  ]}
                  footer={{
                    label: "Per serving",
                    value: formatAud(editCosts.perServing),
                  }}
                  className="max-w-none bg-background/18"
                />
              </div>
            </AdminEditorSection>

            <AdminEditorSection
              title="Ingredient lines"
              description="List the raw ingredients that land in the batch and capture the edible-portion quantity for each one."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setEditLines((current) => [
                      ...current,
                      { ingredientId: "", quantityEP: 0 },
                    ])
                  }
                >
                  <Plus data-icon="inline-start" />
                  Add Line
                </Button>
              }
            >
              <div className="flex flex-col gap-4">
                <div className="metric-strip lg:grid-cols-3">
                  <div className="rounded-[1.25rem] border border-border/45 bg-background/28 px-4 py-4">
                    <p className="metric-label">Ready lines</p>
                    <p className="mt-2 text-[1.35rem] font-semibold tracking-[-0.04em] text-foreground">
                      {completeIngredientLines}
                    </p>
                    <p className="metric-meta">
                      ingredients fully shaped for costing
                    </p>
                  </div>
                  <div className="rounded-[1.25rem] border border-border/45 bg-background/28 px-4 py-4">
                    <p className="metric-label">Needs attention</p>
                    <p className="mt-2 text-[1.35rem] font-semibold tracking-[-0.04em] text-foreground">
                      {invalidIngredientLines}
                    </p>
                    <p className="metric-meta">
                      rows still missing identity, quantity or yield hygiene
                    </p>
                  </div>
                  <div className="rounded-[1.25rem] border border-border/45 bg-background/28 px-4 py-4">
                    <p className="metric-label">Ingredient value</p>
                    <p className="mt-2 text-[1.35rem] font-semibold tracking-[-0.04em] text-foreground">
                      {formatAud(ingredientDriverTotal)}
                    </p>
                    <p className="metric-meta">
                      current cost contribution from raw ingredients
                    </p>
                  </div>
                </div>

                {editLines.map((line, index) => {
                  const diagnostic = ingredientLineDiagnostics[index];
                  const selectedIngredient = diagnostic?.selectedIngredient;
                  const lineCost = editCosts.lineCosts[index];
                  const isInvalid = diagnostic ? !diagnostic.isComplete : false;

                  return (
                    <AdminBuilderCard
                      key={`${line.ingredientId}-${index}`}
                      eyebrow={`Ingredient line ${index + 1}`}
                      title={
                        selectedIngredient?.name ??
                        "Select the ingredient for this row"
                      }
                      description={
                        selectedIngredient
                          ? `Default yield ${selectedIngredient.defaultYieldPct}% · live AP ${formatAud(Number(selectedIngredient.currentPriceAP))}/${selectedIngredient.baseUnit.toLowerCase()}`
                          : "Choose the ingredient, then capture edible-portion quantity and any row-specific yield override."
                      }
                      status={isInvalid ? "attention" : "ready"}
                      action={
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="size-8 rounded-full p-1 text-muted-foreground hover:text-foreground"
                          onClick={() =>
                            setEditLines((current) =>
                              current.filter((_, i) => i !== index),
                            )
                          }
                          disabled={
                            editLines.length === 1 &&
                            editSubRecipeLines.length === 0
                          }
                          aria-label={`Remove ingredient line ${index + 1}`}
                        >
                          <Trash2 />
                        </Button>
                      }
                      footer={
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 flex-col gap-1">
                            <p className="text-sm font-medium tracking-[-0.01em] text-foreground">
                              {isInvalid
                                ? "Still missing"
                                : "Ingredient line status"}
                            </p>
                            <p className="text-sm leading-6 text-muted-foreground">
                              {isInvalid
                                ? `Finish ${formatIssueList(diagnostic?.issues ?? [])} before this ingredient can feed the batch benchmark.`
                                : "This ingredient line is complete and will flow into the batch benchmark on save."}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {diagnostic?.issues.length ? (
                              diagnostic.issues.map((issue) => (
                                <Badge
                                  key={`${index}-${issue}`}
                                  variant="outline"
                                  className="rounded-full px-2.5 py-1 text-[0.68rem] whitespace-normal break-words"
                                >
                                  {issue}
                                </Badge>
                              ))
                            ) : (
                              <Badge
                                variant="secondary"
                                className="rounded-full px-2.5 py-1 text-[0.68rem]"
                              >
                                Ready to save
                              </Badge>
                            )}
                          </div>
                        </div>
                      }
                    >
                      <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
                        <div className="flex min-w-0 flex-col gap-4">
                          <div className="flex min-w-0 flex-col gap-2">
                            <Label>Ingredient</Label>
                            <SearchableSelect
                              value={line.ingredientId || undefined}
                              onValueChange={(v) =>
                                updateEditLine(index, "ingredientId", v)
                              }
                              options={ingredientOptions}
                              placeholder="Select ingredient"
                              searchPlaceholder="Type an ingredient name..."
                              emptyText="No ingredients match your search."
                              ariaLabel={`Ingredient line ${index + 1}`}
                              className="min-w-0"
                            />
                          </div>

                          <div className="grid gap-4 sm:grid-cols-2">
                            <div className="flex min-w-0 flex-col gap-2">
                              <Label>Net qty</Label>
                              <div className="flex items-center gap-2">
                                <Input
                                  type="number"
                                  step="0.001"
                                  min={0}
                                  placeholder="Qty EP"
                                  value={line.quantityEP}
                                  onChange={(e) =>
                                    updateEditLine(
                                      index,
                                      "quantityEP",
                                      Number(e.target.value),
                                    )
                                  }
                                />
                                {selectedIngredient ? (
                                  <span className="shrink-0 text-sm text-muted-foreground">
                                    {selectedIngredient.baseUnit}
                                  </span>
                                ) : null}
                              </div>
                            </div>

                            <div className="flex min-w-0 flex-col gap-2">
                              <Label>Yield override</Label>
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
                                    e.target.value
                                      ? Number(e.target.value)
                                      : "",
                                  )
                                }
                              />
                            </div>
                          </div>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-3 2xl:grid-cols-1">
                          <div className="rounded-[1.15rem] border border-border/45 bg-background/28 px-4 py-4">
                            <p className="metric-label">Default yield</p>
                            <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
                              {selectedIngredient
                                ? `${selectedIngredient.defaultYieldPct}%`
                                : "—"}
                            </p>
                          </div>
                          <div className="rounded-[1.15rem] border border-border/45 bg-background/28 px-4 py-4">
                            <p className="metric-label">Live AP</p>
                            <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
                              {selectedIngredient
                                ? `${formatAud(Number(selectedIngredient.currentPriceAP))}/${selectedIngredient.baseUnit.toLowerCase()}`
                                : "—"}
                            </p>
                          </div>
                          <div className="rounded-[1.15rem] border border-border/45 bg-background/28 px-4 py-4">
                            <p className="metric-label">Line cost</p>
                            <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
                              {lineCost > 0 ? formatAud(lineCost) : "—"}
                            </p>
                          </div>
                        </div>
                      </div>
                    </AdminBuilderCard>
                  );
                })}
              </div>
            </AdminEditorSection>

            <AdminEditorSection
              title="Sub-recipe lines"
              description="Add a sub-recipe only when another prepared batch is consumed here. Capture how many servings this batch uses."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setEditSubRecipeLines((current) => [
                      ...current,
                      { subRecipeId: "", quantity: 1 },
                    ])
                  }
                >
                  <Plus data-icon="inline-start" />
                  Add Sub-recipe
                </Button>
              }
            >
              {editSubRecipeLines.length === 0 ? (
                <AdminEmptyState
                  icon={<ChefHat />}
                  title="No supporting sub-recipes yet"
                  description="Only add one when this dish genuinely consumes another prepared batch."
                  className="border-border/60 bg-background/50 py-6"
                />
              ) : (
                <div className="flex flex-col gap-4">
                  <div className="metric-strip lg:grid-cols-3">
                    <div className="rounded-[1.25rem] border border-border/45 bg-background/28 px-4 py-4">
                      <p className="metric-label">Ready sub-recipes</p>
                      <p className="mt-2 text-[1.35rem] font-semibold tracking-[-0.04em] text-foreground">
                        {completeSubRecipeLines}
                      </p>
                      <p className="metric-meta">
                        linked prepared batches ready to cost
                      </p>
                    </div>
                    <div className="rounded-[1.25rem] border border-border/45 bg-background/28 px-4 py-4">
                      <p className="metric-label">Needs attention</p>
                      <p className="mt-2 text-[1.35rem] font-semibold tracking-[-0.04em] text-foreground">
                        {invalidSubRecipeLines}
                      </p>
                      <p className="metric-meta">
                        rows still missing reference or servings
                      </p>
                    </div>
                    <div className="rounded-[1.25rem] border border-border/45 bg-background/28 px-4 py-4">
                      <p className="metric-label">Linked value</p>
                      <p className="mt-2 text-[1.35rem] font-semibold tracking-[-0.04em] text-foreground">
                        {formatAud(subRecipeDriverTotal)}
                      </p>
                      <p className="metric-meta">
                        current contribution from sub-recipes
                      </p>
                    </div>
                  </div>

                  {editSubRecipeLines.map((srLine, index) => {
                    const diagnostic = subRecipeLineDiagnostics[index];
                    const srCost = editCosts.subRecipeCosts[index];
                    const isInvalid = diagnostic
                      ? !diagnostic.isComplete
                      : false;

                    return (
                      <AdminBuilderCard
                        key={`sr-${srLine.subRecipeId}-${index}`}
                        eyebrow={`Sub-recipe line ${index + 1}`}
                        title={
                          diagnostic?.selectedSubRecipe?.name ??
                          "Select the supporting sub-recipe"
                        }
                        description="Reference a prepared batch only when this recipe consumes it as a real input."
                        status={isInvalid ? "attention" : "ready"}
                        action={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="size-8 rounded-full p-1 text-muted-foreground hover:text-foreground"
                            onClick={() =>
                              setEditSubRecipeLines((current) =>
                                current.filter((_, i) => i !== index),
                              )
                            }
                            aria-label={`Remove sub-recipe line ${index + 1}`}
                          >
                            <Trash2 />
                          </Button>
                        }
                        footer={
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex min-w-0 flex-col gap-1">
                              <p className="text-sm font-medium tracking-[-0.01em] text-foreground">
                                {isInvalid
                                  ? "Still missing"
                                  : "Sub-recipe line status"}
                              </p>
                              <p className="text-sm leading-6 text-muted-foreground">
                                {isInvalid
                                  ? `Finish ${formatIssueList(diagnostic?.issues ?? [])} before this sub-recipe can feed the batch benchmark.`
                                  : "This sub-recipe line is complete and will flow into the batch benchmark on save."}
                              </p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {diagnostic?.issues.length ? (
                                diagnostic.issues.map((issue) => (
                                  <Badge
                                    key={`${index}-${issue}`}
                                    variant="outline"
                                    className="rounded-full px-2.5 py-1 text-[0.68rem] whitespace-normal break-words"
                                  >
                                    {issue}
                                  </Badge>
                                ))
                              ) : (
                                <Badge
                                  variant="secondary"
                                  className="rounded-full px-2.5 py-1 text-[0.68rem]"
                                >
                                  Ready to save
                                </Badge>
                              )}
                            </div>
                          </div>
                        }
                      >
                        <div className="grid gap-4 2xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
                          <div className="flex min-w-0 flex-col gap-2">
                            <Label>Sub-recipe</Label>
                            <SearchableSelect
                              value={srLine.subRecipeId || undefined}
                              onValueChange={(v) =>
                                updateEditSubRecipeLine(index, "subRecipeId", v)
                              }
                              options={subRecipeOptions}
                              placeholder="Select sub-recipe"
                              searchPlaceholder="Type a sub-recipe name..."
                              emptyText="No sub-recipes match your search."
                              ariaLabel={`Sub-recipe line ${index + 1}`}
                              className="min-w-0"
                            />
                          </div>

                          <div className="grid gap-4 sm:grid-cols-2">
                            <div className="flex min-w-0 flex-col gap-2">
                              <Label>Servings used</Label>
                              <div className="flex items-center gap-2">
                                <Input
                                  type="number"
                                  step="0.01"
                                  min={0.01}
                                  placeholder="Servings"
                                  value={srLine.quantity}
                                  onChange={(e) =>
                                    updateEditSubRecipeLine(
                                      index,
                                      "quantity",
                                      Number(e.target.value),
                                    )
                                  }
                                />
                                <span className="shrink-0 text-sm text-muted-foreground">
                                  srv
                                </span>
                              </div>
                            </div>

                            <div className="rounded-[1.15rem] border border-border/45 bg-background/28 px-4 py-4">
                              <p className="metric-label">Line cost</p>
                              <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
                                {srCost > 0 ? formatAud(srCost) : "—"}
                              </p>
                              <p className="metric-meta">
                                cost pulled from the linked batch
                              </p>
                            </div>
                          </div>
                        </div>
                      </AdminBuilderCard>
                    );
                  })}
                </div>
              )}
            </AdminEditorSection>

            {editError ? (
              <Alert variant="destructive">
                <ChefHat className="h-4 w-4" />
                <AlertTitle>Recipe could not be saved</AlertTitle>
                <AlertDescription>{editError}</AlertDescription>
              </Alert>
            ) : null}
          </div>

          <div className="flex flex-col gap-5 xl:sticky xl:top-28 xl:self-start">
            <AdminReadinessCard
              title="Recipe readiness"
              description="Use this rail to confirm the cost build is clean before it becomes the benchmark."
              rows={[
                { label: "Yield", value: editYieldServings || 0 },
                { label: "Ready drivers", value: totalReadyCostDrivers },
                {
                  label: "Batch total",
                  value: formatAud(editCosts.batchTotal),
                },
                {
                  label: "Per serving",
                  value: formatAud(editCosts.perServing),
                },
              ]}
              checks={recipeChecks}
            />

            <AdminRailNote
              icon={<ChefHat className="h-4 w-4" />}
              title="Theoretical benchmark"
              description="Saving recalculates the recipe from current ingredient and sub-recipe costs, so this page becomes the benchmark behind weekly variance."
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
