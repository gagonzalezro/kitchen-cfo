# Email Delivery

Sends formatted HTML weekly reports to restaurant owners and chefs via the Resend email API. Includes automatic retry with exponential backoff.

**Import:** `import { sendOwnerReport, sendChefReport } from "@/services/email/sendReport";`

**Requires:** `RESEND_API_KEY` environment variable.

## Capabilities

### Send Owner Report

Sends a formatted HTML executive report to the restaurant owner.

```typescript { .api }
/**
 * Sends an HTML owner report email via Resend.
 * Retries up to 3 times with exponential backoff (1s, 2s, 4s).
 *
 * Subject: "Kitchen CFO | Weekly Report | {restaurant} | {weekStart} – {weekEnd}"
 * From: RESEND_FROM_EMAIL env var (default: "reports@kitchencfo.app")
 *
 * @param metrics   - WeeklyMetricsJSON for the report period
 * @param narrative - Generated owner narrative text
 * @param toEmail   - Recipient email address
 * @returns void
 * @throws Error if all 3 retry attempts fail
 */
function sendOwnerReport(
  metrics: WeeklyMetricsJSON,
  narrative: string,
  toEmail: string
): Promise<void>;
```

### Send Chef Report

Sends a formatted HTML kitchen briefing to the head chef.

```typescript { .api }
/**
 * Sends an HTML chef briefing email via Resend.
 * Retries up to 3 times with exponential backoff (1s, 2s, 4s).
 *
 * Subject: "Kitchen CFO | Chef Briefing | {weekStart} – {weekEnd}"
 * From: RESEND_FROM_EMAIL env var (default: "reports@kitchencfo.app")
 *
 * @param metrics   - WeeklyMetricsJSON for the report period
 * @param narrative - Generated chef narrative text
 * @param toEmail   - Recipient email address
 * @returns void
 * @throws Error if all 3 retry attempts fail
 */
function sendChefReport(
  metrics: WeeklyMetricsJSON,
  narrative: string,
  toEmail: string
): Promise<void>;
```

## Usage Example

```typescript
import { sendOwnerReport, sendChefReport } from "@/services/email/sendReport";
import { generateNarrative } from "@/services/llm/generateNarrative";

// Generate narratives
const ownerNarrative = await generateNarrative(metricsJson, "owner");
const chefNarrative = await generateNarrative(metricsJson, "chef");

// Send emails (non-fatal — catch individually)
try {
  if (restaurant.ownerEmail) {
    await sendOwnerReport(metricsJson, ownerNarrative, restaurant.ownerEmail);
  }
} catch (emailErr) {
  console.error("Owner email failed:", emailErr);
  // Report already saved as GENERATED — don't lose narratives
}

try {
  if (restaurant.chefEmail) {
    await sendChefReport(metricsJson, chefNarrative, restaurant.chefEmail);
  }
} catch (emailErr) {
  console.error("Chef email failed:", emailErr);
}
```

## Retry Behavior

The internal `sendWithRetry` function:
- Makes up to 3 attempts
- Backoff: attempt 1 = 1s, attempt 2 = 2s, attempt 3 = 4s
- If all attempts fail, re-throws the last error

## Email Templates

HTML templates are in `src/services/email/templates/`:

- **`ownerReportHtml(metrics: WeeklyMetricsJSON, narrative: string): string`** — Owner report HTML
  - Import: `import { ownerReportHtml } from "@/services/email/templates/ownerReport"`
- **`chefReportHtml(metrics: WeeklyMetricsJSON, narrative: string): string`** — Chef briefing HTML
  - Import: `import { chefReportHtml } from "@/services/email/templates/chefReport"`

## Environment Variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `RESEND_API_KEY` | Yes | — | Resend API key for email delivery |
| `RESEND_FROM_EMAIL` | No | `reports@kitchencfo.app` | From email address |
