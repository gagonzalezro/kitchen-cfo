"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, ChefHat, FlaskConical, Save } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Skeleton } from "@/components/ui/skeleton";
import { formatAud, formatPct } from "@/lib/format";
import type { WeeklyMetricsJSON } from "@/domain/types";

type OnboardingDraft = {
  step: number;
  restaurantName: string;
  targetPct: string;
  criticalIngredientName: string;
  baseUnit: "KG" | "G" | "L" | "ML" | "EACH";
  yieldPct: string;
  basePrice: string;
  portionQty: string;
  mappingStatus: "not_started" | "minimum_ready" | "ready";
};

type RestaurantPayload = {
  name: string;
  foodCostTargetPct: number;
  onboardingState?: OnboardingDraft | null;
};

const DEFAULT_DRAFT: OnboardingDraft = {
  step: 0,
  restaurantName: "",
  targetPct: "29",
  criticalIngredientName: "",
  baseUnit: "KG",
  yieldPct: "80",
  basePrice: "0",
  portionQty: "0.1",
  mappingStatus: "not_started",
};

const STEPS = [
  {
    title: "Restaurant setup",
    description: "Confirm the operating target and the first restaurant profile fields.",
    fields: ["restaurantName", "targetPct"] as const,
  },
  {
    title: "Critical ingredient",
    description: "Pick the first ingredient that will anchor your initial cost model.",
    fields: ["criticalIngredientName", "baseUnit"] as const,
  },
  {
    title: "Yield baseline",
    description: "Set the default usable yield for that ingredient.",
    fields: ["yieldPct"] as const,
  },
  {
    title: "Base price",
    description: "Enter a defensible base unit price for the same ingredient.",
    fields: ["basePrice"] as const,
  },
  {
    title: "Minimal recipe mapping",
    description: "Define the first portion baseline and whether the minimum mapping exists.",
    fields: ["portionQty", "mappingStatus"] as const,
  },
];

function isStepComplete(stepIndex: number, draft: OnboardingDraft) {
  switch (stepIndex) {
    case 0:
      return draft.restaurantName.trim().length > 0 && Number(draft.targetPct) > 0;
    case 1:
      return draft.criticalIngredientName.trim().length > 0 && Boolean(draft.baseUnit);
    case 2:
      return Number(draft.yieldPct) > 0;
    case 3:
      return Number(draft.basePrice) >= 0;
    case 4:
      return Number(draft.portionQty) > 0 && draft.mappingStatus !== "not_started";
    default:
      return false;
  }
}

function buildValidationMessages(draft: OnboardingDraft) {
  const messages: string[] = [];

  if (draft.criticalIngredientName.trim().length === 0) {
    messages.push("Add at least one critical ingredient to anchor the first report.");
  }
  if (Number(draft.yieldPct) <= 0 || Number(draft.yieldPct) > 100) {
    messages.push("Yield must be between 1% and 100%.");
  }
  if (Number(draft.basePrice) < 0) {
    messages.push("Base price cannot be negative.");
  }
  if (draft.mappingStatus === "not_started") {
    messages.push("Mark the minimal recipe or mapping as ready before treating the preview as usable.");
  }

  return messages;
}

