# Week-over-Week Trend Calculation

Implement week-over-week (WoW) trend calculations within the weekly metrics engine. When previous report data is available, compute three comparison metrics; when absent, leave all three fields undefined.

## Capabilities { .capabilities }

### Compute WoW metrics from previous report

When `previousReport` data is provided, compute:
- `wowSalesChangePct` = `(currentSalesTotal - prevSalesTotal) / prevSalesTotal × 100` (1 decimal). Omit if previous sales total is zero.
- `wowFoodCostPtChange` = `currentFoodCostRealPct - prevFoodCostRealPct` (1 decimal). Percentage point change.
- `wowVarianceAudChange` = `currentVarianceAud - prevVarianceAud` (2 decimals). AUD change.

### Return undefined when no prior data

When `previousReport` is not provided (or null), all three WoW fields must be `undefined` (not null, not zero).

### Test cases

- No previousReport → `wowSalesChangePct`, `wowFoodCostPtChange`, `wowVarianceAudChange` are all `undefined` @test
- Previous: sales=800, FC%=30, variance=40; Current: sales=1000, FC%=33, variance=80 → `wowSalesChangePct=25`, `wowFoodCostPtChange=3`, `wowVarianceAudChange=40` @test
- Previous: sales=1200, FC%=35, variance=100; Current: sales=1000, FC%=33, variance=80 → `wowSalesChangePct≈-16.7`, `wowFoodCostPtChange=-2`, `wowVarianceAudChange=-20` @test
- Previous: sales=0; Current: sales=1000 → `wowSalesChangePct` is `undefined` (skip division by zero) @test

## Dependencies { .dependencies }

### kitchen-cfo 0.1.0 { .dependency }

A restaurant financial management domain engine providing weekly food cost calculation, variance analysis, waste detection, and DCI computation.
