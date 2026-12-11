-- Order a fresh owner turn and its payer hold or reassignment before the turn is admitted.
-- Existing reservation, launch, receipt and settlement definitions remain in force.
BEGIN;
CREATE FUNCTION sophia.lock_personal_turn_admission(p_payer text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.personal_owner(); held boolean;
BEGIN
 -- The caller fences its epoch first. The recheck can only lock an existing space and its own payer.
 PERFORM 1 FROM sophia.personal_spaces WHERE owner_id=a FOR UPDATE;
 IF NOT FOUND THEN RETURN 'unavailable'; END IF;
 SELECT new_dispatch_held INTO held FROM sophia.personal_companion_payers
 WHERE payer=p_payer AND owner_id=a FOR SHARE;
 IF NOT FOUND THEN RETURN 'unavailable'; END IF;
 RETURN CASE WHEN held THEN 'held' ELSE 'active' END;
END $$;
REVOKE ALL ON FUNCTION sophia.lock_personal_turn_admission(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.lock_personal_turn_admission(text) TO sophia_api;
COMMIT;
