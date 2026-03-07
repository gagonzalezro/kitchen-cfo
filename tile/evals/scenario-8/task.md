# Recoverable Margin Calculation

Implement a function that estimates how much of the food cost overrun is potentially recoverable. Recovery rates differ per source: supplier price issues are more recoverable than operational waste.

## Capabilities { .capabilities }

### Apply differential recovery rates

Compute recoverable amounts from three sources:
- **Price variance**: recoverable = `priceVariance × 0.80` (80% recovery rate)
- **Usage variance**: recoverable = `usageVariance × 0.70` (70% recovery rate)
- **Waste**: recoverable = `wasteAud × 0.50` (50% recovery rate)

`totalRecoverableAud` = sum of the three recoverable amounts.

### Only count positive variances (losses)

Only positive input values represent losses that can be recovered. Negative values (favourable variances / gains) contribute 0 to recoverable amounts. Use `max(0, input)` for each source before applying the recovery rate.

### Suppress waste recovery on low coverage

When `purchaseCoverageIsLow` is `true`, set `recoverableFromWasteAud = 0` regardless of the waste input. The purchase data is too unreliable to base waste recovery on.

### Test cases

- priceVar=100, usageVar=100, wasteAud=100, coverageLow=false → recoverableFromPrice=80, recoverableFromUsage=70, recoverableFromWaste=50, total=200 @test
- priceVar=-50, usageVar=-30, wasteAud=-10, coverageLow=false → all zero (no recoverable losses) @test
- priceVar=100, usageVar=100, wasteAud=200, coverageLow=true → recoverableFromWaste=0, total=150 (80+70) @test
- priceVar=200, usageVar=-100, wasteAud=50, coverageLow=false → recoverableFromPrice=160, recoverableFromUsage=0, recoverableFromWaste=25, total=185 @test

## Dependencies { .dependencies }

### kitchen-cfo 0.1.0 { .dependency }

A restaurant financial management domain engine providing weekly food cost calculation, variance analysis, waste detection, and DCI computation. Includes recoverable margin financial calculations.
