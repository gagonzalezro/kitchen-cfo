# Kitchen CFO

Kitchen CFO is a Next.js 16 TypeScript SaaS application for restaurant financial management. It provides a multi-tenant platform where restaurants can track ingredients, recipes, supplier purchases, and POS sales data to compute theoretical vs. actual food costs and identify waste and variance. An AI-powered narrative report is generated weekly for restaurant owners and chefs via email.

## Package Information

- **Package Name**: kitchen-cfo
- **Package Type**: npm
- **Language**: TypeScript
- **Framework**: Next.js 16 (App Router)
- **Database**: PostgreSQL (Neon) via Prisma ORM
- **Authentication**: Neon Auth (Better Auth managed)
- **Installation**: `npm install` (application, not a library)

## Core Imports

```typescript
// Domain engine
import { calculateWeeklyMetrics, EngineGuardrailError } from "@/domain/engine/calculateWeeklyMetrics";
import type { EngineInput } from "@/domain/engine/calculateWeeklyMetrics";

// Domain types
import type { WeeklyMetricsJSON, MarginDropAlert, WasteAlert, WinMetric, IngredientMetric } from "@/domain/types";

// Domain constants
import { RULES } from "@/domain/config/rules";

// Variance decomposition
import { computeVarianceDecomposition, computeIngredientVarianceDecomposition } from "@/domain/varianceDecomposition";

// Supporting domain modules
import { validateRecipeCoverage } from "@/domain/prep/validateRecipeCoverage";
import { computeRecoverableMargin } from "@/domain/finance/computeRecoverableMargin";
import { normalizeToBaseQuantity, computeBaseUnitCost, NormalizationError } from "@/domain/purchases/normalize";
import { buildDecomposition } from "@/domain/engine/buildDecomposition";

// Narrative generation
import { generateNarrative } from "@/services/llm/generateNarrative";

// Email delivery
import { sendOwnerReport, sendChefReport } from "@/services/email/sendReport";

// Auth (server-side)
import { auth } from "@/lib/auth";
import { requireTenantRestaurantId, handleTenantError, TenantError } from "@/lib/tenant";

// Auth (client-side)
import { authClient, signIn, signOut, useSession } from "@/lib/auth-client";

// Database
import { prisma } from "@/lib/db";

// Formatters
import { formatAud, formatPct, formatKg } from "@/lib/format";
import { cn } from "@/lib/utils";
```

## Architecture

Kitchen CFO is organized into several key layers:

- **Domain Engine** (`src/domain/`): Pure deterministic functions — no I/O, no LLM. Produces `WeeklyMetricsJSON` from raw DB data. Never imports from `src/services/` or `src/lib/`.
- **Service Layer** (`src/services/`): LLM narrative generation and email delivery. Wraps external APIs with retry/fallback logic.
- **API Routes** (`src/app/api/`): Next.js App Router route handlers. Each route authenticates via `requireTenantRestaurantId()` for tenant isolation.
- **Validators** (`src/validators/`): Zod schemas for external data inputs (CSV, JSON).
- **Library** (`src/lib/`): Auth, database, formatting utilities.

## Basic Usage

```typescript
// Full report generation pipeline
import { prisma } from "@/lib/db";
import { calculateWeeklyMetrics, EngineGuardrailError } from "@/domain/engine/calculateWeeklyMetrics";
import { generateNarrative } from "@/services/llm/generateNarrative";
import { sendOwnerReport, sendChefReport } from "@/services/email/sendReport";

// 1. Fetch data from DB (see fetchReportData in src/app/api/reports/_queries.ts)
const engineInput = await fetchReportData(restaurantId, "2026-01-06", "2026-01-12");

// 2. Run domain engine (deterministic)
try {
  const metricsJson = calculateWeeklyMetrics(engineInput);

  // 3. Generate narratives
  const [ownerNarrative, chefNarrative] = await Promise.all([
    generateNarrative(metricsJson, "owner"),
    generateNarrative(metricsJson, "chef"),
  ]);

  // 4. Send emails
  await sendOwnerReport(metricsJson, ownerNarrative, "owner@restaurant.com");
  await sendChefReport(metricsJson, chefNarrative, "chef@restaurant.com");
} catch (err) {
  if (err instanceof EngineGuardrailError) {
    console.error(`Engine blocked: ${err.code} — ${err.message}`);
  }
}
```

