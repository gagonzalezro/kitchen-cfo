// src/services/llm/generateNarrative.ollama.ts
// Kitchen CFO AI-v2 — Ollama Narrative Provider
// Uses the local Ollama chat API with Gemma 4 by default.
// Throws on failure — router catches and falls back to deterministic.

import type { WeeklyMetricsJSON } from "@/domain/types";
import {
  cleanLocalModelText,
  generateLocalModelText,
} from "./local-model";
import { buildNarrativePromptPair } from "./narrativePrompt";

type NarrativeType = "owner" | "chef";

export function cleanOllamaNarrative(content: string): string {
  return cleanLocalModelText(content);
}

export async function generateNarrativeOllama(
  metrics: WeeklyMetricsJSON,
  type: NarrativeType,
  priorMetrics?: WeeklyMetricsJSON | null,
  priorWeeks?: WeeklyMetricsJSON[],
): Promise<string> {
  const prompt = buildNarrativePromptPair(type, metrics, priorMetrics, priorWeeks);
  return generateLocalModelText({
    label: `narrative-${type}`,
    system: prompt.system,
    prompt: prompt.user,
    maxTokens: type === "owner" ? 220 : 200,
    temperature: 0.2,
  });
}
