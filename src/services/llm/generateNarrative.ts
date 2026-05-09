// src/services/llm/generateNarrative.ts
// Kitchen CFO AI-v2 — Narrative Router
// Reads NARRATIVE_MODE env var (default: "deterministic").
// "claude" and "ollama" modes attempt their provider and fall back to
// deterministic on any error.
// Claude activation requires gates G1-G5 in TODO.md.

import type { WeeklyMetricsJSON } from "@/domain/types";
import {
  generateOwnerNarrative,
  generateChefNarrative,
} from "./generateNarrative.deterministic";

export type NarrativeMode = "deterministic" | "claude" | "ollama";

export interface NarrativeContext {
  priorMetrics?: WeeklyMetricsJSON | null;
  priorWeeks?: WeeklyMetricsJSON[];
}

export interface NarrativeOptions {
  mode?: NarrativeMode;
}

export function parseNarrativeMode(value?: string | null): NarrativeMode | null {
  if (value === "deterministic" || value === "claude" || value === "ollama") {
    return value;
  }
  return null;
}

export function getDefaultNarrativeMode(): NarrativeMode {
  if (process.env.OLLAMA_MODEL || process.env.OLLAMA_BASE_URL) {
    return "ollama";
  }
  return "deterministic";
}

export function resolveNarrativeMode(value?: string | null): NarrativeMode {
  return parseNarrativeMode(value) ?? getDefaultNarrativeMode();
}

export async function generateNarrative(
  metrics: WeeklyMetricsJSON,
  type: "owner" | "chef",
  ctx?: NarrativeContext,
  options?: NarrativeOptions,
): Promise<string> {
  const mode = resolveNarrativeMode(options?.mode ?? process.env.NARRATIVE_MODE);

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

  if (mode === "ollama") {
    try {
      const { generateNarrativeOllama } = await import(
        "./generateNarrative.ollama"
      );
      return await generateNarrativeOllama(metrics, type, ctx?.priorMetrics, ctx?.priorWeeks);
    } catch (err) {
      console.error("[narrative] Ollama API error, falling back to deterministic:", err);
    }
  }

  return type === "owner"
    ? generateOwnerNarrative(metrics, ctx?.priorMetrics, ctx?.priorWeeks)
    : generateChefNarrative(metrics, ctx?.priorMetrics, ctx?.priorWeeks);
}
