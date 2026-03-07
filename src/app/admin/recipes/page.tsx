"use client";

import { useEffect, useState } from "react";
import { useSession } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  const [lines, setLines] = useState<RecipeIngredient[]>([
    { ingredientId: "", quantityEP: 0 },
  ]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    const [rRes, iRes] = await Promise.all([
      fetch("/api/recipes"),
      fetch("/api/ingredients"),
    ]);
    if (rRes.ok) setRecipes(await rRes.json());
    if (iRes.ok) setAllIngredients(await iRes.json());
    setLoading(false);
  }

  useEffect(() => {
    if (!session.isPending && session.data) load();
  }, [session.isPending, session.data]);

  function openCreate() {
    setEditing(null);
    setName("");
    setYieldServings(1);
    setLines([{ ingredientId: "", quantityEP: 0 }]);
    setError("");
    setOpen(true);
  }

  function openEdit(r: Recipe) {
    setEditing(r);
    setName(r.name);
    setYieldServings(r.yieldServings);
    setLines(
      r.ingredients.map((ri) => ({
        ingredientId: ri.ingredientId,
        quantityEP: Number(ri.quantityEP),
        yieldPctOverride: ri.yieldPctOverride ?? null,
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
      load();
    } else {
      const data = await res.json();
      setError(data.error ?? "Save failed");
    }
    setSaving(false);
  }

  function updateLine(index: number, field: keyof RecipeIngredient, value: string | number) {
    setLines((prev) =>
      prev.map((l, i) => (i === index ? { ...l, [field]: value } : l))
    );
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Recipes</h1>
        <Button onClick={openCreate}>Add Recipe</Button>
      </div>

      {loading ? (
        <p className="text-gray-500">Loading...</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Yield (servings)</TableHead>
              <TableHead>Theoretical Cost</TableHead>
              <TableHead>Ingredients</TableHead>
              <TableHead>Status</TableHead>
              <TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recipes.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-medium">{r.name}</TableCell>
                <TableCell>{r.yieldServings}</TableCell>
                <TableCell>${r.theoreticalCostAud.toFixed(2)}</TableCell>
                <TableCell>{r.ingredients.length}</TableCell>
                <TableCell>
                  <Badge variant={r.isActive ? "default" : "secondary"}>
                    {r.isActive ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Button variant="outline" size="sm" onClick={() => openEdit(r)}>
                    Edit
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Recipe" : "Add Recipe"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Recipe Name</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium">Yield (servings)</label>
              <Input
                type="number"
                min={1}
                value={yieldServings}
                onChange={(e) => setYieldServings(Number(e.target.value))}
              />
            </div>

            <div>
              <div className="flex justify-between items-center mb-2">
                <label className="text-sm font-medium">Ingredients</label>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setLines([...lines, { ingredientId: "", quantityEP: 0 }])
                  }
                >
                  + Add
                </Button>
              </div>
              {lines.map((line, i) => (
                <div key={i} className="flex gap-2 mb-2 items-center">
                  <select
                    value={line.ingredientId}
                    onChange={(e) => updateLine(i, "ingredientId", e.target.value)}
                    className="flex-1 border rounded px-2 py-1 text-sm"
                  >
                    <option value="">-- select ingredient --</option>
                    {allIngredients.map((ing) => (
                      <option key={ing.id} value={ing.id}>
                        {ing.name} ({ing.baseUnit})
                      </option>
                    ))}
                  </select>
                  <Input
                    type="number"
                    step="0.001"
                    min={0}
                    className="w-24"
                    placeholder="Qty EP"
                    value={line.quantityEP}
                    onChange={(e) => updateLine(i, "quantityEP", Number(e.target.value))}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setLines(lines.filter((_, li) => li !== i))}
                  >
                    ×
                  </Button>
                </div>
              ))}
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}
            <Button className="w-full" onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
