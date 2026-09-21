# 10-day grace with writes, then suspended read-only without export

Cutting bookings on non-payment would destroy already-taken reservations and trust. We decided ACTIVE → GRACE 10 days (writes allowed + banner) → SUSPENDED (no creates/changes, agent off, public link unavailable, ledger history always viewable + paywall); export is blocked while suspended but data is never deleted.
