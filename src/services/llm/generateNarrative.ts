// src/services/llm/generateNarrative.ts
// Kitchen CFO AI-v2 — Claude API Narrative Generator
// Model: claude-sonnet-4-5-20250929 (FROZEN decision D4)
// Claude failure is NON-FATAL. Caller must handle the error.

import Anthropic from "@anthropic-ai/sdk";
import {
  OWNER_SYSTEM_PROMPT,
  OWNER_USER_PROMPT,
  CHEF_SYSTEM_PROMPT,
  CHEF_USER_PROMPT,
} from "./prompts";
import type { WeeklyMetricsJSON } from "@/domain/types";

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY!,
});

export async function generateNarrative(
  metrics: WeeklyMetricsJSON,
  type: "owner" | "chef"
): Promise<string> {
  const sys = type === "owner" ? OWNER_SYSTEM_PROMPT : CHEF_SYSTEM_PROMPT;
  const usr =
    type === "owner"
      ? OWNER_USER_PROMPT(JSON.stringify(metrics, null, 2))
      : CHEF_USER_PROMPT(JSON.stringify(metrics, null, 2));

  const response = await client.messages.create({
    model: "claude-sonnet-4-5-20250929",
    max_tokens: 500,
    system: sys,
    messages: [{ role: "user", content: usr }],
  });

  const block = response.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") {
    throw new Error("Claude API returned no text content");
  }
  return block.text;
}
