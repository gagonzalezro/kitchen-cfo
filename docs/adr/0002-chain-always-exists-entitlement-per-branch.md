# Chain always exists, entitlement per branch

Single restaurants must become chains without migration or data loss, and each branch keeps its own ledger isolated by restaurantId. We decided every restaurant belongs to a Chain from day one (single = chain of one); new branches reuse the chainId and inherit chain defaults, while entitlements and capacity stay per restaurantId and the parent only aggregates by query.
