"use client";

// /admin/recipes/interview — Guided recipe builder
// Multi-step wizard: name → ingredients → portions → review → save
// Designed for chefs without digital recipes. No precision needed — just a baseline.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  ChefHat,
  CheckCircle2,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { useSession } from "@/lib/auth-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

type IngredientOption = { id: string; name: string; baseUnit: string };
type RecipeLine = { key: string; ingredientId: string; name: string; quantityEP: string; unit: string };
type RecipeAssistantDraft = {
  name: string;
  yieldServings: number;
  ingredients: { ingredientId: string; quantityEP: number }[];
  missingIngredients: string[];
  notes: string[];
};

const STEPS = ["Name", "Ingredients", "Review"] as const;
type Step = (typeof STEPS)[number];

let lineKeyCounter = 0;
function nextLineKey() { return `line-${++lineKeyCounter}`; }

export default function RecipeInterviewPage() {
  const router = useRouter();
  const session = useSession();
  const [step, setStep] = useState<Step>("Name");
  const [saving, setSaving] = useState(false);

  // Step 1: Name
  const [recipeName, setRecipeName] = useState("");
  const [yieldServings, setYieldServings] = useState("1");
  const [assistantNotes, setAssistantNotes] = useState("");
  const [assistantLoading, setAssistantLoading] = useState(false);
  const [assistantFeedback, setAssistantFeedback] = useState<{
    missingIngredients: string[];
    notes: string[];
  } | null>(null);

  // Step 2: Ingredients
  const [ingredients, setIngredients] = useState<IngredientOption[]>([]);
  const [lines, setLines] = useState<RecipeLine[]>([
    { key: nextLineKey(), ingredientId: "", name: "", quantityEP: "", unit: "" },
  ]);

  // Load ingredients list
  useEffect(() => {
    if (session.isPending || !session.data) return;
    let cancelled = false;
    fetch("/api/ingredients")
      .then((r) => r.json())
      .then((data: { id: string; name: string; baseUnit: string }[]) => {
        if (!cancelled && Array.isArray(data)) setIngredients(data);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [session.isPending, session.data]);

  function addLine() {
    setLines((prev) => [...prev, { key: nextLineKey(), ingredientId: "", name: "", quantityEP: "", unit: "" }]);
  }

  function removeLine(idx: number) {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  function updateLine(idx: number, field: keyof RecipeLine, value: string) {
    setLines((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: value };
      // Auto-fill unit when ingredient is selected
      if (field === "ingredientId") {
        const ing = ingredients.find((i) => i.id === value);
        if (ing) {
          next[idx].name = ing.name;
          next[idx].unit = ing.baseUnit;
        }
      }
      return next;
    });
  }

  const validLines = lines.filter((l) => l.ingredientId && parseFloat(l.quantityEP) > 0);
  const canProceed =
    step === "Name" ? recipeName.trim().length > 0 :
    step === "Ingredients" ? validLines.length > 0 :
    true;

  function next() {
    const idx = STEPS.indexOf(step);
    if (idx < STEPS.length - 1) setStep(STEPS[idx + 1]);
  }

  function back() {
    const idx = STEPS.indexOf(step);
    if (idx > 0) setStep(STEPS[idx - 1]);
  }

  async function handleGenerateDraft() {
    if (assistantNotes.trim().length < 10) {
      toast.error("Add a little more kitchen context first");
      return;
    }

    if (ingredients.length === 0) {
      toast.error("Ingredients are still loading");
      return;
    }

    setAssistantLoading(true);
    try {
      const response = await fetch("/api/recipes/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: assistantNotes }),
      });

      const data = (await response.json()) as {
        draft?: RecipeAssistantDraft;
        error?: string;
      };

      if (!response.ok || !data.draft) {
        throw new Error(data.error ?? "Failed to generate recipe draft");
      }

      const draft = data.draft;
      setRecipeName(draft.name);
      setYieldServings(String(draft.yieldServings));
      setAssistantFeedback({
        missingIngredients: draft.missingIngredients,
        notes: draft.notes,
      });
      setLines(
        draft.ingredients.length > 0
          ? draft.ingredients.map((item) => {
              const ingredient = ingredients.find((option) => option.id === item.ingredientId);
              return {
                key: nextLineKey(),
                ingredientId: item.ingredientId,
                name: ingredient?.name ?? "",
                quantityEP: String(item.quantityEP),
                unit: ingredient?.baseUnit ?? "",
              };
            })
          : [{ key: nextLineKey(), ingredientId: "", name: "", quantityEP: "", unit: "" }],
      );

      if (draft.ingredients.length > 0) {
        setStep("Ingredients");
      }

      toast.success("Draft applied. Review and adjust before saving.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to generate recipe draft");
    } finally {
      setAssistantLoading(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch("/api/recipes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: recipeName.trim(),
          yieldServings: parseFloat(yieldServings) || 1,
          ingredients: validLines.map((l) => ({
            ingredientId: l.ingredientId,
            quantityEP: parseFloat(l.quantityEP),
          })),
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        toast.error(err.error ?? "Failed to save recipe");
        return;
      }

      toast.success(`Recipe "${recipeName}" created`);
      router.push("/admin/recipes");
    } catch {
      toast.error("Network error");
    } finally {
      setSaving(false);
    }
  }

  const stepIndex = STEPS.indexOf(step);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/admin/recipes">
            <ArrowLeft className="mr-1 size-4" />
            Recipes
          </Link>
        </Button>
        <h1 className="text-2xl font-bold tracking-[-0.025em]">Recipe Builder</h1>
      </div>

      <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
        <CardContent className="flex flex-col gap-5 px-6 py-6">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div className="flex items-start gap-3">
              <div className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <Sparkles className="size-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold">Recipe assistant</h2>
                  <Badge variant="outline">Local AI</Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  Paste rough kitchen notes and the local model will prefill this same form. You still review every line before saving.
                </p>
              </div>
            </div>
            <Button
              onClick={() => void handleGenerateDraft()}
              disabled={assistantLoading || session.isPending || ingredients.length === 0}
            >
              {assistantLoading ? (
                <Loader2 data-icon="inline-start" className="animate-spin" />
              ) : (
                <Sparkles data-icon="inline-start" />
              )}
              Generate draft
            </Button>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="assistant-notes">Kitchen notes</Label>
            <Textarea
              id="assistant-notes"
              rows={5}
              value={assistantNotes}
              onChange={(event) => setAssistantNotes(event.target.value)}
              placeholder="Example: Chicken burrito. Batch makes 8. Per serving: 140 g chicken, 1 tortilla, 80 g rice, 40 g beans, 25 g salsa, 20 g cheese..."
            />
          </div>

          {assistantFeedback ? (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-border/55 bg-background/34 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Missing ingredients
                </p>
                <p className="mt-2 text-sm leading-6 text-foreground">
                  {assistantFeedback.missingIngredients.length > 0
                    ? assistantFeedback.missingIngredients.join(", ")
                    : "None"}
                </p>
              </div>
              <div className="rounded-2xl border border-border/55 bg-background/34 px-4 py-4">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Draft notes
                </p>
                <p className="mt-2 text-sm leading-6 text-foreground">
                  {assistantFeedback.notes.length > 0
                    ? assistantFeedback.notes.join(" ")
                    : "No extra notes."}
                </p>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Progress bar */}
      <div className="flex items-center gap-2">
        {STEPS.map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <div
              className={`flex size-7 items-center justify-center rounded-full text-xs font-semibold ${
                i < stepIndex
                  ? "bg-primary text-primary-foreground"
                  : i === stepIndex
                    ? "border-2 border-primary text-primary"
                    : "border border-border text-muted-foreground"
              }`}
            >
              {i < stepIndex ? <CheckCircle2 className="size-4" /> : i + 1}
            </div>
            <span className={`text-sm ${i === stepIndex ? "font-medium" : "text-muted-foreground"}`}>
              {s}
            </span>
            {i < STEPS.length - 1 && <div className="h-px w-8 bg-border" />}
          </div>
        ))}
      </div>

      {/* Step 1: Name */}
      {step === "Name" && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex flex-col gap-5 px-6 py-6">
            <div className="flex items-center gap-3">
              <div className="flex size-10 items-center justify-center rounded-2xl bg-background/55 text-primary">
                <ChefHat className="size-4" />
              </div>
              <div>
                <h2 className="text-base font-semibold">What dish are we building?</h2>
                <p className="text-sm text-muted-foreground">
                  Just the name and how many servings one batch makes.
                </p>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="recipe-name">Dish name</Label>
                <Input
                  id="recipe-name"
                  value={recipeName}
                  onChange={(e) => setRecipeName(e.target.value)}
                  placeholder="e.g. Chicken Burrito"
                  autoFocus
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="yield">Servings per batch</Label>
                <Input
                  id="yield"
                  type="number"
                  min={1}
                  value={yieldServings}
                  onChange={(e) => setYieldServings(e.target.value)}
                  placeholder="1"
                />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Ingredients */}
      {step === "Ingredients" && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex flex-col gap-5 px-6 py-6">
            <div>
              <h2 className="text-base font-semibold">What goes into {recipeName}?</h2>
              <p className="text-sm text-muted-foreground">
                Pick each ingredient and how much per serving. Don&apos;t worry about being exact — a rough estimate is enough.
              </p>
            </div>

            <div className="flex flex-col gap-3">
              {lines.map((line, idx) => (
                <div key={line.key} className="flex items-end gap-2">
                  <div className="flex-1">
                    {idx === 0 && <Label className="mb-1.5 block text-xs">Ingredient</Label>}
                    <Select
                      value={line.ingredientId || undefined}
                      onValueChange={(v) => updateLine(idx, "ingredientId", v)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select ingredient" />
                      </SelectTrigger>
                      <SelectContent>
                        {ingredients.map((ing) => (
                          <SelectItem key={ing.id} value={ing.id}>
                            {ing.name} ({ing.baseUnit})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="w-28">
                    {idx === 0 && <Label className="mb-1.5 block text-xs">Qty per serving</Label>}
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="e.g. 0.15"
                      value={line.quantityEP}
                      onChange={(e) => updateLine(idx, "quantityEP", e.target.value)}
                    />
                  </div>
                  <div className="w-16 text-center text-xs text-muted-foreground pb-2.5">
                    {line.unit || "—"}
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => removeLine(idx)}
                    disabled={lines.length <= 1}
                    className="shrink-0"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
            </div>

            <Button variant="outline" size="sm" onClick={addLine} className="self-start">
              <Plus className="mr-1 size-4" />
              Add ingredient
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Review */}
      {step === "Review" && (
        <Card className="rounded-xl border border-border/70 bg-secondary/50 shadow-none">
          <CardContent className="flex flex-col gap-5 px-6 py-6">
            <div>
              <h2 className="text-base font-semibold">Review: {recipeName}</h2>
              <p className="text-sm text-muted-foreground">
                {validLines.length} ingredient{validLines.length !== 1 ? "s" : ""}, {yieldServings} serving{yieldServings !== "1" ? "s" : ""} per batch.
              </p>
            </div>

            <div className="overflow-x-auto">
              <Table className="w-full text-sm">
                <TableHeader>
                  <TableRow className="border-b border-border/60 text-left text-xs text-muted-foreground">
                    <TableHead className="pb-2 pr-4">Ingredient</TableHead>
                    <TableHead className="pb-2 pr-4 text-right">Qty per serving</TableHead>
                    <TableHead className="pb-2">Unit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {validLines.map((l, i) => (
                    <TableRow key={i} className="border-b border-border/30">
                      <TableCell className="py-2 pr-4 font-medium">{l.name}</TableCell>
                      <TableCell className="py-2 pr-4 text-right tabular-nums">{l.quantityEP}</TableCell>
                      <TableCell className="py-2">{l.unit}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Navigation */}
      <div className="flex justify-between">
        <Button variant="outline" onClick={back} disabled={stepIndex === 0}>
          <ArrowLeft className="mr-1 size-4" />
          Back
        </Button>

        {step === "Review" ? (
          <Button onClick={handleSave} disabled={saving}>
            {saving ? (
              <Loader2 className="mr-1 size-4 animate-spin" />
            ) : (
              <CheckCircle2 className="mr-1 size-4" />
            )}
            Save Recipe
          </Button>
        ) : (
          <Button onClick={next} disabled={!canProceed}>
            Next
            <ArrowRight className="ml-1 size-4" />
          </Button>
        )}
      </div>
    </div>
  );
}
