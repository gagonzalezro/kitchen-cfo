# Build Decomposition Glue Layer

Implement a function that merges expected ingredient consumption (from recipe calculations) with actual purchase data to produce a unified list ready for variance decomposition. Handle two special cases: unmatched ingredients and orphan purchases.

## Capabilities { .capabilities }

### Merge expected with actual

For each expected ingredient, find its matching actual purchase by `ingredientId`. Compute the actual unit price as `totalCost / totalQuantityBaseUnit` (to 4 decimal places). When no purchase exists for an ingredient, set `actualQuantity=0`, `actualUnitPrice=0`, `actualTotalCost=0`.

### Handle orphan purchases

For purchases with no matching expected ingredient, include them in the output with `expectedQuantity=0`, `expectedUnitPrice=0`, `ingredientName="[Unknown Ingredient {id}]"`.

### Output format

Return an array of objects with: `ingredientId`, `ingredientName`, `baseUnit`, `expectedQuantity`, `expectedUnitPrice`, `actualQuantity`, `actualUnitPrice`, `actualTotalCost`.

### Test cases

- 1 expected ingredient with matching purchase → produces 1 result with both expected and actual fields populated @test
- 1 expected ingredient with no matching purchase → actualQuantity=0, actualUnitPrice=0, actualTotalCost=0 @test
- 1 orphan purchase (not in expected list) → included with expectedQuantity=0, expectedUnitPrice=0 @test
- 2 expected + 1 orphan purchase → 3 results total @test

## Dependencies { .dependencies }

### kitchen-cfo 0.1.0 { .dependency }

A restaurant financial management domain engine providing weekly food cost calculation, variance analysis, waste detection, and DCI computation. Includes decomposition building utilities.
