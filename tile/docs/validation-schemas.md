# Validation Schemas

Zod schemas for all data inputs in Kitchen CFO. Used in API route handlers to validate request bodies and in the sales upload pipeline.

## Capabilities

### Ingredient Schemas

```typescript { .api }
import { CreateIngredientSchema, UpdateIngredientSchema } from "@/domain/schemas/ingredients";
import type { CreateIngredientInput, UpdateIngredientInput } from "@/domain/schemas/ingredients";

const CreateIngredientSchema: z.ZodObject<{
  name: z.ZodString;                  // 1-100 chars
  baseUnit: z.ZodEnum<["KG", "G", "L", "ML", "EACH"]>;
  defaultYieldPct: z.ZodDefault<z.ZodEffects<z.ZodNumber>>;  // 1-100, default 100
  currentPriceAP: z.ZodDefault<z.ZodEffects<z.ZodNumber>>;   // >= 0 AUD, default 0
  conversions: z.ZodOptional<z.ZodNullable<z.ZodRecord<z.ZodString, z.ZodNumber>>>;
  // {"box": 5, "case": 10, "tray": 30} — maps invoice unit to base unit factor
  isActive: z.ZodDefault<z.ZodBoolean>;  // default true
}>;

// Partial — all fields optional
const UpdateIngredientSchema: z.ZodObject<Partial<...>>;

type CreateIngredientInput = {
  name: string;
  baseUnit: "KG" | "G" | "L" | "ML" | "EACH";
  defaultYieldPct: number;
  currentPriceAP: number;
  conversions?: Record<string, number> | null;
  isActive: boolean;
};

type UpdateIngredientInput = Partial<CreateIngredientInput>;
```

**Usage:**
```typescript
const parsed = CreateIngredientSchema.safeParse(body);
if (!parsed.success) {
  // parsed.error.flatten() → { fieldErrors: {...}, formErrors: [...] }
}
const data: CreateIngredientInput = parsed.data;
```

### Purchase Schemas

```typescript { .api }
import { CreatePurchaseBatchSchema, PurchaseLineSchema } from "@/domain/schemas/purchases";
import type { CreatePurchaseBatchInput, PurchaseLineInput } from "@/domain/schemas/purchases";

const PurchaseLineSchema: z.ZodObject<{
  ingredientId: z.ZodString;                    // min 1 char
  quantityAP: z.ZodEffects<z.ZodNumber>;        // positive
  unit: z.ZodEnum<["KG", "G", "L", "ML", "EACH"]>;
  totalCost: z.ZodEffects<z.ZodNumber>;         // >= 0 AUD
  invoiceUnit: z.ZodOptional<z.ZodString>;      // "box", "case", "tray", "kg"
  invoiceUnitCost: z.ZodOptional<z.ZodEffects<z.ZodNumber>>;  // >= 0
}>;

const CreatePurchaseBatchSchema: z.ZodObject<{
  supplierId: z.ZodString;                      // min 1 char
  invoiceDate: z.ZodEffects<z.ZodString>;       // YYYY-MM-DD
  invoiceRef: z.ZodOptional<z.ZodString>;
  lines: z.ZodArray<typeof PurchaseLineSchema>; // min 1 line
}>;

type PurchaseLineInput = {
  ingredientId: string;
  quantityAP: number;
  unit: "KG" | "G" | "L" | "ML" | "EACH";
  totalCost: number;
  invoiceUnit?: string;
  invoiceUnitCost?: number;
};

type CreatePurchaseBatchInput = {
  supplierId: string;
  invoiceDate: string;
  invoiceRef?: string;
  lines: PurchaseLineInput[];
};
```

### Recipe Schemas

```typescript { .api }
import { RecipeIngredientSchema, CreateRecipeSchema, UpdateRecipeSchema } from "@/domain/schemas/recipes";
import type { CreateRecipeInput, UpdateRecipeInput } from "@/domain/schemas/recipes";

const RecipeIngredientSchema: z.ZodObject<{
  ingredientId: z.ZodString;
  quantityEP: z.ZodEffects<z.ZodNumber>;              // positive, EP quantity per batch
  yieldPctOverride: z.ZodOptional<z.ZodNullable<z.ZodEffects<z.ZodNumber>>>;  // 1-100, null = use ingredient default
}>;

const CreateRecipeSchema: z.ZodObject<{
  name: z.ZodString;                                  // 1-100 chars
  yieldServings: z.ZodDefault<z.ZodEffects<z.ZodNumber>>;  // positive int, default 1
  isActive: z.ZodDefault<z.ZodBoolean>;               // default true
  ingredients: z.ZodArray<typeof RecipeIngredientSchema>;  // min 1 ingredient
}>;

const UpdateRecipeSchema: z.ZodObject<{
  name: z.ZodOptional<z.ZodString>;
  yieldServings: z.ZodOptional<z.ZodEffects<z.ZodNumber>>;
  isActive: z.ZodOptional<z.ZodBoolean>;
  ingredients: z.ZodOptional<z.ZodArray<typeof RecipeIngredientSchema>>;
}>;

type CreateRecipeInput = {
  name: string;
  yieldServings: number;
  isActive: boolean;
  ingredients: { ingredientId: string; quantityEP: number; yieldPctOverride?: number | null }[];
};

type UpdateRecipeInput = Partial<CreateRecipeInput>;
```

