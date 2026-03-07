# Recipe Coverage Validation

Implement a function that computes the recipe coverage percentage from sales data and classifies the result into one of four status levels, each with a specific threshold.

## Capabilities { .capabilities }

### Compute coverage percentage

`recipeCoveragePct = mappedRevenue / totalRevenue × 100`, rounded to 1 decimal place.

`mappedRevenue` is the revenue from sales lines that have at least one recipe ingredient mapped.

### Classify coverage status

Return a result object with:
- `recipeCoveragePct` — computed percentage
- `status` — one of: `"ABORT"`, `"LOW"`, `"WARNING"`, `"NORMAL"`
- `reason` — optional explanation string (required for non-NORMAL statuses)

Status thresholds:
- `"ABORT"` — coverage < 30%
- `"LOW"` — 30% ≤ coverage < 60%
- `"WARNING"` — 60% ≤ coverage < 80%
- `"NORMAL"` — coverage ≥ 80%

Also return `"ABORT"` with a reason when `totalRevenue <= 0`.

### Test cases

- mappedRevenue=1000, totalRevenue=1000 → status=`"NORMAL"`, pct=100.0 @test
- mappedRevenue=700, totalRevenue=1000 → status=`"WARNING"`, pct=70.0, reason string is present @test
- mappedRevenue=400, totalRevenue=1000 → status=`"LOW"`, pct=40.0, reason string is present @test
- mappedRevenue=200, totalRevenue=1000 → status=`"ABORT"`, pct=20.0, reason string is present @test

## Dependencies { .dependencies }

### kitchen-cfo 0.1.0 { .dependency }

A restaurant financial management domain engine providing weekly food cost calculation, variance analysis, waste detection, and DCI computation. Includes recipe coverage validation for gating engine execution.
