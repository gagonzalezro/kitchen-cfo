# Domain Types

Core type contracts for Kitchen CFO. The `WeeklyMetricsJSON` is the immutable data contract produced by the domain engine and consumed by the narrative generation and email delivery services.

## Capabilities

### WeeklyMetricsJSON

The primary metrics contract. Produced by `calculateWeeklyMetrics()` and stored immutably in `WeeklyReport.metricsJson`.

```typescript { .api }
interface WeeklyMetricsJSON {
  // — Metadata —
  restaurant: string;         // Restaurant name
  restaurantId: string;       // Restaurant DB id
  weekStart: string;          // ISO date YYYY-MM-DD
  weekEnd: string;            // ISO date YYYY-MM-DD
  currency: "AUD";
  generatedAt: string;        // ISO datetime

  // — Revenue —
  salesTotal: number;         // AUD, 2 decimals
  salesDaysCount: number;     // 1-7, days with sales data
  salesLineCount: number;     // total POS line items

  // — Food Cost —
  foodCostTheoreticalAud: number;   // computed from recipes × sales
  foodCostTheoreticalPct: number;   // theoretical / salesTotal × 100
  foodCostRealAud: number;          // sum of actual purchases
  foodCostRealPct: number;          // real / salesTotal × 100
  foodCostTargetPct: number;        // restaurant's target %

  // — Variance (real - theoretical) —
  variancePct: number;              // positive = over-budget
  varianceAud: number;              // positive = over-budget
  varianceDirection: "OVER" | "UNDER" | "ON_TARGET";
  // OVER: varianceAud > 50, UNDER: varianceAud < -50, else ON_TARGET

  // — Waste Estimation —
  totalPurchasesAP_kg: number;      // total purchased (base units)
  totalTheoreticalAP_kg: number;    // total theoretical consumption
  totalWaste_kg: number;            // purchasedAP - theoreticalAP
  totalWastePct: number;            // waste / purchased × 100
  totalWasteAud: number;            // AUD value of waste flagged items

  // — Savings —
  weeklyTargetPct: number;          // same as foodCostTargetPct
  potentialSavingsAud: number;      // from computeRecoverableMargin

  // — Data Confidence Index (DCI) —
  dci: "HIGH" | "MEDIUM" | "LOW";
  dciReasons: string[];             // reasons why DCI is not HIGH
  dciSalesCoverage: number;         // salesDaysCount/7 × 100
  dciPurchaseCoverage: number;      // purchased ingredients / total active × 100

  // — Recipe Coverage —
  recipeCoveragePct: number;        // mappedRevenue / totalRevenue × 100

  // — Top Alerts (sorted by impact AUD desc, max 8 each) —
  topMarginDrops: MarginDropAlert[];
  wasteFlags: WasteAlert[];

  // — Wins (max 5, sorted by impactAud desc) —
  wins: WinMetric[];

  // — Week-over-Week Trend (absent for first-ever report) —
  wowSalesChangePct?: number;       // % change in revenue vs prior week
  wowFoodCostPtChange?: number;     // percentage point change in real FC%
  wowVarianceAudChange?: number;    // AUD change in variance vs prior week

  // — Chef Action Items (max 3) —
  suggestedChefActions: string[];

  // — Per-Ingredient Breakdown —
  ingredientBreakdown: IngredientMetric[];
}
```

### DCI Rules

```
HIGH:   salesDaysCount >= 7  AND  dciPurchaseCoverage >= 90
MEDIUM: salesDaysCount >= 5  AND  dciPurchaseCoverage >= 70
LOW:    salesDaysCount < 5   OR   dciPurchaseCoverage < 70
```

DCI is also forced to LOW if `recipeCoveragePct` is in the LOW range (30–59%).

### Recipe Coverage Rules

```
ABORT   (< 30%):   Engine does not run. Report blocked.
LOW   (30–59%):    DCI forced to LOW. Partial report.
WARNING (60–79%):  Warning added. Engine runs normally.
NORMAL  (>= 80%):  No warnings.
```

### MarginDropAlert

Alert for an ingredient where real cost significantly exceeds theoretical cost.

```typescript { .api }
interface MarginDropAlert {
  ingredientName: string;
  ingredientId: string;
  priceAPPrevious: number;     // AUD per base unit (expected/catalog price)
  priceAPCurrent: number;      // AUD per base unit (actual purchase price)
  priceChangePct: number;      // (current - previous) / previous × 100
  marginPrevPct: number;       // previous margin %
  marginCurrPct: number;       // current margin %
  weeklyImpactAud: number;     // ingredient-level variance AUD (positive = loss)
}
```

### WasteAlert

Alert for an ingredient where purchased quantity significantly exceeds theoretical consumption.

```typescript { .api }
interface WasteAlert {
  ingredientName: string;
  ingredientId: string;
  purchasedAP_kg: number;       // total purchased in base units
  theoreticalAP_kg: number;     // theoretical consumption in base units
  differenceKg: number;         // purchased - theoretical
  wastePct: number;             // difference / purchased × 100
  estimatedWasteAud: number;    // difference × currentPriceAP
}
```

Waste flags are suppressed if `dciPurchaseCoverage < 70` (unreliable data).
Threshold: `wastePct > 8` triggers a waste flag.

### WinMetric

A positive financial signal (ingredient under theoretical cost by > AUD $20).

```typescript { .api }
interface WinMetric {
  metric: string;       // Description, e.g. "Chicken: $45 under theoretical"
  impactAud?: number;   // AUD savings (absolute value)
}
```

### IngredientMetric

Per-ingredient breakdown included in every report.

```typescript { .api }
interface IngredientMetric {
  ingredientName: string;
  ingredientId: string;
  baseUnit: "KG" | "G" | "L" | "ML" | "EACH";
  currentPriceAP: number;              // AUD per base unit (catalog price)
  yieldPct: number;                    // 1-100, e.g. 75 = 75% yield
  theoreticalConsumptionAP: number;    // computed from recipes × sales (4 decimals)
  actualPurchasedAP: number;           // sum of purchase lines (4 decimals)
  differenceAP: number;                // purchased - theoretical (4 decimals)
  costTheoreticalAud: number;          // theoreticalConsumptionAP × currentPriceAP (2 decimals)
  costActualAud: number;               // sum of purchase line costs (2 decimals)
  varianceAud: number;                 // costActual - costTheoretical (2 decimals)
}
```