### Report Generation Schema

```typescript { .api }
import { GenerateReportSchema } from "@/domain/schemas/reports";
import type { GenerateReportInput } from "@/domain/schemas/reports";

const GenerateReportSchema: z.ZodObject<{
  weekStart: z.ZodEffects<z.ZodString>;    // YYYY-MM-DD, valid date
  weekEnd: z.ZodEffects<z.ZodString>;      // YYYY-MM-DD, valid date
  sendEmail: z.ZodDefault<z.ZodBoolean>;   // default false
}>;

type GenerateReportInput = {
  weekStart: string;
  weekEnd: string;
  sendEmail: boolean;
};
```

### Sales CSV Schema

```typescript { .api }
import { SalesLineSchema, SalesCsvSchema } from "@/validators/salesCsv";
import type { SalesLineInput } from "@/validators/salesCsv";

const SalesLineSchema: z.ZodObject<{
  date: z.ZodEffects<z.ZodString>;          // YYYY-MM-DD
  pos_item_code: z.ZodEffects<z.ZodString>; // no CSV injection (no leading =+-@)
  item_name: z.ZodDefault<z.ZodOptional<z.ZodString>>;
  quantity: z.ZodEffects<z.ZodNumber>;      // positive integer
  revenue: z.ZodEffects<z.ZodNumber>;       // >= 0
}>;

const SalesCsvSchema: z.ZodArray<typeof SalesLineSchema>;  // min 1 row

type SalesLineInput = {
  date: string;
  pos_item_code: string;
  item_name: string;
  quantity: number;
  revenue: number;
};
```

**CSV format required columns:** `date`, `pos_item_code`, `item_name`, `quantity`, `revenue`

### Sales JSON (POS) Schema

```typescript { .api }
import { PosTransactionSchema, PosJsonSchema, filterValidTransactions, parseRecordDate } from "@/validators/salesJson";
import type { PosTransaction, PosJsonInput } from "@/validators/salesJson";

const PosTransactionSchema: z.ZodObject<{
  ID: z.ZodNumber;
  RecordDate: z.ZodEffects<z.ZodString>;       // ISO datetime "2026-03-05T10:36:29"
  DishNameString: z.ZodEffects<z.ZodString>;   // no injection
  DishPOSCode: z.ZodString;                    // min 1 char
  Quantity: z.ZodNumber;                       // positive
  TotalPriceWithVAT: z.ZodNumber;              // >= 0 (VAT-inclusive price)
  Status: z.ZodDefault<z.ZodString>;           // "" = valid, non-empty = voided
}>;

const PosJsonSchema: z.ZodObject<{
  Transactions: z.ZodArray<typeof PosTransactionSchema>;  // min 1
}>;

type PosTransaction = {
  ID: number;
  RecordDate: string;
  DishNameString: string;
  DishPOSCode: string;
  Quantity: number;
  TotalPriceWithVAT: number;
  Status: string;
};

type PosJsonInput = {
  Transactions: PosTransaction[];
};

/**
 * Filters voided/cancelled transactions.
 * Valid = Status is empty string "".
 * Voided = Status is non-empty (e.g. "Voided", "Cancelled").
 */
function filterValidTransactions(transactions: PosTransaction[]): PosTransaction[];

/**
 * Converts a RecordDate ISO datetime to YYYY-MM-DD.
 * Input: "2026-03-05T10:36:29" → Output: "2026-03-05"
 */
function parseRecordDate(recordDate: string): string;
```

**POS JSON format:**
```json
{
  "Transactions": [
    {
      "ID": 12345,
      "RecordDate": "2026-03-05T10:36:29",
      "DishNameString": "Grilled Chicken",
      "DishPOSCode": "GC001",
      "Quantity": 2.0,
      "TotalPriceWithVAT": 45.00,
      "Status": ""
    }
  ]
}
```
