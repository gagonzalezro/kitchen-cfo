# Ingredient Variance Decomposition

Implement a function that decomposes an ingredient's total cost variance into two components: price variance and usage variance, using the standard management accounting formulas.

## Capabilities { .capabilities }

### Standard decomposition formulas

- **Price Variance (PV)** = `(actualUnitPrice - expectedUnitPrice) × actualQuantity`
  - Positive = supplier price increased (unfavourable)
  - Negative = supplier price decreased (favourable)

- **Usage Variance (UV)** = `(actualQuantity - expectedQuantity) × expectedUnitPrice`
  - Positive = overconsumption (unfavourable)
  - Negative = under-consumption (favourable)

- **Total Variance** = `PV + UV`
- **Unexplained** = `actualTotalCost - (expectedQuantity × expectedUnitPrice) - totalVariance`

### Edge cases

- `actualQuantity = 0` → PV = 0, UV = 0, total = 0
- `expectedQuantity = 0` (ingredient not in any recipe) → attribute entire `actualTotalCost` to PV, UV = 0
- `expectedUnitPrice = 0` → PV = 0, attribute entire cost to UV

### Report percentage changes

- `priceChangePct` = `(actualUnitPrice - expectedUnitPrice) / expectedUnitPrice × 100` (0 when expectedUnitPrice is 0)
- `usageChangePct` = `(actualQuantity - expectedQuantity) / expectedQuantity × 100` (0 when expectedQuantity is 0)

### Test cases

- expected: 10 kg @ $20; actual: 11 kg @ $22, cost=$242 → PV=(22-20)×11=$22, UV=(11-10)×20=$20, total=$42, unexplained≈0 @test
- expected: 50 each @ $5; actual: 40 each @ $4.50, cost=$180 → PV=(4.5-5)×40=-$20, UV=(40-50)×5=-$50, total=-$70 @test
- actualQuantity=0 → PV=0, UV=0, total=0 @test
- expectedQuantity=0, actual: 2 kg @ $10, cost=$20 → PV=$20, UV=0 @test

## Dependencies { .dependencies }

### kitchen-cfo 0.1.0 { .dependency }

A restaurant financial management domain engine providing weekly food cost calculation, variance analysis, waste detection, and DCI computation. Includes variance decomposition utilities.
