# Purchase matcher performance — 15 December 2026

`./node_modules/.bin/tsx scripts/performance/matcher-benchmark.ts` compares the original matcher with the prepared catalogue matcher. The fixture is synthetic: 1,000 ingredients, two aliases each, and 200 distinct invoice lines. Five sequential runs on the local machine included catalogue preparation, and verified the SHA-256 digest of all match outputs.

- Original median: 276.2 ms.
- Prepared median: 19.7 ms (14.1× in this single local run).
- Both digests: `a14698271b9a2813afd32c1dab317597012250803b2a9ea2434f929a0a85155a`.

Timings vary by machine and data. This measures only matching, not file parsing, database access, network, rendering, or full invoice upload. It is not evidence of a 100× application-wide improvement.

The matcher is prepared per invoice using that invoice's restaurant catalogue; the last scored name is retained only within that instance to avoid a second scan during normalization fallback. Differential tests compare all candidates, ordering, scores and classifications against the original implementation. Purchase preparation also tests the fallback to a different ingredient and decimal totals.