## Capabilities

### Domain Engine

The core deterministic engine that produces `WeeklyMetricsJSON` from raw DB data. Calculates food cost (theoretical and actual), variance, waste estimation, DCI (data confidence index), recoverable margin, and week-over-week trends.

```typescript { .api }
function calculateWeeklyMetrics(input: EngineInput): WeeklyMetricsJSON;

class EngineGuardrailError extends Error {
  constructor(message: string, code: "ABORT_SALES" | "ABORT_RECIPE_COVERAGE");
  readonly code: "ABORT_SALES" | "ABORT_RECIPE_COVERAGE";
}
```

[Domain Engine](./domain-engine.md)

### Domain Types

The `WeeklyMetricsJSON` contract and all associated types for metrics, alerts, wins, and ingredient breakdowns.

```typescript { .api }
interface WeeklyMetricsJSON {
  restaurant: string;
  restaurantId: string;
  weekStart: string;       // ISO date YYYY-MM-DD
  weekEnd: string;         // ISO date YYYY-MM-DD
  currency: "AUD";
  generatedAt: string;     // ISO datetime
  salesTotal: number;
  foodCostTheoreticalAud: number;
  foodCostRealAud: number;
  foodCostRealPct: number;
  varianceAud: number;
  varianceDirection: "OVER" | "UNDER" | "ON_TARGET";
  dci: "HIGH" | "MEDIUM" | "LOW";
  potentialSavingsAud: number;
  topMarginDrops: MarginDropAlert[];
  wasteFlags: WasteAlert[];
  wins: WinMetric[];
  ingredientBreakdown: IngredientMetric[];
  // ... (see sub-doc for full interface)
}
```

[Domain Types](./domain-types.md)

### Variance Decomposition

Price/usage variance decomposition for each ingredient. Formula: `PriceVariance = (actualPrice - expectedPrice) × actualQty`, `UsageVariance = (actualQty - expectedQty) × expectedPrice`.

```typescript { .api }
function computeIngredientVarianceDecomposition(
  input: IngredientVarianceInput
): IngredientVarianceResult;

function computeVarianceDecomposition(
  ingredients: IngredientVarianceInput[]
): VarianceDecompositionSummary;

function buildDecomposition(
  expectedIngredients: ExpectedIngredient[],
  actualPurchases: ActualPurchase[]
): IngredientVarianceInput[];
```

[Variance Decomposition](./variance-decomposition.md)

### Validation Schemas

Zod schemas for all data inputs: ingredients, recipes, purchases, report generation, sales CSV/JSON.

```typescript { .api }
// Ingredient
const CreateIngredientSchema: z.ZodObject<{
  name: z.ZodString;
  baseUnit: z.ZodEnum<["KG", "G", "L", "ML", "EACH"]>;
  defaultYieldPct: z.ZodDefault<z.ZodCoercedNumber>; // 1-100
  currentPriceAP: z.ZodDefault<z.ZodCoercedNumber>;  // >= 0
  conversions: z.ZodOptional<z.ZodNullable<z.ZodRecord<...>>>;
  isActive: z.ZodDefault<z.ZodBoolean>;
}>;
```

[Validation Schemas](./validation-schemas.md)

### Purchase Normalization

Converts invoice units (box, case, tray, G, ML) to base units (KG, L, EACH).

```typescript { .api }
function normalizeToBaseQuantity(input: NormalizationInput): NormalizationResult;
function computeBaseUnitCost(totalCost: Decimal, baseQuantity: Decimal): Decimal;

class NormalizationError extends Error {}
```

[Purchase Normalization](./purchase-normalization.md)

### Narrative Generation

Generates text narratives (owner and chef reports) via deterministic templates or Claude API.

