# Domain Engine

The domain engine is the core of Kitchen CFO. It is deterministic, zero-LLM, and performs zero I/O. It transforms pre-fetched DB data into `WeeklyMetricsJSON`.

## Capabilities

### Calculate Weekly Metrics

Main engine function. Performs the full weekly metrics calculation.

```typescript { .api }
/**
 * Calculates weekly financial metrics for a restaurant.
 * Deterministic — same inputs always produce same outputs.
 *
 * @param input - Pre-queried engine input data
 * @returns WeeklyMetricsJSON — immutable metrics contract
 * @throws EngineGuardrailError with code "ABORT_SALES" if salesTotal <= 0
 * @throws EngineGuardrailError with code "ABORT_RECIPE_COVERAGE" if recipeCoverage < 30%
 */
function calculateWeeklyMetrics(input: EngineInput): WeeklyMetricsJSON;
```

**Usage Example:**

```typescript
import { calculateWeeklyMetrics, EngineGuardrailError } from "@/domain/engine/calculateWeeklyMetrics";
import type { EngineInput } from "@/domain/engine/calculateWeeklyMetrics";

const input: EngineInput = {
  restaurant: {
    id: "rest_abc123",
    name: "The Rustic Fork",
    foodCostTargetPct: 29.0,
    ownerEmail: "owner@rusticfork.com",
    chefEmail: "chef@rusticfork.com",
  },
  weekStart: "2026-01-06",
  weekEnd: "2026-01-12",
  salesDaysCount: 7,
  salesLines: [
    {
      date: "2026-01-06",
      posItemId: "pos_001",
      quantity: 50,
      revenue: 750.00,
      recipeIngredients: [
        {
          ingredientId: "ing_chicken",
          quantityEP: 0.200,    // 200g EP per serve
          recipeFactor: 1.0,
          yieldPct: 75,         // 75% yield → AP = EP / 0.75
        }
      ]
    }
  ],
  purchaseLines: [
    {
      ingredientId: "ing_chicken",
      baseQuantity: 15.0,       // 15 kg purchased
      baseUnitCost: 8.50,       // $8.50/kg
      totalCost: 127.50,
    }
  ],
  ingredients: [
    {
      id: "ing_chicken",
      name: "Chicken Breast",
      baseUnit: "KG",
      defaultYieldPct: 75,
      currentPriceAP: 8.50,
    }
  ],
  previousReport: {
    foodCostRealPct: 31.2,
    varianceAud: 45.00,
    salesTotal: 6800.00,
  }
};

try {
  const metrics = calculateWeeklyMetrics(input);
  console.log(`Food cost: ${metrics.foodCostRealPct}%`);
  console.log(`Variance: ${metrics.varianceDirection} by $${metrics.varianceAud}`);
  console.log(`DCI: ${metrics.dci}`);
} catch (err) {
  if (err instanceof EngineGuardrailError) {
    // code: "ABORT_SALES" | "ABORT_RECIPE_COVERAGE"
    console.error(`Engine guardrail: ${err.code} — ${err.message}`);
  }
}
```

### EngineInput

Input type for `calculateWeeklyMetrics`. All data must be pre-queried from the database.

```typescript { .api }
interface EngineInput {
  restaurant: {
    id: string;
    name: string;
    foodCostTargetPct: number;
    ownerEmail?: string | null;
    chefEmail?: string | null;
  };
  weekStart: string;    // YYYY-MM-DD
  weekEnd: string;      // YYYY-MM-DD

  salesLines: SalesLineData[];
  salesDaysCount: number;  // distinct dates with sales (1-7)

  purchaseLines: PurchaseLineData[];

  ingredients: IngredientData[];

  previousReport?: {
    foodCostRealPct: number;
    varianceAud: number;
    salesTotal: number;
  } | null;
}

interface SalesLineData {
  date: string;         // YYYY-MM-DD
  posItemId: string;
  quantity: number;
  revenue: number;      // AUD
  recipeIngredients: {
    ingredientId: string;
    quantityEP: number;     // EP quantity per recipe serving
    recipeFactor: number;   // from PosItemRecipe.recipeFactor (1.0 for standard, 0.5 for half-serve)
    yieldPct: number;       // ingredient yield % (1-100); AP = EP / (yieldPct/100)
  }[];
}

interface PurchaseLineData {
  ingredientId: string;
  baseQuantity: number;   // normalized to base unit (KG, L, EACH)
  baseUnitCost: number;   // AUD per base unit
  totalCost: number;      // AUD
}

interface IngredientData {
  id: string;
  name: string;
  baseUnit: string;        // KG | L | EACH
  defaultYieldPct: number; // 1-100
  currentPriceAP: number;  // AUD per base unit (catalog price)
}
```

