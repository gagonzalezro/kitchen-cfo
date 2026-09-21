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
COMMIT;
-- Before the new migrations, query only columns/tables present in that schema.
-- New PriceAttributionClaim / delivery ledger queries must be added after their design is implemented.
