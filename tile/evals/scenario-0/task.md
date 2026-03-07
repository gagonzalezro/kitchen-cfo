# Weekly Food Cost Metrics Engine

Implement a pure function that computes weekly food cost metrics for a restaurant given raw sales, purchase, and ingredient data.

## Capabilities { .capabilities }

### Calculate theoretical food cost

The theoretical food cost is derived from recipe ingredient consumption multiplied by the ingredient's current price. For each sales line, compute the **as-purchased (AP) quantity** for each recipe ingredient using:

```
AP quantity = EP quantity × recipe factor × sold quantity / (yield% / 100)
```

Sum all ingredient AP quantities across all sales lines, then multiply by `currentPriceAP` to get the theoretical cost in AUD.

- `foodCostTheoreticalAud` = sum of (theoreticalAP × currentPriceAP) for all ingredients
- `foodCostTheoreticalPct` = `foodCostTheoreticalAud / salesTotal × 100`

### Calculate real food cost

The real food cost is the total cost from all purchase lines.

- `foodCostRealAud` = sum of `totalCost` across all purchase lines
- `foodCostRealPct` = `foodCostRealAud / salesTotal × 100`

### Determine variance direction

Variance is `real − theoretical`.

- `varianceAud` = `foodCostRealAud − foodCostTheoreticalAud`
- `variancePct` = `foodCostRealPct − foodCostTheoreticalPct`
- `varianceDirection`:
  - `"OVER"` when `varianceAud > 50`
  - `"UNDER"` when `varianceAud < -50`
  - `"ON_TARGET"` otherwise

### Test cases

- 100 servings of a taco @ $10 each = $1000 revenue; recipe has 0.1 kg EP per serving, 80% yield, price $20/kg; purchased 15 kg @ $22/kg = $330; result: `foodCostTheoreticalAud=250`, `foodCostRealAud=330`, `varianceAud=80`, `varianceDirection="OVER"` @test
- Same setup but 13 kg purchased @ $20 = $260; `varianceAud=10`, `varianceDirection="ON_TARGET"` @test
- Same setup but 8 kg purchased @ $18 = $144; `varianceAud=-106`, `varianceDirection="UNDER"` @test
- Recipe factor 0.5 (combo item), 100 servings, 0.1 EP, 80% yield → AP per serving = 0.0625 kg; 100 servings → 6.25 kg theoretical; `foodCostTheoreticalAud=125`, `foodCostTheoreticalPct=12.5` @test

## Dependencies { .dependencies }

### kitchen-cfo 0.1.0 { .dependency }

A restaurant financial management domain engine providing weekly food cost calculation, variance analysis, waste detection, and DCI computation.
