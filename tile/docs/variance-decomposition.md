# Variance Decomposition

Price/usage variance decomposition for ingredient-level financial analysis. All functions are deterministic with no I/O.

**Import:** `import { computeIngredientVarianceDecomposition, computeVarianceDecomposition } from "@/domain/varianceDecomposition";`

## Capabilities

### Compute Ingredient Variance Decomposition

Decomposes total variance for a single ingredient into price and usage components.

```typescript { .api }
/**
 * Decomposes variance for a single ingredient.
 * Formulas:
 *   PriceVariance = (actualUnitPrice - expectedUnitPrice) × actualQuantity
 *   UsageVariance = (actualQuantity - expectedQuantity) × expectedUnitPrice
 *   TotalVariance = PriceVariance + UsageVariance
 *
 * @param input - Expected vs actual values for one ingredient
 * @returns Full decomposition with AUD and % breakdowns
 */
function computeIngredientVarianceDecomposition(
  input: IngredientVarianceInput
): IngredientVarianceResult;
```

**Edge cases:**
- `actualQuantity = 0`: both variances = 0
- `expectedQuantity = 0` (orphan purchase): full cost attributed to price variance
- `expectedUnitPrice = 0`: full cost attributed to usage variance

### Compute Variance Decomposition (Multi-ingredient)

Computes variance decomposition for all ingredients and returns a summary.

```typescript { .api }
/**
 * Computes variance decomposition for multiple ingredients.
 * Results are sorted by |totalVarianceAud| descending.
 *
 * @param ingredients - Array of expected vs actual data per ingredient
 * @returns Summary with totals and per-ingredient details
 */
function computeVarianceDecomposition(
  ingredients: IngredientVarianceInput[]
): VarianceDecompositionSummary;
```

### Build Decomposition

Glue function that merges expected consumption (from recipes × sales) with actual purchases into the input format for variance decomposition.

```typescript { .api }
/**
 * Merges expected ingredient consumption with actual purchases.
 * - Ingredients with no purchases: actualQuantity = 0 (treated as win)
 * - Purchases not in expected list: expectedQuantity = 0 (orphan cost, attributed to price variance)
 *
 * @param expectedIngredients - Theoretical consumption from recipes × sales
 * @param actualPurchases     - Actual normalized purchases from PurchaseLines
 * @returns IngredientVarianceInput[] ready for computeVarianceDecomposition
 */
function buildDecomposition(
  expectedIngredients: ExpectedIngredient[],
  actualPurchases: ActualPurchase[]
): IngredientVarianceInput[];
```

**Import:** `import { buildDecomposition } from "@/domain/engine/buildDecomposition";`

## Types

```typescript { .api }
interface IngredientVarianceInput {
  ingredientId: string;
  ingredientName: string;
  baseUnit: string;           // KG | L | EACH

  // Expected (from recipes × sales)
  expectedQuantity: number;   // base unit, theoretical AP consumption
  expectedUnitPrice: number;  // AUD per base unit (Ingredient.currentPriceAP)

  // Actual (from purchases)
  actualQuantity: number;     // base unit, total purchased AP
  actualUnitPrice: number;    // AUD per base unit (weighted avg from PurchaseLines)
  actualTotalCost: number;    // AUD, sum of PurchaseLine.totalCost
}

interface IngredientVarianceResult {
  ingredientId: string;
  ingredientName: string;
  baseUnit: string;

  expectedQuantity: number;
  expectedUnitPrice: number;
  actualQuantity: number;
  actualUnitPrice: number;

  // Decomposition (AUD, 2 decimal places)
  priceVarianceAud: number;   // positive = supplier cost increase (loss)
  usageVarianceAud: number;   // positive = overconsumption (loss)
  totalVarianceAud: number;   // priceVariance + usageVariance
  unexplainedAud: number;     // actualTotalCost - theoreticalCost - totalVariance (rounding residual)

  // Percentages (2 decimal places)
  priceChangePct: number;     // (actualPrice - expectedPrice) / expectedPrice × 100
  usageChangePct: number;     // (actualQty - expectedQty) / expectedQty × 100
}

interface VarianceDecompositionSummary {
  totalPriceVarianceAud: number;
  totalUsageVarianceAud: number;
  totalUnexplainedAud: number;
  details: IngredientVarianceResult[];  // sorted by |totalVarianceAud| desc
}

// For buildDecomposition
interface ExpectedIngredient {
  ingredientId: string;
  ingredientName: string;
  baseUnit: string;              // KG | L | EACH
  expectedQuantityAP: number;   // theoretical AP consumption
  expectedUnitPrice: number;    // Ingredient.currentPriceAP
  defaultYieldPct: number;      // 1-100
}

interface ActualPurchase {
  ingredientId: string;
  totalQuantityBaseUnit: number; // sum of PurchaseLine.baseQuantity
  totalCost: number;             // sum of PurchaseLine.totalCost
}
```

## Usage Example

```typescript
import { buildDecomposition } from "@/domain/engine/buildDecomposition";
import { computeVarianceDecomposition } from "@/domain/varianceDecomposition";

const expected: ExpectedIngredient[] = [
  {
    ingredientId: "ing_chicken",
    ingredientName: "Chicken Breast",
    baseUnit: "KG",
    expectedQuantityAP: 13.33,    // recipe × sales → AP
    expectedUnitPrice: 8.50,
    defaultYieldPct: 75,
  }
];

const actual: ActualPurchase[] = [
  {
    ingredientId: "ing_chicken",
    totalQuantityBaseUnit: 15.0,
    totalCost: 135.00,            // actual cost (price went up)
  }
];

const inputs = buildDecomposition(expected, actual);
const summary = computeVarianceDecomposition(inputs);

console.log(`Price variance: $${summary.totalPriceVarianceAud}`);   // supplier price increase
console.log(`Usage variance: $${summary.totalUsageVarianceAud}`);   // overconsumption
console.log(summary.details[0].priceChangePct);  // % price change
```
