# Purchase Unit Normalization

Implement a function that converts purchase quantities from invoice units to the ingredient's base unit. The conversion follows a strict priority order and throws a typed error when no conversion path exists.

## Capabilities { .capabilities }

### Three-tier conversion priority

Apply conversions in this exact priority order:

1. **Custom conversion**: If `invoiceUnit` is provided and matches a key in `ingredientConversions`, apply `quantityAP × factor`. The lookup is case-insensitive on the invoice unit key.
2. **Standard sub-unit**: If `unit` is `"G"` and `ingredientBaseUnit` is `"KG"`, multiply by 0.001. If `unit` is `"ML"` and `ingredientBaseUnit` is `"L"`, multiply by 0.001.
3. **Direct match**: If `unit` matches `ingredientBaseUnit` (case-insensitive), pass through unchanged.
4. **No path**: Throw a typed `NormalizationError` with a descriptive message.

### Compute base unit cost

`baseUnitCost = totalCost / baseQuantity` (4 decimal places, half-up rounding). Returns 0 when baseQuantity is 0.

### Return shape

Return an object with:
- `baseQuantity` — Decimal instance
- `baseUnitCost` — Decimal instance
- `normalized` — `true` if a conversion was applied, `false` for direct match
- `conversionNote` — optional string (present when a conversion was applied)

### Test cases

- unit="KG", ingredientBaseUnit="KG", qty=5, cost=100 → baseQuantity=5, baseUnitCost=20, normalized=false @test
- unit="G", ingredientBaseUnit="KG", qty=500, cost=10 → baseQuantity=0.5, baseUnitCost=20, normalized=true @test
- invoiceUnit="box", ingredientConversions={box: 5}, qty=3, cost=90 → baseQuantity=15, baseUnitCost=6, normalized=true, conversionNote includes "box" @test
- unit="PALLET", ingredientBaseUnit="KG", no conversions → throws NormalizationError @test

## Dependencies { .dependencies }

### kitchen-cfo 0.1.0 { .dependency }

A restaurant financial management domain engine providing weekly food cost calculation, variance analysis, waste detection, and DCI computation. Includes purchase normalization utilities.
