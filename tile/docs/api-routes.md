# REST API Routes

Next.js App Router route handlers. All routes require authentication via Neon Auth. All data is tenant-scoped to the authenticated user's restaurant.

**Base URL:** `/api/`

**Authentication:** All routes require a valid Neon Auth session cookie. Unauthenticated requests return `401`. Routes without a restaurant association return `403`.

**Error Response Format:**
```json
{ "error": "Error message", "details": { ... } }
```

## Capabilities

### Ingredients

#### GET /api/ingredients

Lists all active ingredients for the restaurant, ordered by name ascending.

**Response 200:**
```json
[
  {
    "id": "ing_abc123",
    "restaurantId": "rest_xyz",
    "name": "Chicken Breast",
    "baseUnit": "KG",
    "defaultYieldPct": "75.0",
    "currentPriceAP": "8.50",
    "priceUpdatedAt": "2026-01-10T00:00:00.000Z",
    "isActive": true,
    "conversions": { "box": 10, "case": 20 },
    "createdAt": "2026-01-01T00:00:00.000Z",
    "updatedAt": "2026-01-10T00:00:00.000Z"
  }
]
```

#### POST /api/ingredients

Creates a new ingredient.

**Request Body:** `CreateIngredientInput`
```json
{
  "name": "Chicken Breast",
  "baseUnit": "KG",
  "defaultYieldPct": 75,
  "currentPriceAP": 8.50,
  "conversions": { "box": 10, "case": 20 },
  "isActive": true
}
```

**Response 201:** Created ingredient object.
**Response 400:** Validation error.
**Error:** `{ "error": "Validation failed", "details": { "fieldErrors": {...} } }`

#### PUT /api/ingredients/[id]

Updates an ingredient. Body: `UpdateIngredientInput` (all fields optional). Verifies ownership (404 if not found for tenant).

**Response 200:** Updated ingredient object.
**Response 400:** Validation error.
**Response 404:** Ingredient not found.

---

### Recipes

#### GET /api/recipes

Lists active recipes with ingredient details and computed theoretical cost.

**Response 200:**
```json
[
  {
    "id": "rec_abc123",
    "restaurantId": "rest_xyz",
    "name": "Grilled Chicken",
    "yieldServings": 1,
    "isActive": true,
    "theoreticalCostAud": 2.83,
    "ingredients": [
      {
        "id": "ri_001",
        "recipeId": "rec_abc123",
        "ingredientId": "ing_abc123",
        "quantityEP": "0.200",
        "yieldPctOverride": null,
        "ingredient": { "id": "ing_abc123", "name": "Chicken Breast", ... }
      }
    ],
    "posItems": [
      { "posItemId": "pos_001", "recipeId": "rec_abc123", "recipeFactor": "1.0", ... }
    ]
  }
]
```

`theoreticalCostAud` is computed as: `sum(quantityEP / (yieldPct/100) × currentPriceAP) / yieldServings`

#### POST /api/recipes

Creates a recipe with ingredient lines.

**Request Body:** `CreateRecipeInput`
```json
{
  "name": "Grilled Chicken",
  "yieldServings": 1,
  "isActive": true,
  "ingredients": [
    {
      "ingredientId": "ing_abc123",
      "quantityEP": 0.200,
      "yieldPctOverride": null
    }
  ]
}
```

**Response 201:** Created recipe with ingredients.
**Response 400:** Validation error or ingredient not found for restaurant.

#### PUT /api/recipes/[id]

Updates a recipe. Body: `UpdateRecipeInput`. If `ingredients` is provided, replaces all recipe ingredients in a transaction. Verifies all ingredient IDs belong to the restaurant.

**Response 200:** Updated recipe object.
**Response 400:** Validation error or ingredient not found.
**Response 404:** Recipe not found.

---

### Purchases

#### GET /api/purchases

Lists purchase batches with supplier name and line count, ordered by invoice date desc.

**Response 200:**
```json
[
  {
    "id": "pb_abc123",
    "restaurantId": "rest_xyz",
    "supplierId": "sup_001",
    "invoiceDate": "2026-01-08T00:00:00.000Z",
    "invoiceRef": "INV-2026-001",
    "importedAt": "2026-01-09T10:00:00.000Z",
    "supplier": { "name": "Fresh Foods Co" },
    "_count": { "lines": 5 }
  }
]
```

#### POST /api/purchases

Creates a purchase batch with normalized lines. Automatically normalizes units using `normalizeToBaseQuantity` and updates ingredient `currentPriceAP` with the latest purchase price.

**Request Body:** `CreatePurchaseBatchInput`
```json
{
  "supplierId": "sup_001",
  "invoiceDate": "2026-01-08",
  "invoiceRef": "INV-2026-001",
  "lines": [
    {
      "ingredientId": "ing_abc123",
      "quantityAP": 3,
      "unit": "KG",
      "totalCost": 25.50,
      "invoiceUnit": "box",
      "invoiceUnitCost": 8.50
    }
  ]
}
```

**Response 201:**
```json
{
  "id": "pb_abc123",
  "linesCreated": 1,
  "totalCost": 25.50
}
```

**Response 400:** Validation error, unknown ingredients, or normalization failure.
**Response 404:** Supplier not found for restaurant.

Normalization error response:
```json
{
  "error": "Normalization failed for some purchase lines",
  "details": [
    { "index": 0, "error": "Cannot convert unit 'box' to base unit 'KG'. Add a conversion..." }
  ]
}
```

---

### Sales

#### GET /api/sales

Lists sales batches with line count, ordered by weekStart desc.

