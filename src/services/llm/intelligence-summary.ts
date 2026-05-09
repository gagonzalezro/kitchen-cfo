import type {
  ActionMemorySnapshot,
  HqOverviewResult,
  IngredientIntelligenceResult,
  SupplierScorecardResult,
} from "@/services/intelligence/types";
import { generateLocalModelText } from "@/services/llm/local-model";

export type IntelligenceSummaryView = "ingredients" | "suppliers" | "memory";

function buildIngredientSummaryPayload(data: IngredientIntelligenceResult) {
  return {
    generatedAt: data.generatedAt,
    weeks: data.weeks,
    summary: data.summary,
    topRows: data.rows.slice(0, 6).map((row) => ({
      ingredientName: row.ingredientName,
      weeksFlagged: row.weeksFlagged,
      totalLeakageAud: row.totalLeakageAud,
      dominantSignal: row.dominantSignal,
      trend: row.trend,
      lastSeenWeek: row.lastSeenWeek,
      memoryStatus: row.memory?.status ?? null,
    })),
  };
}

function buildSupplierSummaryPayload(data: SupplierScorecardResult) {
  return {
    generatedAt: data.generatedAt,
    weeks: data.weeks,
    summary: data.summary,
    topRows: data.rows.slice(0, 6).map((row) => ({
      supplierName: row.supplierName,
      totalSpendAud: row.totalSpendAud,
      spendSharePct: row.spendSharePct,
      averageAbsPriceChangePct: row.averageAbsPriceChangePct,
      healthScore: row.healthScore,
      risk: row.risk,
      lastInvoiceDate: row.lastInvoiceDate,
      memoryStatus: row.memory?.status ?? null,
    })),
  };
}

function buildMemorySummaryPayload(rows: ActionMemorySnapshot[], weeks: number) {
  return {
    weeks,
    counts: {
      total: rows.length,
      watch: rows.filter((row) => row.status === "WATCH").length,
      accepted: rows.filter((row) => row.status === "ACCEPTED").length,
      resolved: rows.filter((row) => row.status === "RESOLVED").length,
      falsePositive: rows.filter((row) => row.status === "FALSE_POSITIVE").length,
    },
    recentRows: rows.slice(0, 8).map((row) => ({
      title: row.title,
      entityName: row.entityName,
      status: row.status,
      impactAud: row.impactAud,
      occurrences: row.occurrences,
      lastSeenWeek: row.lastSeenWeek,
      updatedAt: row.updatedAt,
    })),
  };
}

const SUMMARY_SYSTEM_PROMPT = `You write short operational summaries for restaurant operators.

Rules:
- Use only the provided JSON.
- Maximum 140 words.
- Be concrete and commercially useful.
- Use 3 short paragraphs separated by blank lines:
  1. "What matters now:"
  2. "Why it matters:"
  3. "Next move:"
- Mention exact numbers where they matter.
- Do not invent causes beyond the data.`;

export async function generateIntelligenceSummary(input: {
  view: IntelligenceSummaryView;
  weeks: number;
  ingredientData?: IngredientIntelligenceResult | null;
  supplierData?: SupplierScorecardResult | null;
  memories?: ActionMemorySnapshot[];
}): Promise<string> {
  const payload =
    input.view === "suppliers"
      ? buildSupplierSummaryPayload(input.supplierData!)
      : input.view === "memory"
        ? buildMemorySummaryPayload(input.memories ?? [], input.weeks)
        : buildIngredientSummaryPayload(input.ingredientData!);

  return generateLocalModelText({
    label: `intelligence-summary-${input.view}`,
    system: SUMMARY_SYSTEM_PROMPT,
    prompt: `Summarize this restaurant intelligence view for an operator.

VIEW:
${input.view}

DATA:
${JSON.stringify(payload, null, 2)}`,
    maxTokens: 220,
    temperature: 0.1,
  });
}

function buildHqSummaryPayload(data: HqOverviewResult) {
  return {
    generatedAt: data.generatedAt,
    weeks: data.weeks,
    summary: data.summary,
    locations: data.locations.slice(0, 8).map((row) => ({
      name: row.name,
      latestWeekStart: row.latestWeekStart,
      status: row.status,
      dataConfidence: row.dataConfidence,
      salesTotal: row.salesTotal,
      foodCostRealPct: row.foodCostRealPct,
      varianceAud: row.varianceAud,
      potentialSavingsAud: row.potentialSavingsAud,
    })),
    recurringIngredients: data.recurringIngredients.slice(0, 8),
  };
}

export async function generateHqSummary(data: HqOverviewResult): Promise<string> {
  return generateLocalModelText({
    label: "hq-summary",
    system: SUMMARY_SYSTEM_PROMPT,
    prompt: `Summarize this HQ overview for a multi-location operator.

DATA:
${JSON.stringify(buildHqSummaryPayload(data), null, 2)}`,
    maxTokens: 220,
    temperature: 0.1,
  });
}
