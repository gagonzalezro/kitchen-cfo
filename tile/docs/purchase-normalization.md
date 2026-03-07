# Purchase Normalization

Converts invoice units (box, case, tray, G, ML, etc.) to base units (KG, L, EACH). Pure functions, no I/O.

**Import:** `import { normalizeToBaseQuantity, computeBaseUnitCost, NormalizationError } from "@/domain/purchases/normalize";`

## Capabilities

### Normalize to Base Quantity

Converts a purchase line from invoice units to the ingredient's base unit.

```typescript { .api }
/**
 * Normalizes a purchase line to the ingredient's base unit.
 *
 * Priority order:
 * 1. invoiceUnit matches key in ingredientConversions → apply factor
 * 2. unit is a standard sub-unit (G→KG at ×0.001, ML→L at ×0.001)
 * 3. unit matches ingredientBaseUnit directly → pass through
 * 4. No conversion path → throws NormalizationError
 *
 * @param input - Purchase line data with unit info
 * @returns Normalized baseQuantity (Decimal) and baseUnitCost (Decimal)
 * @throws NormalizationError if no conversion path found
 */
function normalizeToBaseQuantity(input: NormalizationInput): NormalizationResult;
```

**Usage Example:**

```typescript
import { normalizeToBaseQuantity, NormalizationError } from "@/domain/purchases/normalize";
import { Decimal } from "decimal.js";

// Example 1: Custom conversion (box of 10 kg each)
try {
  const result = normalizeToBaseQuantity({
    quantityAP: 3,                // 3 boxes
    unit: "KG",
    totalCost: 255.00,
    invoiceUnit: "box",
    ingredientConversions: { box: 10, case: 20 },  // 1 box = 10 kg
    ingredientBaseUnit: "KG",
  });
  // result.baseQuantity = Decimal(30)   // 3 × 10
  // result.baseUnitCost = Decimal(8.50) // 255 / 30
  // result.normalized = true
  // result.conversionNote = "box × 10 → KG"
} catch (err) {
  if (err instanceof NormalizationError) {
    console.error(err.message); // "Cannot convert unit ... Add a conversion ..."
  }
}

// Example 2: Standard sub-unit (grams to kg)
const result2 = normalizeToBaseQuantity({
  quantityAP: 500,    // 500g
  unit: "G",
  totalCost: 4.25,
  ingredientBaseUnit: "KG",
});
// result2.baseQuantity = Decimal(0.5)   // 500 × 0.001
// result2.baseUnitCost = Decimal(8.5)   // 4.25 / 0.5
// result2.normalized = true
// result2.conversionNote = "G → KG (× 0.001)"

// Example 3: Direct match
const result3 = normalizeToBaseQuantity({
  quantityAP: 5.0,    // 5 kg
  unit: "KG",
  totalCost: 42.50,
  ingredientBaseUnit: "KG",
});
// result3.baseQuantity = Decimal(5.0)
// result3.baseUnitCost = Decimal(8.5)
// result3.normalized = false
```

### Compute Base Unit Cost

Divides total cost by base quantity to get cost per base unit.

```typescript { .api }
/**
 * Computes cost per base unit.
 * Returns 0 if baseQuantity is zero (avoids division by zero).
 * Result is rounded to 4 decimal places using ROUND_HALF_UP.
 *
 * @param totalCost    - Total AUD cost (Decimal)
 * @param baseQuantity - Normalized quantity in base unit (Decimal)
 * @returns AUD cost per base unit (Decimal, 4 decimal places)
 */
function computeBaseUnitCost(totalCost: Decimal, baseQuantity: Decimal): Decimal;
```

### NormalizationError

```typescript { .api }
class NormalizationError extends Error {
  constructor(message: string);
  readonly name: "NormalizationError";
}
```

Thrown when no conversion path exists. The error message explains what conversion is missing, e.g.:
```
Cannot convert unit "box" (invoice: "box") to base unit "KG".
Add a conversion to the ingredient's conversions field.
```

## Types

```typescript { .api }
interface NormalizationInput {
  quantityAP: number;                                   // quantity in invoice unit
  unit: string;                                         // KG, G, L, ML, EACH, or custom
  totalCost: number;                                    // AUD total cost
  invoiceUnit?: string;                                 // "box", "case", "tray", "kg", etc.
  ingredientConversions?: Record<string, number> | null; // from Ingredient.conversions JSON field
  ingredientBaseUnit: string;                           // KG | L | EACH
}

interface NormalizationResult {
  baseQuantity: Decimal;      // normalized quantity in base unit
  baseUnitCost: Decimal;      // AUD per base unit (4 decimal places)
  normalized: boolean;        // true if conversion was applied
  conversionNote?: string;    // e.g. "box × 10 → KG" or "G → KG (× 0.001)"
}
```

## Standard Unit Conversions

Built-in sub-unit conversions:

| From | To | Factor |
|---|---|---|
| G  | KG | × 0.001 |
| ML | L  | × 0.001 |

All other conversions require explicit `ingredientConversions` mapping on the ingredient record (e.g., `{"box": 10, "case": 20, "tray": 30}`).
