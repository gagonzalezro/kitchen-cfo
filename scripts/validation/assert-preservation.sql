DO $$
DECLARE before_row RECORD; after_row JSONB;
BEGIN
  FOR before_row IN SELECT * FROM validation_before LOOP
    EXECUTE format('SELECT to_jsonb(t) FROM %I t WHERE id = $1', before_row.kind)
      INTO after_row USING before_row.id;
    IF after_row IS NULL OR NOT after_row @> before_row.value THEN
      RAISE EXCEPTION 'Historical row changed: %/%', before_row.kind, before_row.id;
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM "ModuleEntitlement" WHERE "restaurantId" = 'validation-b') THEN
    RAISE EXCEPTION 'Unexpected automatic grant';
  END IF;
  IF (SELECT "executionStatus"::text FROM "ChefAction" WHERE id = 'verified-action') <> 'COMPLETED' THEN
    RAISE EXCEPTION 'Legacy execution was not preserved';
  END IF;
END $$;
DROP TABLE validation_before;