```typescript { .api }
function generateNarrative(
  metrics: WeeklyMetricsJSON,
  type: "owner" | "chef"
): Promise<string>;

// Direct deterministic generation
function generateOwnerNarrative(metrics: WeeklyMetricsJSON): string;
function generateChefNarrative(metrics: WeeklyMetricsJSON): string;

// Claude API generation
function generateNarrativeClaude(
  metrics: WeeklyMetricsJSON,
  type: "owner" | "chef"
): Promise<string>;
```

[Narrative Generation](./narrative-generation.md)

### Email Delivery

Sends formatted HTML reports to restaurant owners and chefs via Resend, with 3× retry and exponential backoff.

```typescript { .api }
function sendOwnerReport(
  metrics: WeeklyMetricsJSON,
  narrative: string,
  toEmail: string
): Promise<void>;

function sendChefReport(
  metrics: WeeklyMetricsJSON,
  narrative: string,
  toEmail: string
): Promise<void>;
```

[Email Delivery](./email-delivery.md)

### Authentication & Tenant Isolation

Neon Auth integration for server and client components. Tenant isolation ensures all data is scoped to the authenticated user's restaurant.

```typescript { .api }
// Server-side auth
function requireTenantRestaurantId(): Promise<{ restaurantId: string; userId: string }>;
function handleTenantError(error: unknown): NextResponse;
class TenantError extends Error { status: number; }

// Client-side auth
const { signIn, signOut, useSession } = authClient;
```

[Authentication](./authentication.md)

### REST API Routes

Next.js App Router route handlers for ingredients, recipes, purchases, sales, reports, and feedback.

[REST API Routes](./api-routes.md)

### Domain Configuration

Frozen threshold constants used throughout the domain engine.

```typescript { .api }
const RULES: {
  VARIANCE_OVER_THRESHOLD_AUD: 50;
  VARIANCE_UNDER_THRESHOLD_AUD: -50;
  DCI_HIGH_SALES_DAYS: 7;
  DCI_HIGH_PURCHASE_COVERAGE_PCT: 90;
  DCI_MEDIUM_SALES_DAYS: 5;
  DCI_MEDIUM_PURCHASE_COVERAGE_PCT: 70;
  RECIPE_COVERAGE_ABORT_PCT: 30;
  RECIPE_COVERAGE_LOW_PCT: 60;
  RECIPE_COVERAGE_WARNING_PCT: 80;
  WASTE_FLAG_THRESHOLD_PCT: 8;
  RECOVERY_RATE_PRICE: 0.80;
  RECOVERY_RATE_USAGE: 0.70;
  RECOVERY_RATE_WASTE: 0.50;
  TOP_MARGIN_DROPS: 8;
  TOP_WASTE_FLAGS: 8;
  TOP_WINS: 5;
  WIN_THRESHOLD_AUD: -20;
  POTENTIAL_SAVINGS_RECOVERY_RATE: 0.70;
};
```

[Domain Configuration](./domain-config.md)

### Database & Formatters

Prisma client singleton, display formatters, and Tailwind utility.

```typescript { .api }
// Database
const prisma: PrismaClient;

// Formatters
function formatAud(value: number): string;
function formatPct(value: number): string;
function formatKg(value: number): string;
function cn(...inputs: ClassValue[]): string;
```

[Database & Utilities](./database-utilities.md)

## Environment Variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | Prisma pooled connection (Neon) |
| `DIRECT_URL` | Yes (migrations only) | Direct connection for `prisma migrate` |
| `NEON_AUTH_BASE_URL` | Yes | Neon Auth configuration URL |
| `NEON_AUTH_COOKIE_SECRET` | Yes | Cookie signing secret |
| `ANTHROPIC_API_KEY` | No (claude mode only) | Claude API key for narrative generation |
| `NARRATIVE_MODE` | No | "deterministic" (default) or "claude" |
| `RESEND_API_KEY` | Yes (email sending) | Resend email API key |
| `RESEND_FROM_EMAIL` | No | From address (default: "reports@kitchencfo.app") |
