// src/services/llm/generateNarrative.ts
// Kitchen CFO AI-v2 — Narrative Router
// Reads NARRATIVE_MODE env var (default: "deterministic").
// "claude" mode attempts Claude API and falls back to deterministic on any error.
// Claude activation requires gates G1-G5 in TODO.md.

import type { WeeklyMetricsJSON } from "@/domain/types";
import {
  generateOwnerNarrative,
  generateChefNarrative,
} from "./generateNarrative.deterministic";

export interface NarrativeContext {
  priorMetrics?: WeeklyMetricsJSON | null;
  priorWeeks?: WeeklyMetricsJSON[];
}

export interface NarrativeOptions {
  mode?: "deterministic" | "claude";
}

export async function generateNarrative(
  metrics: WeeklyMetricsJSON,
  type: "owner" | "chef",
  ctx?: NarrativeContext,
  options?: NarrativeOptions,
): Promise<string> {
  const mode = options?.mode ?? process.env.NARRATIVE_MODE ?? "deterministic";

  if (mode === "claude") {
    try {
      const { generateNarrativeClaude } = await import(
        "./generateNarrative.claude"
      );
      return await generateNarrativeClaude(metrics, type, ctx?.priorMetrics, ctx?.priorWeeks);
    } catch (err) {
      // Log all Claude API errors — silent degradation hides broken deploys
      console.error("[narrative] Claude API error, falling back to deterministic:", err);
      // Non-fatal: fall through to deterministic
    }
  }

  return type === "owner"
    ? generateOwnerNarrative(metrics, ctx?.priorMetrics, ctx?.priorWeeks)
    : generateChefNarrative(metrics, ctx?.priorMetrics, ctx?.priorWeeks);
}
