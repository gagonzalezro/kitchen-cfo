# Performance work — 9 December 2026

## Measurements

A disposable PostgreSQL 17 instance on localhost was populated with synthetic data. No production database was queried. These are single local observations, not production latency predictions or load tests.

- Recipe reimport: 1,000 updates in chunks of 50 took 93 ms using 1,000 individual updates, versus 23 ms using 20 `updateMany` calls when every row shared the same value. Different values cannot be combined into one `updateMany`; improvements depend on the data. The implemented grouping retains the existing per-row path when a chunk contains duplicate IDs.
- Purchase lookup: 20,000 synthetic batches for one restaurant, distributed over 730 dates, returned 189 batches in a seven-day range. `EXPLAIN (ANALYZE, BUFFERS)` used the existing restaurant index and filtered 19,811 rows (0.862 ms execution). A temporary `(restaurantId, invoiceDate)` index yielded an index scan for both predicates (0.042 ms execution). The temporary index was dropped. These synthetic results do not establish the distribution, write cost, or plan on a real dataset; no migration was created.

## Remaining scale limits

The weekly cron has bounded concurrency, but runs in one request with a 300-second limit. Durable, resumable jobs and a safe progress/retry design remain necessary before scaling beyond that budget. The sales and purchase history summaries still aggregate across the tenant to preserve global totals and sort order; response size and application memory are bounded, but database work for those summaries can still grow with history. Legacy requests without `page` retain the original all-history API response for compatibility. Monitor realistic query plans and response times before choosing indexes or precomputed aggregates.
