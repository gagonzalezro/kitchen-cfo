import type {
  ActionMemoryKind,
  ActionMemoryStatus,
  InsightRuleMetric,
  InsightRuleScope,
  InsightRuleSeverity,
} from "@prisma/client";

export type IngredientSignalKind =
  | "price_variance"
  | "purchase_anomaly"
  | "usage_drift"
  | "purchase_excess"
  | "prep_loss"
  /** @deprecated legacy snapshots used "waste" for purchase excess */
  | "waste";

export type TrendDirection = "improving" | "stable" | "worsening";

export interface ActionMemorySnapshot {
  id: string;
  kind: ActionMemoryKind;
  memoryKey: string;
  title: string;
  status: ActionMemoryStatus;
  note: string | null;
  impactAud: number;
  occurrences: number;
  entityId: string | null;
  entityName: string;
  firstSeenWeek: string | null;
  lastSeenWeek: string | null;
  updatedAt: string;
}

export interface IngredientTrendPoint {
  weekStart: string;
  totalLeakageAud: number;
  priceAud: number;
  purchaseAud: number;
  usageAud: number;
  wasteAud: number;
  prepLossAud: number;
}

export interface IngredientIntelligenceRow {
  ingredientId: string;
  ingredientName: string;
  weeksFlagged: number;
  priceWeeks: number;
  purchaseWeeks: number;
  usageWeeks: number;
  wasteWeeks: number;
  prepLossWeeks: number;
  occurrences: number;
  totalLeakageAud: number;
  totalPriceAud: number;
  totalPurchaseAud: number;
  totalUsageAud: number;
  totalWasteAud: number;
  totalPrepLossAud: number;
  dominantSignal: IngredientSignalKind | null;
  trend: TrendDirection;
  lastSeenWeek: string | null;
  memory: ActionMemorySnapshot | null;
  series: IngredientTrendPoint[];
}

export interface IngredientIntelligenceSummary {
  trackedIngredients: number;
  recurringIngredients: number;
  memoryTracked: number;
  totalLeakageAud: number;
  wasteLeakageAud: number;
  purchaseLeakageAud: number;
}

export interface IngredientIntelligenceResult {
  generatedAt: string;
  weeks: number;
  summary: IngredientIntelligenceSummary;
  rows: IngredientIntelligenceRow[];
}

export interface SupplierTrendPoint {
  weekStart: string;
  spendAud: number;
}

export interface SupplierScorecardRow {
  supplierId: string;
  supplierName: string;
  leadTimeDays: number;
  totalSpendAud: number;
  spendSharePct: number;
  invoiceCount: number;
  ingredientCount: number;
  averageAbsPriceChangePct: number;
  priceIncreaseCount: number;
  healthScore: number;
  risk: "healthy" | "watch" | "critical";
  lastInvoiceDate: string | null;
  topIngredients: string[];
  memory: ActionMemorySnapshot | null;
  series: SupplierTrendPoint[];
}

export interface SupplierScorecardSummary {
  trackedSuppliers: number;
  highRiskSuppliers: number;
  totalSpendAud: number;
  averageHealthScore: number;
}

export interface SupplierScorecardResult {
  generatedAt: string;
  weeks: number;
  summary: SupplierScorecardSummary;
  rows: SupplierScorecardRow[];
}

export interface HqLocationRow {
  restaurantId: string;
  name: string;
  latestWeekStart: string | null;
  latestWeekEnd: string | null;
  status: string;
  dataConfidence: string | null;
  salesTotal: number;
  foodCostRealPct: number | null;
  varianceAud: number | null;
  potentialSavingsAud: number;
  dciScore: number | null;
}

export interface HqIngredientRow {
  ingredientId: string;
  ingredientName: string;
  branchCount: number;
  totalLeakageAud: number;
  dominantSignal: IngredientSignalKind | null;
  lastSeenWeek: string | null;
}

export interface HqOverviewSummary {
  locations: number;
  reportingLocations: number;
  totalSalesAud: number;
  avgFoodCostRealPct: number;
  totalPotentialSavingsAud: number;
}

export interface HqOverviewResult {
  generatedAt: string;
  weeks: number;
  summary: HqOverviewSummary;
  locations: HqLocationRow[];
  recurringIngredients: HqIngredientRow[];
}

export interface InsightRuleMatch {
  label: string;
  value: number;
  detail: string;
}

export interface InsightRuleEvaluation {
  id: string;
  name: string;
  metric: InsightRuleMetric;
  scope: InsightRuleScope;
  severity: InsightRuleSeverity;
  threshold: number;
  minOccurrences: number;
  isActive: boolean;
  note: string | null;
  matchCount: number;
  topMatches: InsightRuleMatch[];
  updatedAt: string;
}