export default function OnboardingPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<OnboardingDraft>(DEFAULT_DRAFT);
  const [preview, setPreview] = useState<WeeklyMetricsJSON | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [restaurantResponse, reportsResponse] = await Promise.all([
          fetch("/api/restaurant"),
          fetch("/api/reports?limit=1"),
        ]);

        const reports = reportsResponse.ok ? await reportsResponse.json() : [];
        if (!cancelled && Array.isArray(reports) && reports.length > 0) {
          router.replace("/admin");
          return;
        }

        const data = (await restaurantResponse.json()) as RestaurantPayload;
        if (cancelled) return;
        setDraft({
          ...DEFAULT_DRAFT,
          restaurantName: data.onboardingState?.restaurantName ?? data.name ?? "",
          targetPct: String(data.onboardingState?.targetPct ?? data.foodCostTargetPct ?? 29),
          criticalIngredientName: data.onboardingState?.criticalIngredientName ?? "",
          baseUnit: data.onboardingState?.baseUnit ?? "KG",
          yieldPct: data.onboardingState?.yieldPct ?? "80",
          basePrice: data.onboardingState?.basePrice ?? "0",
          portionQty: data.onboardingState?.portionQty ?? "0.1",
          mappingStatus: data.onboardingState?.mappingStatus ?? "not_started",
          step: data.onboardingState?.step ?? 0,
        });
      } catch {
        if (!cancelled) {
          toast.error("Failed to load onboarding state");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [router]);

  const validationMessages = useMemo(() => buildValidationMessages(draft), [draft]);
  const completedSteps = STEPS.filter((_, index) => isStepComplete(index, draft)).length;
  const currentStep = STEPS[draft.step] ?? STEPS[0];

  const canPreview =
    draft.restaurantName.trim().length > 0 &&
    draft.criticalIngredientName.trim().length > 0 &&
    Number(draft.targetPct) > 0 &&
    Number(draft.yieldPct) > 0 &&
    Number(draft.basePrice) >= 0 &&
    Number(draft.portionQty) > 0;

  useEffect(() => {
    if (!canPreview) {
      setPreview(null);
      return;
    }

    let cancelled = false;
    setPreviewLoading(true);

    fetch("/api/onboarding/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantName: draft.restaurantName,
        targetPct: Number(draft.targetPct),
        weeklyRevenue: 3500,
        criticalIngredientName: draft.criticalIngredientName,
        baseUnit: draft.baseUnit,
        yieldPct: Number(draft.yieldPct),
        basePrice: Number(draft.basePrice),
        portionQty: Number(draft.portionQty),
      }),
    })
      .then((response) => response.json())
      .then((data) => {
        if (!cancelled) {
          setPreview(data);
        }
      })
      .catch(() => {
        if (!cancelled) setPreview(null);
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [canPreview, draft]);

  async function saveDraft(nextDraft: OnboardingDraft) {
    setSaving(true);
    try {
      const response = await fetch("/api/restaurant", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: nextDraft.restaurantName.trim() || "ProfitLens Restaurant",
          foodCostTargetPct: Number(nextDraft.targetPct),
          onboardingState: nextDraft,
        }),
      });

      if (!response.ok) {
        toast.error("Failed to save onboarding progress");
        return false;
      }

      toast.success("Onboarding progress saved");
      return true;
    } catch {
      toast.error("Failed to save onboarding progress");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleStepChange(direction: "next" | "prev") {
    const nextStep =
      direction === "next"
        ? Math.min(STEPS.length - 1, draft.step + 1)
        : Math.max(0, draft.step - 1);

    const nextDraft = { ...draft, step: nextStep };
    setDraft(nextDraft);
    await saveDraft(nextDraft);
  }

  function updateDraft<K extends keyof OnboardingDraft>(key: K, value: OnboardingDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <div className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <ChefHat className="size-5" />
            </div>
            <Badge variant="secondary">{completedSteps}/{STEPS.length} complete</Badge>
          </div>
          <h1 className="text-2xl font-bold tracking-[-0.03em]">Guided onboarding</h1>
          <p className="text-sm text-muted-foreground">
            Build the first defensible baseline, save every step, and preview the engine before generating a real report.
          </p>
        </div>
        <Button variant="outline" onClick={() => void saveDraft(draft)} disabled={saving}>
          <Save data-icon="inline-start" />
          {saving ? "Saving..." : "Save progress"}
        </Button>
      </div>

      <div className="h-2 overflow-hidden rounded-full bg-secondary">
        <div
          className="h-full rounded-full bg-primary transition-all duration-300"
          style={{ width: `${(completedSteps / STEPS.length) * 100}%` }}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)_22rem]">
        <Card className="border-border/60 bg-secondary/35 shadow-none">
          <CardHeader>
            <CardTitle className="text-base">Steps</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {STEPS.map((step, index) => (
              <button
                key={step.title}
                type="button"
                onClick={() => updateDraft("step", index)}
                className={`rounded-2xl border px-4 py-3 text-left ${index === draft.step ? "border-primary bg-background" : "border-border/45 bg-background/50"}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">{step.title}</span>
                  {isStepComplete(index, draft) ? <CheckCircle2 className="size-4 text-emerald-500" /> : null}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{step.description}</p>
              </button>
            ))}
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-background/70 shadow-none">
          <CardHeader className="gap-2">
            <CardTitle className="text-base">{currentStep.title}</CardTitle>
            <p className="text-sm text-muted-foreground">{currentStep.description}</p>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {draft.step === 0 ? (
              <>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="restaurantName">Restaurant name</Label>
                  <Input id="restaurantName" value={draft.restaurantName} onChange={(event) => updateDraft("restaurantName", event.target.value)} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="targetPct">Food cost target %</Label>
                  <Input id="targetPct" type="number" value={draft.targetPct} onChange={(event) => updateDraft("targetPct", event.target.value)} />
                </div>
              </>
            ) : null}

            {draft.step === 1 ? (
              <>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="criticalIngredientName">Critical ingredient</Label>
                  <Input id="criticalIngredientName" value={draft.criticalIngredientName} onChange={(event) => updateDraft("criticalIngredientName", event.target.value)} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="baseUnit">Base unit</Label>
                  <Select value={draft.baseUnit} onValueChange={(value) => updateDraft("baseUnit", value as OnboardingDraft["baseUnit"])}>
                    <SelectTrigger id="baseUnit">
                      <SelectValue placeholder="Select unit" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {["KG", "G", "L", "ML", "EACH"].map((unit) => (
                          <SelectItem key={unit} value={unit}>{unit}</SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </>
            ) : null}

            {draft.step === 2 ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="yieldPct">Default yield %</Label>
                <Input id="yieldPct" type="number" value={draft.yieldPct} onChange={(event) => updateDraft("yieldPct", event.target.value)} />
              </div>
            ) : null}

            {draft.step === 3 ? (
              <div className="flex flex-col gap-2">
                <Label htmlFor="basePrice">Base price per unit (AUD)</Label>
                <Input id="basePrice" type="number" value={draft.basePrice} onChange={(event) => updateDraft("basePrice", event.target.value)} />
              </div>
            ) : null}

            {draft.step === 4 ? (
              <>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="portionQty">Portion quantity per dish</Label>
                  <Input id="portionQty" type="number" value={draft.portionQty} onChange={(event) => updateDraft("portionQty", event.target.value)} />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="mappingStatus">Minimal recipe or mapping</Label>
                  <Select value={draft.mappingStatus} onValueChange={(value) => updateDraft("mappingStatus", value as OnboardingDraft["mappingStatus"])}>
                    <SelectTrigger id="mappingStatus">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="not_started">Not started</SelectItem>
                        <SelectItem value="minimum_ready">Minimum ready</SelectItem>
                        <SelectItem value="ready">Ready</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </>
            ) : null}

            <div className="rounded-2xl border border-border/45 bg-secondary/30 px-4 py-4">
              <p className="text-sm font-medium">Contextual validation</p>
              <div className="mt-2 flex flex-col gap-2 text-sm text-muted-foreground">
                {validationMessages.length > 0 ? (
                  validationMessages.map((message) => <p key={message}>{message}</p>)
                ) : (
                  <p>Current inputs are good enough for a first deterministic preview.</p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <Button variant="outline" onClick={() => void handleStepChange("prev")} disabled={draft.step === 0}>
                <ArrowLeft data-icon="inline-start" />
                Back
              </Button>
              <Button onClick={() => void handleStepChange("next")} disabled={draft.step === STEPS.length - 1}>
                Next
                <ArrowRight data-icon="inline-end" />
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-background/70 shadow-none">
          <CardHeader className="gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <FlaskConical className="size-4" />
              Sandbox preview
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Uses the same deterministic engine path. This does not create a real report.
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {previewLoading ? <Skeleton className="h-40 w-full" /> : null}
            {!previewLoading && preview ? (
              <div className="flex flex-col gap-3 text-sm">
                <div className="rounded-2xl border border-border/45 bg-secondary/30 px-4 py-3">
                  <p className="metric-label">Preview food cost</p>
                  <p className="text-xl font-semibold tracking-[-0.03em]">{formatPct(preview.foodCostRealPct)}</p>
                </div>
                <div className="rounded-2xl border border-border/45 bg-secondary/30 px-4 py-3">
                  <p className="metric-label">Preview variance</p>
                  <p className="text-xl font-semibold tracking-[-0.03em]">{formatAud(preview.varianceAud)}</p>
                </div>
                <div className="rounded-2xl border border-border/45 bg-secondary/30 px-4 py-3">
                  <p className="metric-label">Recoverable margin</p>
                  <p className="text-xl font-semibold tracking-[-0.03em]">{formatAud(preview.recoverableMarginAud ?? preview.potentialSavingsAud)}</p>
                </div>
                <div className="rounded-2xl border border-border/45 bg-secondary/30 px-4 py-3">
                  <p className="metric-label">Healthcheck</p>
                  <p className="text-sm text-muted-foreground">
                    {preview.healthcheck?.[0]?.detail ?? "No structural health alerts in the preview."}
                  </p>
                </div>
              </div>
            ) : null}

            {!previewLoading && !preview ? (
              <div className="rounded-2xl border border-dashed border-border/60 px-4 py-5 text-sm text-muted-foreground">
                Complete the core fields to unlock a real-time sandbox preview.
              </div>
            ) : null}

            <Button variant="outline" asChild>
              <Link href="/admin/reports">Go to weekly reports</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
