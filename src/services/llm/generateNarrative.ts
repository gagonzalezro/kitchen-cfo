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

export async function generateNarrative(
  metrics: WeeklyMetricsJSON,
  type: "owner" | "chef"
): Promise<string> {
  const mode = process.env.NARRATIVE_MODE ?? "deterministic";

  if (mode === "claude") {
    try {
      const { generateNarrativeClaude } = await import(
        "./generateNarrative.claude"
      );
      return await generateNarrativeClaude(metrics, type);
    } catch {
      // Non-fatal: fall through to deterministic
    }
  }

  return type === "owner"
    ? generateOwnerNarrative(metrics)
    : generateChefNarrative(metrics);
}
