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
import { Separator } from "@/components/ui/separator";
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
  yieldServings: number;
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
  _count: {
    posItems: number;
    salesLines: number;
    usedAsSubRecipeIn: number;
  };
  posItemsPreview: Array<{
    posItemId: string;
    recipeFactor: number;
    name: string;
    posCode: string;
    isActive: boolean;
  }>;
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
const EMPTY_ALL_POS_ITEMS: Array<{ id: string; name: string; posCode: string }> = [];

type RecipeDetailSortKey = "name" | "netQty" | "grossQty" | "yield" | "cost";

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

function toPosItemOption(posItem: { id: string; name: string; posCode: string }): SearchableSelectOption {
  return {
    value: posItem.id,
    label: `${posItem.posCode} · ${posItem.name}`,
    searchText: `${posItem.posCode} ${posItem.name}`,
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
  const [allPosItems, setAllPosItems] = useState<Array<{ id: string; name: string; posCode: string }>>(EMPTY_ALL_POS_ITEMS);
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
  const [editPosItemIds, setEditPosItemIds] = useState<string[]>([]);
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
        const [ingredientRes, recipesRes, posItemsRes] = await Promise.all([
          fetch("/api/ingredients"),
          fetch("/api/recipes"),
          fetch("/api/pos-items"),
        ]);
        if (ingredientRes.ok) setAllIngredients(await ingredientRes.json());
        if (recipesRes.ok) setAllRecipes(await recipesRes.json());
        if (posItemsRes.ok) setAllPosItems(await posItemsRes.json());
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
      const [recipeRes, ingredientRes, recipesRes, posItemsRes] = await Promise.all([
        fetch(`/api/recipes/${id}`),
        fetch("/api/ingredients"),
        fetch("/api/recipes"),
        fetch("/api/pos-items"),
      ]);
      if (recipeRes.status === 404) {
        setNotFound(true);
        return;
      }
      if (!recipeRes.ok) throw new Error("Failed to load");
      setRecipe(await recipeRes.json());
      if (ingredientRes.ok) setAllIngredients(await ingredientRes.json());
      if (recipesRes.ok) setAllRecipes(await recipesRes.json());
      if (posItemsRes.ok) setAllPosItems(await posItemsRes.json());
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
    setEditPosItemIds(recipe.posItemsPreview.map((p) => p.posItemId));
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
        posItems: editPosItemIds
          .filter(Boolean)
          .map((posItemId) => ({ posItemId, recipeFactor: 1 })),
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
  const viewSubRecipeValue = useMemo(
    () => subRecipeRows.reduce((sum, row) => sum + row.cost, 0),
    [subRecipeRows],
  );
  const inactiveInputCount = useMemo(
    () =>
      ingredientRows.filter((row) => !row.isActive).length +
      subRecipeRows.filter((row) => !row.isActive).length,
    [ingredientRows, subRecipeRows],
  );
  const topCostDriver = useMemo(() => {
    const combined = [
      ...ingredientRows.map((row) => ({
        name: row.name,
        cost: row.cost,
        sharePct: row.sharePct,
        kind: "ingredient" as const,
      })),
      ...subRecipeRows.map((row) => ({
        name: row.name,
        cost: row.cost,
        sharePct: row.sharePct,
        kind: "sub-recipe" as const,
      })),
    ];

    return combined.reduce<(typeof combined)[number] | null>(
      (top, row) => (top === null || row.cost > top.cost ? row : top),
      null,
    );
  }, [ingredientRows, subRecipeRows]);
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
          <div className="metric-strip lg:grid-cols-4">
            <div className="metric-tile metric-tile-primary">
              <p className="metric-label">Cost / serving</p>
              <p className="metric-value">{formatAud(costPerServing)}</p>
              <p className="metric-meta">
                current theoretical benchmark for this recipe
              </p>
            </div>
            <div className="metric-tile">
              <p className="metric-label">Batch total</p>
              <p className="metric-value">{formatAud(batchTotal)}</p>
              <p className="metric-meta">
                {ingredientRows.length + subRecipeRows.length} total cost driver
                {ingredientRows.length + subRecipeRows.length === 1 ? "" : "s"}
              </p>
            </div>
            <div className="metric-tile">
              <p className="metric-label">POS mappings</p>
              <p className="metric-value">{recipe!._count.posItems}</p>
              <p className="metric-meta">
                menu items currently linked to this benchmark
              </p>
            </div>
            <div className="metric-tile metric-tile-secondary">
              <p className="metric-label">Used by other recipes</p>
              <p className="metric-value">{recipe!._count.usedAsSubRecipeIn}</p>
              <p className="metric-meta">
                parent recipe{recipe!._count.usedAsSubRecipeIn === 1 ? "" : "s"} depending on this batch
              </p>
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(18rem,0.8fr)]">
            <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
              <CardHeader>
                <CardTitle>Operational context</CardTitle>
                <CardDescription>
                  Read the structural role of this recipe before changing the live
                  benchmark. POS links, sales history and upstream/downstream usage
                  all affect how risky a change really is.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="shell-card-muted px-4 py-4">
                    <p className="metric-label">Sales-linked lines</p>
                    <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
                      {recipe!._count.salesLines}
                    </p>
                    <p className="metric-meta">
                      historic sales rows already tied back to this recipe
                    </p>
                  </div>
                  <div className="shell-card-muted px-4 py-4">
                    <p className="metric-label">Inactive inputs</p>
                    <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
                      {inactiveInputCount}
                    </p>
                    <p className="metric-meta">
                      ingredient or sub-recipe inputs currently inactive
                    </p>
                  </div>
                  <div className="shell-card-muted px-4 py-4">
                    <p className="metric-label">Top driver</p>
                    <p className="mt-2 text-base font-semibold tracking-[-0.03em] text-foreground">
                      {topCostDriver ? formatAud(topCostDriver.cost) : "—"}
                    </p>
                    <p className="metric-meta">
                      {topCostDriver
                        ? `${topCostDriver.name} · ${topCostDriver.sharePct.toFixed(1)}% of batch`
                        : "waiting for cost drivers"}
                    </p>
                  </div>
                </div>

                <div className="shell-card-muted px-4 py-4">
                  <p className="metric-label">Mapped POS preview</p>
                  {recipe!.posItemsPreview.length > 0 ? (
                    <>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {recipe!.posItemsPreview.map((posItem) => (
                          <Badge
                            key={`${posItem.posCode}-${posItem.name}`}
                            variant="outline"
                            className="h-auto rounded-full px-2.5 py-1"
                          >
                            {posItem.name} · {posItem.posCode}
                          </Badge>
                        ))}
                      </div>
                      <p className="mt-3 text-sm leading-6 text-muted-foreground">
                        {recipe!._count.posItems > recipe!.posItemsPreview.length
                          ? `${recipe!._count.posItems - recipe!.posItemsPreview.length} more mapping${recipe!._count.posItems - recipe!.posItemsPreview.length === 1 ? "" : "s"} are linked beyond this preview.`
                          : "All current menu mappings are shown here."}
                      </p>
                    </>
                  ) : (
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      No POS items are mapped yet, so this recipe is not fully
                      participating in live menu coverage.
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            <AdminSummaryCard
              title="Cost Structure"
              rows={[
                {
                  label: "Ingredient value",
                  value: formatAud(batchTotal - viewSubRecipeValue),
                },
                {
                  label: "Sub-recipe value",
                  value: formatAud(viewSubRecipeValue),
                },
                { label: "Yield", value: yieldServings },
                {
                  label: "Recipe reuse",
                  value: recipe!._count.usedAsSubRecipeIn,
                },
              ]}
              footer={{
                label: "Cost per serving",
                value: formatAud(costPerServing),
                emphasis: "primary",
              }}
              className="max-w-none"
            />
          </div>

          {/* Ingredient + sub-recipe breakdown table */}
          <Card className="gap-0 py-0 rounded-xl border-border/45 bg-card/40 shadow-none backdrop-blur-sm">
            <CardHeader>
              <CardTitle>Ingredient Breakdown</CardTitle>
              <CardDescription>
                Net and gross quantities with yield-adjusted cost at current AP
                prices. Sub-recipes expand their cost contribution
                automatically.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="table-shell-muted">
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
                  {!isNew ? (
                    <span>
                      <span className="font-semibold text-foreground">
                        {recipe!._count.posItems}
                      </span>{" "}
                      POS mappings
                    </span>
                  ) : null}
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
              description="Set the batch identity first. Everything below rolls into this live benchmark."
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
                      label: "POS mappings",
                      value: isNew ? "—" : recipe!._count.posItems,
                    },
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
              description="Scan the cost drivers fast, then open only the rows that need real editing."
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
                  <div className="metric-tile">
                    <p className="metric-label">Ready lines</p>
                    <p className="metric-value">{completeIngredientLines}</p>
                    <p className="metric-meta">
                      ingredients fully shaped for costing
                    </p>
                  </div>
                  <div className="metric-tile metric-tile-secondary">
                    <p className="metric-label">Needs attention</p>
                    <p className="metric-value">{invalidIngredientLines}</p>
                    <p className="metric-meta">
                      rows still missing identity, quantity or yield hygiene
                    </p>
                  </div>
                  <div className="metric-tile metric-tile-primary">
                    <p className="metric-label">Ingredient value</p>
                    <p className="metric-value">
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
                  const effectiveYield = selectedIngredient
                    ? Number(
                        line.yieldPctOverride ?? selectedIngredient.defaultYieldPct,
                      )
                    : line.yieldPctOverride != null
                      ? Number(line.yieldPctOverride)
                      : null;
                  const grossQty =
                    selectedIngredient &&
                    effectiveYield !== null &&
                    effectiveYield > 0
                      ? Number(line.quantityEP) / (effectiveYield / 100)
                      : Number(line.quantityEP);
                  const lineSharePct =
                    editCosts.batchTotal > 0
                      ? (lineCost / editCosts.batchTotal) * 100
                      : 0;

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
                          ? `${formatQty(Number(line.quantityEP), selectedIngredient.baseUnit)} EP · ${formatAud(Number(selectedIngredient.currentPriceAP))}/${selectedIngredient.baseUnit.toLowerCase()} live AP`
                          : "Choose the ingredient, set EP quantity and only override yield when needed."
                      }
                      meta={
                        <>
                          {selectedIngredient ? (
                            <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[0.68rem]">
                              Gross {formatQty(grossQty, selectedIngredient.baseUnit)}
                            </Badge>
                          ) : null}
                          {effectiveYield != null ? (
                            <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[0.68rem]">
                              Yield {effectiveYield}%
                            </Badge>
                          ) : null}
                          {lineCost > 0 ? (
                            <Badge variant="secondary" className="rounded-full px-2.5 py-1 text-[0.68rem]">
                              Cost {formatAud(lineCost)}
                            </Badge>
                          ) : null}
                          {lineCost > 0 ? (
                            <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[0.68rem]">
                              {lineSharePct.toFixed(1)}% of batch
                            </Badge>
                          ) : null}
                          {selectedIngredient?.isActive === false ? (
                            <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[0.68rem]">
                              Inactive input
                            </Badge>
                          ) : null}
                          {diagnostic?.issues.length
                            ? diagnostic.issues.map((issue) => (
                                <Badge
                                  key={`${index}-${issue}`}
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
                      defaultOpen={isInvalid || !selectedIngredient || index === 0}
                      expandLabel="Edit"
                      collapseLabel="Collapse"
                      density="compact"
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
                    >
                      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(17rem,0.9fr)]">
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

                        <div className="shell-card-muted px-4 py-4">
                          <div className="flex flex-col gap-3">
                            <div>
                              <p className="eyebrow">Live costing view</p>
                              <p className="mt-2 text-[1.02rem] font-semibold tracking-[-0.03em] text-foreground">
                                {selectedIngredient
                                  ? `${formatQty(grossQty, selectedIngredient.baseUnit)} gross required`
                                  : "Select an ingredient to preview cost impact"}
                              </p>
                              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                                {selectedIngredient
                                  ? "Gross requirement and live AP effect for this line."
                                  : "The live costing snapshot appears once an ingredient is selected."}
                              </p>
                            </div>

                            <Separator className="bg-border/55" />

                            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                              <div className="flex items-start justify-between gap-3">
                                <p className="metric-label">Effective yield</p>
                                <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                  {effectiveYield != null ? `${effectiveYield}%` : "—"}
                                </p>
                              </div>
                              <div className="flex items-start justify-between gap-3">
                                <p className="metric-label">Gross qty</p>
                                <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                  {selectedIngredient
                                    ? formatQty(grossQty, selectedIngredient.baseUnit)
                                    : "—"}
                                </p>
                              </div>
                              <div className="flex items-start justify-between gap-3">
                                <p className="metric-label">Live AP</p>
                                <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                  {selectedIngredient
                                    ? `${formatAud(Number(selectedIngredient.currentPriceAP))}/${selectedIngredient.baseUnit.toLowerCase()}`
                                    : "—"}
                                </p>
                              </div>
                              <div className="flex items-start justify-between gap-3">
                                <p className="metric-label">Line cost</p>
                                <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                  {lineCost > 0 ? formatAud(lineCost) : "—"}
                                </p>
                              </div>
                              <div className="flex items-start justify-between gap-3">
                                <p className="metric-label">Share</p>
                                <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                  {lineCost > 0 ? `${lineSharePct.toFixed(1)}%` : "—"}
                                </p>
                              </div>
                              <div className="flex items-start justify-between gap-3">
                                <p className="metric-label">Status</p>
                                <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                  {selectedIngredient?.isActive === false
                                    ? "Ingredient inactive"
                                    : selectedIngredient
                                      ? "Live input"
                                      : "Awaiting selection"}
                                </p>
                              </div>
                            </div>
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
              description="Keep linked prep batches tight. Completed rows can stay collapsed until they need attention."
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
                    <div className="metric-tile">
                      <p className="metric-label">Ready sub-recipes</p>
                      <p className="metric-value">{completeSubRecipeLines}</p>
                      <p className="metric-meta">
                        linked prepared batches ready to cost
                      </p>
                    </div>
                    <div className="metric-tile metric-tile-secondary">
                      <p className="metric-label">Needs attention</p>
                      <p className="metric-value">{invalidSubRecipeLines}</p>
                      <p className="metric-meta">
                        rows still missing reference or servings
                      </p>
                    </div>
                    <div className="metric-tile metric-tile-primary">
                      <p className="metric-label">Linked value</p>
                      <p className="metric-value">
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
                    const servingsUsed = Number(srLine.quantity);
                    const lineSharePct =
                      editCosts.batchTotal > 0
                        ? (srCost / editCosts.batchTotal) * 100
                        : 0;
                    const selectedSubRecipe = diagnostic?.selectedSubRecipe;
                    const selectedSubRecipeCostPerServing =
                      selectedSubRecipe && Number(selectedSubRecipe.theoreticalCostAud) > 0
                        ? Number(selectedSubRecipe.theoreticalCostAud)
                        : 0;

                    return (
                      <AdminBuilderCard
                        key={`sr-${srLine.subRecipeId}-${index}`}
                        eyebrow={`Sub-recipe line ${index + 1}`}
                        title={
                          selectedSubRecipe?.name ??
                          "Select the supporting sub-recipe"
                        }
                        description={
                          selectedSubRecipe
                            ? `${servingsUsed || 0} serving${servingsUsed === 1 ? "" : "s"} used · ${formatAud(selectedSubRecipeCostPerServing)} per serving benchmark`
                            : "Reference a prepared batch only when this recipe consumes it as a real input."
                        }
                        meta={
                          <>
                            {servingsUsed > 0 ? (
                              <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[0.68rem]">
                                {servingsUsed} srv
                              </Badge>
                            ) : null}
                            {selectedSubRecipe ? (
                              <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[0.68rem]">
                                Yield {Number(selectedSubRecipe.yieldServings)}
                              </Badge>
                            ) : null}
                            {srCost > 0 ? (
                              <Badge variant="secondary" className="rounded-full px-2.5 py-1 text-[0.68rem]">
                                Cost {formatAud(srCost)}
                              </Badge>
                            ) : null}
                            {srCost > 0 ? (
                              <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[0.68rem]">
                                {lineSharePct.toFixed(1)}% of batch
                              </Badge>
                            ) : null}
                            {diagnostic?.issues.length
                              ? diagnostic.issues.map((issue) => (
                                  <Badge
                                    key={`${index}-${issue}`}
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
                        defaultOpen={isInvalid || !selectedSubRecipe || index === 0}
                        expandLabel="Edit"
                        collapseLabel="Collapse"
                        density="compact"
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
                      >
                        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(17rem,0.9fr)]">
                          <div className="grid gap-4">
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

                            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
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
                              <div className="flex min-w-0 flex-col gap-2">
                                <Label>Cost / serving</Label>
                                <div className="rounded-[1rem] border border-border/45 bg-background/28 px-3 py-2.5 text-sm font-semibold tracking-[-0.02em] text-foreground">
                                  {selectedSubRecipe
                                    ? formatAud(selectedSubRecipeCostPerServing)
                                    : "—"}
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="shell-card-muted px-4 py-4">
                            <div className="flex flex-col gap-3">
                              <div>
                                <p className="eyebrow">Linked batch view</p>
                                <p className="mt-2 text-[1.02rem] font-semibold tracking-[-0.03em] text-foreground">
                                  {selectedSubRecipe
                                    ? `${servingsUsed || 0} serving${servingsUsed === 1 ? "" : "s"} pulled from ${selectedSubRecipe.name}`
                                    : "Select a sub-recipe to preview its impact"}
                                </p>
                                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                                  Prepared value pulled into the parent batch.
                                </p>
                              </div>

                              <Separator className="bg-border/55" />

                              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                                <div className="flex items-start justify-between gap-3">
                                  <p className="metric-label">Batch yield</p>
                                  <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                    {selectedSubRecipe
                                      ? `${Number(selectedSubRecipe.yieldServings)} serve${Number(selectedSubRecipe.yieldServings) === 1 ? "" : "s"}`
                                      : "—"}
                                  </p>
                                </div>
                                <div className="flex items-start justify-between gap-3">
                                  <p className="metric-label">Cost / serving</p>
                                  <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                    {selectedSubRecipe
                                      ? formatAud(selectedSubRecipeCostPerServing)
                                      : "—"}
                                  </p>
                                </div>
                                <div className="flex items-start justify-between gap-3">
                                  <p className="metric-label">Line cost</p>
                                  <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                    {srCost > 0 ? formatAud(srCost) : "—"}
                                  </p>
                                </div>
                                <div className="flex items-start justify-between gap-3">
                                  <p className="metric-label">Share</p>
                                  <p className="text-sm font-semibold tracking-[-0.02em] text-foreground text-right">
                                    {srCost > 0 ? `${lineSharePct.toFixed(1)}%` : "—"}
                                  </p>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </AdminBuilderCard>
                    );
                  })}
                </div>
              )}
            </AdminEditorSection>

            <AdminEditorSection
              title="POS item mappings"
              description="Link this recipe to POS codes so the engine knows which sales drive this recipe's food cost."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEditPosItemIds((prev) => [...prev, ""])}
                >
                  <Plus className="size-4" />
                  Add POS link
                </Button>
              }
            >
              {editPosItemIds.length === 0 ? (
                <p className="text-sm text-muted-foreground py-2">
                  No POS items linked. Add a mapping so this recipe contributes to food cost calculations.
                </p>
              ) : (
                <div className="flex flex-col gap-3">
                  {editPosItemIds.map((posItemId, i) => (
                    <div key={i} className="flex items-center gap-3">
                      <div className="flex-1">
                        <SearchableSelect
                          options={allPosItems.map(toPosItemOption)}
                          value={posItemId}
                          onValueChange={(val) => {
                            setEditPosItemIds((prev) =>
                              prev.map((v, j) => (j === i ? val : v)),
                            );
                          }}
                          placeholder="Select POS item..."
                          searchPlaceholder="Search POS codes..."
                          emptyText="No POS items found"
                        />
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="text-muted-foreground hover:text-destructive"
                        onClick={() =>
                          setEditPosItemIds((prev) => prev.filter((_, j) => j !== i))
                        }
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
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
                {
                  label: "POS mappings",
                  value: editPosItemIds.filter(Boolean).length,
                  emphasis: "secondary",
                },
                {
                  label: "Recipe reuse",
                  value: isNew ? "—" : recipe!._count.usedAsSubRecipeIn,
                  emphasis: "secondary",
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
