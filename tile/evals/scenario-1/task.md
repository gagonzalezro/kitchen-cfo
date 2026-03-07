# Sales Revenue Guardrail

Implement a guardrail check that prevents the weekly metrics engine from running when total sales revenue is zero or negative, throwing a typed error with a machine-readable code.

## Capabilities { .capabilities }

### Throw typed error on zero revenue

When the sum of all sales line revenues is zero or negative, throw a typed error class with:
- A `code` property set to `"ABORT_SALES"`
- A descriptive `message` string
- The error class should extend `Error` and have a `name` property

The check must fire before any food cost calculations occur.

### Pass through for positive revenue

When total revenue is positive (even $0.01), the function proceeds normally and no error is thrown.

### Test cases

- Sales lines with all zero revenues → throws the typed error with code `"ABORT_SALES"` @test
- Single sales line with revenue = 0 → throws the typed error with code `"ABORT_SALES"` @test
- Empty sales lines array → throws the typed error with code `"ABORT_SALES"` @test
- Sales line with revenue = 1000 → does not throw, returns a result object @test

## Dependencies { .dependencies }

### kitchen-cfo 0.1.0 { .dependency }

A restaurant financial management domain engine providing weekly food cost calculation, variance analysis, waste detection, and DCI computation. Includes guardrail error handling for invalid states.
