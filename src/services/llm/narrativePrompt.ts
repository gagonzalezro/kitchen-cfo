import type { WeeklyMetricsJSON } from "@/domain/types";
import {
  OWNER_SYSTEM_PROMPT,
  OWNER_USER_PROMPT,
  CHEF_SYSTEM_PROMPT,
  CHEF_USER_PROMPT,
} from "./prompts";
import {
  buildNarrativeHistoryPayload,
  buildNarrativeMetricsPayload,
} from "./narrativePayload";

type NarrativeType = "owner" | "chef";

export interface NarrativePromptPair {
  system: string;
  user: string;
}

export function buildNarrativePromptPair(
  type: NarrativeType,
  metrics: WeeklyMetricsJSON,
  priorMetrics?: WeeklyMetricsJSON | null,
  priorWeeks?: WeeklyMetricsJSON[],
): NarrativePromptPair {
  const currentJson = JSON.stringify(buildNarrativeMetricsPayload(metrics), null, 2);
  const priorJson = priorMetrics
    ? JSON.stringify(buildNarrativeMetricsPayload(priorMetrics), null, 2)
    : undefined;
  const priorWeeksPayload = buildNarrativeHistoryPayload(priorWeeks);
  const priorWeeksJson = priorWeeksPayload
    ? JSON.stringify(priorWeeksPayload, null, 2)
    : undefined;

  if (type === "owner") {
    return {
      system: OWNER_SYSTEM_PROMPT,
      user: OWNER_USER_PROMPT(currentJson, priorJson, priorWeeksJson),
    };
  }

  return {
    system: CHEF_SYSTEM_PROMPT,
    user: CHEF_USER_PROMPT(currentJson, priorJson, priorWeeksJson),
  };
}
