# Narrative Generation

Generates text narratives for weekly reports. Supports two modes: deterministic templates (default, zero-cost) and Claude API (activated via `NARRATIVE_MODE=claude` env var).

## Capabilities

### Generate Narrative (Router)

The primary entry point. Routes to Claude or deterministic based on the `NARRATIVE_MODE` environment variable.

```typescript { .api }
/**
 * Generates a weekly narrative for the given metrics and recipient type.
 * Reads NARRATIVE_MODE env var:
 *   - "deterministic" (default): uses template-based generation
 *   - "claude": attempts Claude API; falls back to deterministic on any error
 *
 * @param metrics - WeeklyMetricsJSON from the domain engine
 * @param type    - "owner" for executive summary, "chef" for kitchen briefing
 * @returns Generated narrative text (≤200 words for owner, ≤180 words for chef)
 */
function generateNarrative(
  metrics: WeeklyMetricsJSON,
  type: "owner" | "chef"
): Promise<string>;
```

**Import:** `import { generateNarrative } from "@/services/llm/generateNarrative";`

**Environment Variables:**
- `NARRATIVE_MODE` — `"deterministic"` (default) or `"claude"`
- `ANTHROPIC_API_KEY` — Required when `NARRATIVE_MODE=claude`

### Generate Owner Narrative (Deterministic)

Template-based owner report generation. Uses a deterministic seed hash for variation consistency.

```typescript { .api }
/**
 * Generates a professional owner executive summary.
 * Tone: professional, direct, financially literate.
 * Structure: DCI warning → opening → key alerts → wins → actions → potential savings.
 * Max ~200 words.
 *
 * Includes DCI warnings:
 * - LOW: "WARNING: Data for this week is significantly incomplete..."
 * - MEDIUM: "Note: Some purchase data is incomplete..."
 *
 * @param metrics - WeeklyMetricsJSON
 * @returns Formatted text narrative (paragraphs separated by \n\n)
 */
function generateOwnerNarrative(metrics: WeeklyMetricsJSON): string;
```

**Import:** `import { generateOwnerNarrative } from "@/services/llm/generateNarrative.deterministic";`

### Generate Chef Narrative (Deterministic)

Template-based chef briefing generation. Avoids blame language.

```typescript { .api }
/**
 * Generates a collaborative chef kitchen briefing.
 * Tone: collaborative, respectful, practical.
 * Forbidden words: "waste", "loss", "failure", "blame", "problem".
 * Use: "opportunity", "adjustment", "variance", "difference", "room to improve".
 * Structure: DCI note (LOW only) → opening → opportunities → wins → weekly focus.
 * Max ~180 words.
 *
 * @param metrics - WeeklyMetricsJSON
 * @returns Formatted text narrative (paragraphs separated by \n\n)
 */
function generateChefNarrative(metrics: WeeklyMetricsJSON): string;
```

**Import:** `import { generateChefNarrative } from "@/services/llm/generateNarrative.deterministic";`

### Generate Narrative (Claude API)

Direct Claude API narrative generation. Not typically called directly — use `generateNarrative` router instead.

```typescript { .api }
/**
 * Generates a narrative using Claude API (claude-3-5-haiku-latest).
 * Settings: max_tokens=400, temperature=0.2.
 * Throws on any error — the router catches and falls back to deterministic.
 *
 * @param metrics - WeeklyMetricsJSON
 * @param type    - "owner" or "chef"
 * @returns Generated narrative text
 * @throws Error if Claude API returns no text content or API call fails
 */
function generateNarrativeClaude(
  metrics: WeeklyMetricsJSON,
  type: "owner" | "chef"
): Promise<string>;
```

**Import:** `import { generateNarrativeClaude } from "@/services/llm/generateNarrative.claude";`

**Requires:** `ANTHROPIC_API_KEY` environment variable.

### Claude API Prompts

Frozen prompt constants for narrative generation.

```typescript { .api }
const OWNER_SYSTEM_PROMPT: string;
// Instructs Claude to write a weekly executive financial summary.
// Rules: exact numbers only, ≤200 words, AUD currency,
// structure: opening/alerts/wins/actions/closing, DCI handling.
// Tone: professional, direct, no emojis, no "I".

const OWNER_USER_PROMPT: (json: string) => string;
// User message factory: "Generate the weekly Owner Report based strictly on this data."
// Appends the WeeklyMetricsJSON as formatted JSON string.

const CHEF_SYSTEM_PROMPT: string;
// Instructs Claude to write a collaborative kitchen operations briefing.
// Rules: exact numbers only, ≤180 words, AUD currency,
// forbidden words, collaborative tone, structure: opening/opportunities/wins/focus.

const CHEF_USER_PROMPT: (json: string) => string;
// User message factory: "Generate the weekly Chef Briefing based strictly on this data."
```

**Import:** `import { OWNER_SYSTEM_PROMPT, OWNER_USER_PROMPT, CHEF_SYSTEM_PROMPT, CHEF_USER_PROMPT } from "@/services/llm/prompts";`

## Narrative Content Structure

### Owner Report Structure

1. **DCI Warning** (if DCI is LOW or MEDIUM)
2. **Opening** (1 of 3 variants, seeded): revenue, food cost %, variance direction
3. **Key Alerts**: top 2 margin drops + up to 2 waste flags (by impact AUD)
4. **Wins**: top 2 positive signals with AUD impact
5. **Actions**: up to 3 concrete actions (supplier pricing, waste audit, food cost target)
6. **Closing**: potential savings AUD if actions executed

### Chef Report Structure

1. **DCI Note** (LOW only)
2. **Opening** (1 of 3 variants, seeded): collaborative tone, revenue and food cost %
3. **Opportunities**: top 2 margin drops + up to 2 waste flags, framed as savings opportunities
4. **Wins**: top 2 items working well
5. **Weekly Focus**: single priority action

## Usage Example

```typescript
import { generateNarrative } from "@/services/llm/generateNarrative";
import type { WeeklyMetricsJSON } from "@/domain/types";

// Generate both narratives in parallel
const [ownerNarrative, chefNarrative] = await Promise.all([
  generateNarrative(metricsJson, "owner"),
  generateNarrative(metricsJson, "chef"),
]);

// narratives are plain text with \n\n paragraph separators
console.log(ownerNarrative);
// "Week ending 2026-01-12: revenue AUD $7,250.00, real food cost 31.5%, AUD $150.00 above theoretical.\n\n..."
```
