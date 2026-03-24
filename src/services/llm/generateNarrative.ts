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

export async function generateNarrative(
  metrics: WeeklyMetricsJSON,
  type: "owner" | "chef",
  ctx?: NarrativeContext,
): Promise<string> {
  const mode = process.env.NARRATIVE_MODE ?? "deterministic";

  if (mode === "claude") {
    try {
      const { generateNarrativeClaude } = await import(
        "./generateNarrative.claude"
      );
      return await generateNarrativeClaude(metrics, type, ctx?.priorMetrics, ctx?.priorWeeks);
    } catch (err) {
      // Auth/config errors should be logged — silent degradation hides broken deploys
      const errName = err instanceof Error ? err.constructor.name : "";
      if (errName === "AuthenticationError" || errName === "PermissionDeniedError") {
        console.error(`Claude API ${errName} — check ANTHROPIC_API_KEY:`, err);
      }
      // Non-fatal: fall through to deterministic
    }
  }

  return type === "owner"
    ? generateOwnerNarrative(metrics, ctx?.priorMetrics, ctx?.priorWeeks)
    : generateChefNarrative(metrics, ctx?.priorMetrics, ctx?.priorWeeks);
}
