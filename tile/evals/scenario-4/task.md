# Waste Flag Detection and Suppression

Implement waste flag detection within the weekly metrics engine. Flags are raised when an ingredient's actual purchased quantity significantly exceeds theoretical consumption, and suppressed under low-coverage conditions.

## Capabilities { .capabilities }

### Flag waste per ingredient

For each ingredient where the purchased AP quantity exceeds theoretical AP consumption, compute:
- `wastePct = (purchasedAP - theoreticalAP) / purchasedAP × 100`
- `estimatedWasteAud = (purchasedAP - theoreticalAP) × currentPriceAP`

Raise a waste flag when `wastePct > 8` (threshold). Only flag when `purchasedAP > 0`.

### G7: Suppress waste flags on low purchase coverage

When purchase coverage is below 70% (`purchasedIngredientCount / totalIngredients < 0.70`), suppress all waste flags — return an empty `wasteFlags` array regardless of individual ingredient waste.

### Sort and limit waste flags

Sort flags by `estimatedWasteAud` descending. Return up to 8 flags.

### Test cases

- 15 kg purchased, 12.5 kg theoretical, price $20/kg → wastePct ≈ 16.7% > 8% → flagged, estimatedWasteAud=$50 @test
- 13 kg purchased, 12.5 kg theoretical → wastePct ≈ 3.8% < 8% → no flag @test
- 15 kg purchased, 12.5 kg theoretical, but 2 ingredients total and only 1 purchased (50% < 70%) → no flags (G7 suppression) @test
- Zero purchases (empty purchase lines) → no flags (G7: 0/1 = 0% < 70%) @test

## Dependencies { .dependencies }

### kitchen-cfo 0.1.0 { .dependency }

A restaurant financial management domain engine providing weekly food cost calculation, variance analysis, waste detection, and DCI computation.