**Response 200:**
```json
[
  {
    "id": "sb_abc123",
    "restaurantId": "rest_xyz",
    "weekStart": "2026-01-06T00:00:00.000Z",
    "weekEnd": "2026-01-12T00:00:00.000Z",
    "source": "CSV_UPLOAD",
    "importedAt": "2026-01-13T10:00:00.000Z",
    "_count": { "lines": 120 }
  }
]
```

#### POST /api/sales/upload

Multipart file upload for sales data. Auto-detects CSV or POS JSON format.

**Query Parameters:**
- `weekStart` — YYYY-MM-DD (required)
- `weekEnd` — YYYY-MM-DD (required)

**Form Data:**
- `file` — CSV file or POS JSON file (required)

**CSV format:** Columns: `date`, `pos_item_code`, `item_name`, `quantity`, `revenue`

**POS JSON format:** `{ "Transactions": [...] }` — see [Validation Schemas](./validation-schemas.md)

**Response 201:**
```json
{
  "batchId": "sb_abc123",
  "linesImported": 85,
  "linesRejected": 5,
  "unmappedItems": [
    { "posCode": "UNKNOWN001", "itemName": "Mystery Item", "occurrences": 5 }
  ],
  "format": "csv"
}
```

**Response 400:**
- No file provided
- Invalid JSON/CSV format
- No mapped sales lines found (unmappedItems returned)
- Query param validation failure

Notes:
- Rows with `revenue=0 && quantity>0` are filtered as comps (intentional give-aways)
- POS items not in the restaurant's `PosItem` table are tracked as `unmappedItems`
- SalesLineRecipe decomposition is automatically created for mapped POS items

---

### Reports

#### GET /api/reports

Lists historical reports for the restaurant (summary only).

**Response 200:**
```json
[
  {
    "id": "wr_abc123",
    "weekStart": "2026-01-06T00:00:00.000Z",
    "weekEnd": "2026-01-12T00:00:00.000Z",
    "status": "SENT",
    "dataConfidence": "HIGH",
    "savingsEstimated": "245.50",
    "generatedAt": "2026-01-13T09:00:00.000Z"
  }
]
```

**Report Status Values:** `DRAFT` | `GENERATED` | `SENT` | `FAILED`

#### GET /api/reports/latest

Returns the most recent GENERATED or SENT report for the restaurant. Includes full report with `metricsJson`, `narrativeOwner`, `narrativeChef`.

**Response 200:** Full `WeeklyReport` object.
**Response 404:** No report found.

#### POST /api/reports/generate

Triggers the full weekly report generation pipeline.

**Request Body:** `GenerateReportInput`
```json
{
  "weekStart": "2026-01-06",
  "weekEnd": "2026-01-12",
  "sendEmail": true
}
```

**Pipeline Steps:**
1. Auth check (`requireTenantRestaurantId`)
2. Check for existing SENT report (returns 409 if already sent)
3. Validate data exists (`validateReportData`)
4. Fetch engine input (`fetchReportData`)
5. Run domain engine (`calculateWeeklyMetrics`)
6. Persist as DRAFT
7. Generate narratives (`generateNarrative` for both owner and chef)
8. Persist as GENERATED
9. Send emails (if `sendEmail=true`): `sendOwnerReport` and/or `sendChefReport`
10. Persist as SENT

**Response 201:**
```json
{
  "reportId": "wr_abc123",
  "status": "SENT",
  "dci": "HIGH",
  "weekStart": "2026-01-06",
  "weekEnd": "2026-01-12",
  "salesTotal": 7250.00,
  "foodCostRealPct": 31.5,
  "varianceAud": 150.75,
  "potentialSavingsAud": 245.50
}
```

Note: `status` reflects the final DB state — `"SENT"` if `sendEmail=true` and at least one email was delivered; `"GENERATED"` if `sendEmail=false` or email delivery failed silently (email errors are non-fatal, the report is still saved). Emails are only sent to email addresses configured on the `Restaurant` record (`ownerEmail`, `chefEmail`).

**Response 207:** Narrative generation failed (report saved with metrics only):
```json
{
  "reportId": "wr_abc123",
  "status": "FAILED",
  "dci": "HIGH",
  "error": "Narrative generation failed. Report saved with metrics only."
}
```

**Response 400:**
- Missing data: `{ "error": "Missing data for report generation", "errors": ["No sales data found for..."] }`
- Engine guardrail: `{ "error": "...", "code": "ABORT_SALES" | "ABORT_RECIPE_COVERAGE" }`
- Validation failure

**Response 409:** `{ "error": "Report already sent for this week", "reportId": "wr_abc123" }`

---

### Report Feedback

#### POST /api/report-feedback

Submits an accuracy rating for a report. V1: capture only, no automated recalibration.

**Request Body:**
```json
{
  "weeklyReportId": "wr_abc123",
  "accuracyRating": 4,
  "comment": "Chicken price data was slightly off"
}
```

**Fields:**
- `weeklyReportId` — string (required)
- `accuracyRating` — integer 1–5 (required)
- `comment` — string (optional)

**Response 201:**
```json
{
  "id": "rf_abc123",
  "weeklyReportId": "wr_abc123",
  "accuracyRating": 4,
  "comment": "...",
  "createdAt": "2026-01-13T10:00:00.000Z"
}
```

**Response 400:** Validation error.
**Response 404:** Report not found (or not owned by tenant).

---

### Health

#### GET /api/health

Public health check (no authentication required).

**Response 200:**
```json
{ "status": "ok", "timestamp": "2026-01-13T10:00:00.000Z" }
```

---

### Auth Passthrough

#### GET|POST /api/auth/[...path]

Passthrough for Neon Auth OAuth flows. Handled automatically by the Neon Auth SDK.
