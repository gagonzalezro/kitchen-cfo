-- Read-only operator diagnostics, not application DB access.
-- psql variables required: restaurant_a, restaurant_b. Use staging connection only.
BEGIN READ ONLY;
SELECT current_database(), current_user;
SELECT id, name, "chainId", "parentId", timezone
FROM "Restaurant" WHERE id IN (:'restaurant_a', :'restaurant_b');
SELECT "restaurantId", "userId", role FROM "UserRestaurant"
WHERE "restaurantId" IN (:'restaurant_a', :'restaurant_b') ORDER BY 1,2;
SELECT "restaurantId", "moduleId", origin, "graceUntil", "validFrom", "validUntil", "suspendedAt", "grantedBy"
FROM "ModuleEntitlement" WHERE "restaurantId" IN (:'restaurant_a', :'restaurant_b');
SELECT "restaurantId", "moduleId", enabled FROM "RestaurantModuleSetting"
WHERE "restaurantId" IN (:'restaurant_a', :'restaurant_b');
SELECT "restaurantId", "moduleId", kind, actor, "createdAt" FROM "ModuleAccessEvent"
WHERE "restaurantId" IN (:'restaurant_a', :'restaurant_b') ORDER BY "createdAt";
SELECT id, "restaurantId", "weekStart", status,
md5("metricsJson"::text) AS metrics_hash, md5("actionsJson"::text) AS actions_hash,
md5("snapshotJson"::text) AS snapshot_hash
FROM "WeeklyReport" WHERE "restaurantId" IN (:'restaurant_a', :'restaurant_b');
SELECT "restaurantId", "weeklyReportId", status, count(*) FROM "ChefAction"
WHERE "restaurantId" IN (:'restaurant_a', :'restaurant_b') GROUP BY 1,2,3;
SELECT "restaurantId", "chefActionId", "methodologyType", "observedOutcome", count(*)
FROM "ActionOutcomeAssessment" WHERE "restaurantId" IN (:'restaurant_a', :'restaurant_b') GROUP BY 1,2,3,4;
SELECT id, "restaurantId", "weekStart", status, step, error, "startedAt", "finishedAt"
FROM "ReportRun" WHERE "restaurantId" IN (:'restaurant_a', :'restaurant_b') ORDER BY "startedAt";
SELECT "restaurantId", "supplierId", "invoiceRef", "invoiceDate", count(*)
FROM "PurchaseBatch" WHERE "restaurantId" IN (:'restaurant_a', :'restaurant_b')
GROUP BY 1,2,3,4 HAVING count(*) > 1;
-- Duplicate business keys require review; null reference alone is not proof of duplication.
-- E01 commercial-admin audit (G2): onboarding creates OWNER since 2026-09-21, so every
-- FOUNDER_ADMIN row must trace to out-of-band provisioning (operator seed or explicit
-- grant). Classify each row as INTERNAL (known operator identity, documented approval)
-- or ONBOARDING (created via /api/restaurants — must be demoted to OWNER per-ID after
-- review; never bulk-demote without identifying the internal operator first).
SELECT ur."restaurantId", r.name AS restaurant_name, ur."userId", u.email, ur.role, ur."createdAt"
FROM "UserRestaurant" ur
LEFT JOIN "Restaurant" r ON r.id = ur."restaurantId"
LEFT JOIN "User" u ON u.id = ur."userId"
WHERE ur.role = 'FOUNDER_ADMIN'
ORDER BY ur."createdAt";
-- Grants without a matching ENTITLEMENT_GRANTED event must not exist (E01 atomicity).
-- Any row here is a P0: preserve evidence, stop automation, fix before pilot.
SELECT e."restaurantId", e."moduleId", e.origin, e."grantedBy", e."createdAt"
FROM "ModuleEntitlement" e
WHERE NOT EXISTS (
  SELECT 1 FROM "ModuleAccessEvent" v
  WHERE v."restaurantId" = e."restaurantId"
    AND v."moduleId" = e."moduleId"
    AND v.kind = 'ENTITLEMENT_GRANTED'
);
COMMIT;
-- Before the new migrations, query only columns/tables present in that schema.
-- New PriceAttributionClaim / delivery ledger queries must be added after their design is implemented.
