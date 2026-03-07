# Domain Configuration

Frozen threshold constants used throughout the domain engine. Never use magic numbers — always reference `RULES`.

**Import:** `import { RULES } from "@/domain/config/rules";`

## Capabilities

### RULES Constants

```typescript { .api }
const RULES: {
  // Variance direction thresholds (AUD)
  // varianceAud > 50  → "OVER"
  // varianceAud < -50 → "UNDER"
  // -50 to 50         → "ON_TARGET"
  readonly VARIANCE_OVER_THRESHOLD_AUD: 50;
  readonly VARIANCE_UNDER_THRESHOLD_AUD: -50;

  // Data Confidence Index (DCI) thresholds
  // HIGH:   salesDaysCount >= 7  AND dciPurchaseCoverage >= 90
  // MEDIUM: salesDaysCount >= 5  AND dciPurchaseCoverage >= 70
  // LOW:    otherwise
  readonly DCI_HIGH_SALES_DAYS: 7;
  readonly DCI_HIGH_PURCHASE_COVERAGE_PCT: 90;
  readonly DCI_MEDIUM_SALES_DAYS: 5;
  readonly DCI_MEDIUM_PURCHASE_COVERAGE_PCT: 70;

  // Recipe coverage gates
  // < 30%  → ABORT (engine does not run)
  // 30-59% → LOW (DCI forced LOW, partial report)
  // 60-79% → WARNING (engine runs, warning added)
  // >= 80% → NORMAL
  readonly RECIPE_COVERAGE_ABORT_PCT: 30;
  readonly RECIPE_COVERAGE_LOW_PCT: 60;
  readonly RECIPE_COVERAGE_WARNING_PCT: 80;

  // Waste flag threshold
  // Ingredient flagged as waste if (purchased - theoretical) / purchased × 100 > 8%
  readonly WASTE_FLAG_THRESHOLD_PCT: 8;

  // Recoverable margin recovery rates
  // potentialSavings = priceVariance × 80% + usageVariance × 70% + waste × 50%
  // Waste recovery suppressed if dciPurchaseCoverage < 70 (unreliable data)
  readonly RECOVERY_RATE_PRICE: 0.80;
  readonly RECOVERY_RATE_USAGE: 0.70;
  readonly RECOVERY_RATE_WASTE: 0.50;

  // Ranking limits for alerts
  // WeeklyMetricsJSON.topMarginDrops has at most TOP_MARGIN_DROPS entries
  // WeeklyMetricsJSON.wasteFlags has at most TOP_WASTE_FLAGS entries
  // WeeklyMetricsJSON.wins has at most TOP_WINS entries
  readonly TOP_MARGIN_DROPS: 8;
  readonly TOP_WASTE_FLAGS: 8;
  readonly TOP_WINS: 5;

  // Win detection: ingredient is a "win" if varianceAud < WIN_THRESHOLD_AUD
  // (i.e., actual cost is > $20 below theoretical — a cost-saving)
  readonly WIN_THRESHOLD_AUD: -20;

  // Legacy recovery rate (used when no price/usage decomposition available)
  readonly POTENTIAL_SAVINGS_RECOVERY_RATE: 0.70;
} as const;
```

## Decision Rules Summary

| Rule | Threshold | Effect |
|---|---|---|
| Variance OVER | varianceAud > 50 | `varianceDirection = "OVER"` |
| Variance UNDER | varianceAud < -50 | `varianceDirection = "UNDER"` |
| DCI HIGH | salesDays ≥ 7 AND purchaseCoverage ≥ 90% | `dci = "HIGH"` |
| DCI MEDIUM | salesDays ≥ 5 AND purchaseCoverage ≥ 70% | `dci = "MEDIUM"` |
| DCI LOW | otherwise | `dci = "LOW"` |
| Recipe ABORT | coverage < 30% | Engine throws `EngineGuardrailError` |
| Recipe LOW | 30% ≤ coverage < 60% | DCI forced LOW |
| Recipe WARNING | 60% ≤ coverage < 80% | Warning added to `dciReasons` |
| Waste flag | wastePct > 8% (and purchaseCoverage ≥ 70%) | Added to `wasteFlags` |
| Win | ingredientVarianceAud < -20 | Added to `wins` |
| Price recovery | priceVariance > 0 | `× 0.80` → recoverable |
| Usage recovery | usageVariance > 0 | `× 0.70` → recoverable |
| Waste recovery | totalWasteAud > 0 (if coverage ≥ 70%) | `× 0.50` → recoverable |