### EngineGuardrailError

Thrown when the engine cannot produce a valid report due to data quality issues.

```typescript { .api }
class EngineGuardrailError extends Error {
  constructor(message: string, code: "ABORT_SALES" | "ABORT_RECIPE_COVERAGE");
  readonly code: "ABORT_SALES" | "ABORT_RECIPE_COVERAGE";
  readonly name: "EngineGuardrailError";
}
```

**Error codes:**
- `"ABORT_SALES"` — `salesTotal <= 0` (no sales data for the week)
- `"ABORT_RECIPE_COVERAGE"` — `recipeCoverage < 30%` (too few POS items mapped to recipes)

### Engine Calculation Steps

The engine performs these calculations in order:

1. **G1: Sales guardrail** — Abort if `salesTotal <= 0`
2. **Recipe coverage** — Compute `mappedRevenue / salesTotal × 100`; gate at 30% (G2), force DCI LOW at 60% (G3), add warning at 80% (G4)
3. **Theoretical food cost** — For each sales line: `APconsumption = quantityEP × recipeFactor × quantity / (yieldPct/100)`; multiply by `currentPriceAP`
4. **Real food cost** — Sum of all `PurchaseLineData.totalCost`
5. **Variance** — `varianceAud = realAud - theoreticalAud`; direction thresholds: ±$50
6. **Per-ingredient waste** — `differenceAP = purchased - theoretical`; flag if `wastePct > 8%` and purchase coverage is not low (G7)
7. **DCI calculation** — Based on `salesDaysCount` and `purchasedIngredientCount / totalIngredients`
8. **Recoverable margin** — Via `computeRecoverableMargin`
9. **WoW trend** — Compare to `previousReport` if provided
10. **Chef actions** — Max 3, derived from waste flags and margin drops

### Fetching Engine Input from Database

The `fetchReportData` and `validateReportData` functions in `src/app/api/reports/_queries.ts` provide the standard DB-to-EngineInput transformation:

```typescript { .api }
/**
 * Fetches and transforms all DB data needed by calculateWeeklyMetrics.
 * Queries: Restaurant, SalesBatches (with recipes), PurchaseBatches, Ingredients, previous WeeklyReport.
 */
async function fetchReportData(
  restaurantId: string,
  weekStart: string,   // YYYY-MM-DD
  weekEnd: string      // YYYY-MM-DD
): Promise<EngineInput>;

/**
 * Validates that sufficient data exists before running the engine.
 * Returns array of error strings (empty = OK to proceed).
 */
async function validateReportData(
  restaurantId: string,
  weekStart: string,
  weekEnd: string
): Promise<string[]>;
```

**Import:** `import { fetchReportData, validateReportData } from "@/app/api/reports/_queries";`

### Recipe Coverage Validation

Used internally by the engine but also available directly:

```typescript { .api }
type CoverageStatus = "ABORT" | "LOW" | "WARNING" | "NORMAL";

interface RecipeCoverageResult {
  recipeCoveragePct: number;
  status: CoverageStatus;
  reason?: string;
}

/**
 * Computes recipe coverage and determines if the engine can run.
 * @param mappedRevenue - Revenue from sales lines with recipe mappings
 * @param totalRevenue  - Total sales revenue for the period
 */
function validateRecipeCoverage(
  mappedRevenue: number,
  totalRevenue: number
): RecipeCoverageResult;
```

**Import:** `import { validateRecipeCoverage } from "@/domain/prep/validateRecipeCoverage";`

### Compute Recoverable Margin

Used by the engine to calculate potential savings. Also available directly.

```typescript { .api }
import { computeRecoverableMargin } from "@/domain/finance/computeRecoverableMargin";

interface RecoverableMarginInput {
  totalPriceVarianceAud: number;     // from variance decomposition
  totalUsageVarianceAud: number;     // from variance decomposition
  totalWasteAud: number;             // from waste flag totals
  purchaseCoverageIsLow: boolean;    // suppress waste recovery if true (dciPurchaseCoverage < 70)
}

interface RecoverableMarginResult {
  recoverableFromPriceAud: number;   // priceVariance × 80%
  recoverableFromUsageAud: number;   // usageVariance × 70%
  recoverableFromWasteAud: number;   // wasteAud × 50% (0 if purchaseCoverageIsLow)
  totalRecoverableAud: number;       // sum of above
}

/**
 * Computes recoverable margin from three variance sources.
 * Only counts positive variances (losses, not gains).
 * Waste recovery suppressed if purchase coverage is LOW (unreliable data).
 *
 * Recovery rates: Price=80%, Usage=70%, Waste=50%
 */
function computeRecoverableMargin(
  input: RecoverableMarginInput
): RecoverableMarginResult;
```
