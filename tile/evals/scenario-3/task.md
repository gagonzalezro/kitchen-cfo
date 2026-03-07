# Data Confidence Index (DCI)

Implement the DCI computation within the weekly metrics engine. The DCI reflects how reliable the generated report is, based on sales day coverage and purchase data completeness.

## Capabilities { .capabilities }

### Compute DCI level

The DCI level is determined by two independent factors:

1. **Sales coverage**: number of days with sales data (out of 7)
2. **Purchase coverage**: `purchasedIngredientCount / totalActiveIngredients × 100`

DCI levels:
- `"HIGH"` — salesDays ≥ 7 **AND** purchaseCoverage ≥ 90%
- `"MEDIUM"` — salesDays ≥ 5 **AND** purchaseCoverage ≥ 70% (but not HIGH)
- `"LOW"` — anything else

### Report DCI fields

The engine must return:
- `dci` — `"HIGH"`, `"MEDIUM"`, or `"LOW"`
- `dciSalesCoverage` — `salesDaysCount / 7 × 100` (1 decimal)
- `dciPurchaseCoverage` — `purchasedIngredients / totalIngredients × 100` (1 decimal)
- `dciReasons` — array of explanation strings when data is incomplete

### Test cases

- 7 sales days, 1/1 ingredient purchased → `dci="HIGH"`, `dciSalesCoverage=100`, `dciPurchaseCoverage=100` @test
- 5 sales days, 1/1 ingredient purchased → `dci="MEDIUM"` (5 ≥ 5, 100% ≥ 70%, but 5 < 7) @test
- 3 sales days, 1/1 ingredient purchased → `dci="LOW"`, `dciReasons` array is non-empty @test
- 7 sales days, 1/2 ingredients purchased (50% coverage, < 70%) → `dci="LOW"`, `dciPurchaseCoverage=50` @test

## Dependencies { .dependencies }

### kitchen-cfo 0.1.0 { .dependency }

A restaurant financial management domain engine providing weekly food cost calculation, variance analysis, waste detection, and DCI computation.
