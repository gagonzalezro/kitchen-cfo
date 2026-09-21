// src/domain/chef-actions/buildChefActions.ts
// Kitchen CFO AI-v2 — Chef Control Loop: structured checklist builder
//
// Converts the engine's `suggestedChefActions: string[]` into actionable
// checklist inputs with owner + evidence. Pure function: no Prisma, no I/O.
// Money is copied, never computed — impactAud mirrors engine numbers.
//
// The mutable control-loop layer (ChefAction rows) sits on top of the
// immutable metricsJson. Regeneration is idempotent via stable actionKey.

import type { WasteAlert, WeeklyMetricsJSON } from "@/domain/types";

export type ChefActionOwner = "KITCHEN" | "OWNER" | "SHARED";

export interface BuiltChefAction {
  /** Stable idempotency key: hash of the normalized title. */
  actionKey: string;
  title: string;
  detail: string | null;
  ingredientId: string | null;
  ingredientName: string | null;
  owner: ChefActionOwner;
  /** Engine-estimated weekly exposure (AUD), copied from metrics. */
  impactAud: number;
}

type ActionSource = Pick<
  WeeklyMetricsJSON,
  "suggestedChefActions" | "ingredientBreakdown" | "purchaseExcessFlags" | "topMarginDrops"
> & { wasteFlags?: WasteAlert[] };

/** Max checklist items per report — mirrors the engine's max-3 actions. */
export const MAX_CHEF_ACTIONS = 3;

/**
 * Extracts the ingredient name from an engine action string.
 * Patterns: "Check X prep…", "Review X supplier…", "Verify … using X …".
 * Returns null when no ingredient can be identified.
 */
export function extractActionIngredient(action: string): string | null {
  const match = action.match(
    /(?:Check |Review |Verify .+ using )([A-Z][A-Za-z\s&'-]+?)(?:\s+(?:prep|supplier|ordering))/i,
  );
  const name = match?.[1]?.trim() ?? "";
  return name.length > 0 ? name : null;
}

/** Normalizes a title for stable keying (strips REPEAT escalation wrappers). */
export function normalizeActionTitle(title: string): string {
  return title
    .replace(/^repeat:\s*/i, "")
    .replace(/\s*[—–-]\s*issue persisted.*$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Tiny stable hash (djb2, hex) — no node:crypto so domain stays portable. */
export function actionKeyForTitle(title: string): string {
  const normalized = normalizeActionTitle(title);
  let hash = 5381;
  for (let i = 0; i < normalized.length; i++) {
    hash = ((hash << 5) + hash + normalized.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** Infers who owns the action from its wording. */
export function inferActionOwner(title: string): ChefActionOwner {
  if (/supplier|pricing|renegotiat/i.test(title)) return "SHARED";
  if (/order/i.test(title)) return "SHARED";
  return "KITCHEN";
}

export function buildChefActions(metrics: ActionSource): BuiltChefAction[] {
  const seen = new Set<string>();
  const built: BuiltChefAction[] = [];

  for (const raw of metrics.suggestedChefActions ?? []) {
    if (built.length >= MAX_CHEF_ACTIONS) break;
    const title = raw.trim();
    if (!title) continue;

    const actionKey = actionKeyForTitle(title);
    if (seen.has(actionKey)) continue;
    seen.add(actionKey);

    const ingredientName = extractActionIngredient(title);
    const breakdown = ingredientName
      ? metrics.ingredientBreakdown.find(
          (ib) => ib.ingredientName.toLowerCase() === ingredientName.toLowerCase(),
        )
      : undefined;

    // Evidence detail: prefer variance, fall back to actual spend.
    let detail: string | null = null;
    let impactAud = 0;
    if (breakdown) {
      impactAud = Math.abs(breakdown.varianceAud) > 0 ? Math.abs(breakdown.varianceAud) : breakdown.costActualAud;
      detail =
        Math.abs(breakdown.varianceAud) > 0
          ? `Variance $${Math.abs(breakdown.varianceAud).toFixed(0)} this week`
          : `Spend $${breakdown.costActualAud.toFixed(0)} this week`;
    } else if (ingredientName) {
      const excessFlags = metrics.purchaseExcessFlags ?? [];
      const waste = excessFlags.find(
        (w) => w.ingredientName.toLowerCase() === ingredientName.toLowerCase(),
      ) ?? (metrics.wasteFlags ?? []).find(
        (w) => w.ingredientName.toLowerCase() === ingredientName.toLowerCase(),
      );
      const drop = metrics.topMarginDrops.find(
        (d) => d.ingredientName.toLowerCase() === ingredientName.toLowerCase(),
      );
      if (waste) {
        const estAud = "estimatedExcessAud" in waste
          ? (waste as { estimatedExcessAud: number }).estimatedExcessAud
          : ((waste as { estimatedWasteAud?: number }).estimatedWasteAud ?? 0);
        impactAud = estAud;
        detail = `Est. purchase excess $${estAud.toFixed(0)} this week (not confirmed waste)`;
      } else if (drop) {
        impactAud = drop.weeklyImpactAud;
        detail = `Margin impact $${drop.weeklyImpactAud.toFixed(0)}/wk`;
      }
    }

    built.push({
      actionKey,
      title,
      detail,
      ingredientId: breakdown?.ingredientId ?? null,
      ingredientName,
      owner: inferActionOwner(title),
      impactAud: Math.round(impactAud * 100) / 100,
    });
  }

  return built;
}
