// src/services/llm/generateNarrative.claude.ts
// Kitchen CFO AI-v2 — Claude API Narrative (Post-Pilot Only)
// D3: claude-3-5-haiku-latest (NOT Sonnet — 10x cheaper for pilot→scale)
// D5: max_tokens 400, temperature 0.2
// Throws on failure — router catches and falls back to deterministic.
// DO NOT activate until gates G1-G5 in TODO.md are all met.

import Anthropic from "@anthropic-ai/sdk";
import {
  OWNER_SYSTEM_PROMPT,
  OWNER_USER_PROMPT,
  CHEF_SYSTEM_PROMPT,
  CHEF_USER_PROMPT,
} from "./prompts";
import type { WeeklyMetricsJSON } from "@/domain/types";

export async function generateNarrativeClaude(
  metrics: WeeklyMetricsJSON,
  type: "owner" | "chef",
  priorMetrics?: WeeklyMetricsJSON | null,
  priorWeeks?: WeeklyMetricsJSON[],
): Promise<string> {
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY! });

  const currentJson = JSON.stringify(metrics, null, 2);
  const priorJson = priorMetrics ? JSON.stringify(priorMetrics, null, 2) : undefined;
  const priorWeeksJson = priorWeeks && priorWeeks.length > 0
    ? JSON.stringify(priorWeeks.map((w) => ({
        weekStart: w.weekStart,
        foodCostRealPct: w.foodCostRealPct,
        salesTotal: w.salesTotal,
        varianceAud: w.varianceAud,
      })))
    : undefined;

  const sys = type === "owner" ? OWNER_SYSTEM_PROMPT : CHEF_SYSTEM_PROMPT;
  const usr =
    type === "owner"
      ? OWNER_USER_PROMPT(currentJson, priorJson, priorWeeksJson)
      : CHEF_USER_PROMPT(currentJson, priorJson, priorWeeksJson);

  const response = await client.messages.create({
    model: "claude-3-5-haiku-latest",
    max_tokens: 700,
    temperature: 0.2,
    system: sys,
    messages: [{ role: "user", content: usr }],
  });

  const block = response.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") {
    throw new Error("Claude API returned no text content");
  }
  return block.text;
}
