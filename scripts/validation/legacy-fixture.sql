INSERT INTO "Restaurant" (id, name, "updatedAt", "onboardingState") VALUES
('validation-a', 'Validation A', NOW(), '{"step":"complete"}'),
('validation-b', 'Validation B', NOW(), '{"step":"imports"}');
INSERT INTO "WeeklyReport" (id, "restaurantId", "weekStart", "weekEnd", "metricsJson", "status") VALUES
('legacy-report', 'validation-a', '2026-09-07', '2026-09-13', '{"totalWasteAud":42,"varianceAud":null,"potentialSavingsAud":12}', 'SENT');
INSERT INTO "ChefAction" (id, "restaurantId", "weeklyReportId", "actionKey", title, status, "updatedAt") VALUES
('pending-action', 'validation-a', 'legacy-report', 'pending', 'Review price', 'PENDING', NOW()),
('done-action', 'validation-a', 'legacy-report', 'done', 'Check invoice', 'DONE', NOW()),
('verified-action', 'validation-a', 'legacy-report', 'verified', 'Legacy closure', 'VERIFIED', NOW()),
('skipped-action', 'validation-a', 'legacy-report', 'skipped', 'Skipped', 'SKIPPED', NOW());
INSERT INTO "ModuleEntitlement" (id, "restaurantId", "moduleId", "graceUntil", "updatedAt") VALUES
('legacy-entitlement', 'validation-a', 'BOOKINGS', '2026-10-01', NOW());
INSERT INTO "FeatureFlag" (id, description, "defaultOn", category) VALUES
('module.prep', 'Prep availability', true, 'module');
INSERT INTO "RestaurantFeatureFlag" (id, "restaurantId", "flagId", enabled, "updatedAt") VALUES
('legacy-flag', 'validation-b', 'module.prep', true, NOW());
CREATE TABLE validation_before AS
SELECT 'Restaurant' AS kind, id, to_jsonb(r) AS value FROM "Restaurant" r
UNION ALL SELECT 'WeeklyReport', id, to_jsonb(r) FROM "WeeklyReport" r
UNION ALL SELECT 'ChefAction', id, to_jsonb(r) FROM "ChefAction" r
UNION ALL SELECT 'ModuleEntitlement', id, to_jsonb(r) FROM "ModuleEntitlement" r
UNION ALL SELECT 'RestaurantFeatureFlag', id, to_jsonb(r) FROM "RestaurantFeatureFlag" r;
