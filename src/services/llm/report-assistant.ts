import type { Insight } from "@/domain/insights/types";
import { deriveInsights } from "@/domain/insights/derive";
import type { WeeklyMetricsJSON } from "@/domain/types";
import { generateLocalModelText } from "@/services/llm/local-model";
import {
  buildNarrativeHistoryPayload,
  buildNarrativeMetricsPayload,
} from "@/services/llm/narrativePayload";

export interface ReportAssistantInput {
  metrics: WeeklyMetricsJSON;
  question: string;
  priorMetrics?: WeeklyMetricsJSON | null;
  priorWeeks?: WeeklyMetricsJSON[];
  insights?: Insight[];
}

function buildReportAssistantPayload(input: ReportAssistantInput) {
  const insights = (
    input.insights ??
    deriveInsights(
      input.metrics,
      input.priorMetrics ?? null,
      input.priorWeeks ?? [],
    )
  )
    .slice(0, 8)
    .map((insight) => ({
      type: insight.type,
      severity: insight.severity,
      headline: insight.headline,
      explanation: insight.explanation,
      actionable: insight.actionable,
      impactAud: insight.impactAud,
    }));

  const priorWeeksPayload = buildNarrativeHistoryPayload(input.priorWeeks);

  return {
    currentReport: buildNarrativeMetricsPayload(input.metrics),
    keyInsights: insights,
    priorWeek:
      input.priorMetrics ? buildNarrativeMetricsPayload(input.priorMetrics) : null,
    olderWeeks: priorWeeksPayload ?? [],
  };
}

const REPORT_ASSISTANT_SYSTEM_PROMPT = `You answer questions about a restaurant weekly report.

Rules:
- Use only the provided report data.
- Do not invent numbers, trends, suppliers, ingredients, or actions.
- If the answer is not in the data, say that clearly.
- Be direct and concrete.
- Maximum 160 words.
- When relevant, mention the exact number and the exact driver.
- If asked for advice, keep it tied to the evidence in the report only.
- Evidence strength (never overstate):
  - Purchase variance above theoretical is NOT confirmed waste; stock counts are needed.
  - Spend movement alone never proves an action worked; volume and stock effects are unresolved.
  - Attributable benefit exists only when a methodology names it; otherwise say evidence is insufficient.
  - Estimated opportunity, amounts under action, and observed improvement are different things — never sum them into one total.`;

export async function answerReportQuestion(
  input: ReportAssistantInput,
): Promise<string> {
  const payload = buildReportAssistantPayload(input);

  return generateLocalModelText({
    label: "report-qa",
    system: REPORT_ASSISTANT_SYSTEM_PROMPT,
    prompt: `Answer this report question using only the JSON below.

QUESTION:
${input.question.trim()}

REPORT DATA:
${JSON.stringify(payload, null, 2)}`,
    maxTokens: 220,
    temperature: 0.1,
  });
}
