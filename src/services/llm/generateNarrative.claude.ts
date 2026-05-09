// src/services/llm/generateNarrative.claude.ts
// Kitchen CFO AI-v2 — Claude API Narrative (Post-Pilot Only)
// D3: claude-3-5-haiku-latest (NOT Sonnet — 10x cheaper for pilot→scale)
// D5: max_tokens 400, temperature 0.2
// Throws on failure — router catches and falls back to deterministic.
// DO NOT activate until gates G1-G5 in TODO.md are all met.

import Anthropic from "@anthropic-ai/sdk";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { buildNarrativePromptPair } from "./narrativePrompt";

export async function generateNarrativeClaude(
  metrics: WeeklyMetricsJSON,
  type: "owner" | "chef",
  priorMetrics?: WeeklyMetricsJSON | null,
  priorWeeks?: WeeklyMetricsJSON[],
): Promise<string> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });
  const prompt = buildNarrativePromptPair(type, metrics, priorMetrics, priorWeeks);

  const response = await client.messages.create({
    model: "claude-3-5-haiku-latest",
    max_tokens: 700,
    temperature: 0.2,
    system: prompt.system,
    messages: [{ role: "user", content: prompt.user }],
  });

  const block = response.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") {
    throw new Error("Claude API returned no text content");
  }
  return block.text;
}
