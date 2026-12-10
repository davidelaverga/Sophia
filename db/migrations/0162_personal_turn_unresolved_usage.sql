-- Keep new Personal inputs off the same enrolled payer while its earlier usage needs reconciliation.
BEGIN;
CREATE FUNCTION sophia.personal_turn_admission_status(p_payer text) RETURNS text
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 -- 0021 abandons registrations at two minutes. A locked admission can wait across that cutoff.
 WITH cutoff AS (SELECT clock_timestamp()-interval '2 minutes' AS abandoned_before)
 SELECT coalesce((
  SELECT CASE WHEN p.new_dispatch_held OR EXISTS(
   SELECT FROM sophia.personal_companion_usage u
   WHERE u.payer=p.payer AND (
    u.state='uncertain' OR (u.state='reserved' AND NOT EXISTS(
     -- A live registration in the owner's current space can drain the existing queue in order.
     SELECT FROM sophia.personal_companion_calls c
     WHERE c.call_id=u.call_id AND c.owner_id=u.owner_id AND c.owner_id=p.owner_id
      AND c.epoch=u.epoch AND c.epoch=coalesce(s.epoch,0)
      AND c.started_at>(SELECT abandoned_before FROM cutoff)
    ))
   )
  ) THEN 'held' ELSE 'active' END
  FROM sophia.personal_companion_payers p
  LEFT JOIN sophia.personal_spaces s ON s.owner_id=p.owner_id
  WHERE p.payer=p_payer AND p.owner_id=sophia.personal_owner()
 ),'unavailable')
$$;
REVOKE ALL ON FUNCTION sophia.personal_turn_admission_status(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.personal_turn_admission_status(text) TO sophia_api;

CREATE OR REPLACE FUNCTION sophia.lock_personal_turn_admission(p_payer text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.personal_owner();
BEGIN
 -- As in 0159, the caller fences its epoch first. Reserve, hold and reconciliation serialize on this payer.
 PERFORM FROM sophia.personal_spaces WHERE owner_id=a FOR UPDATE;
 IF NOT FOUND THEN RETURN 'unavailable'; END IF;
 PERFORM FROM sophia.personal_companion_payers WHERE payer=p_payer AND owner_id=a FOR SHARE;
 IF NOT FOUND THEN RETURN 'unavailable'; END IF;
 -- A separate statement in this volatile function sees any ledger transition committed while the lock was waiting.
 RETURN sophia.personal_turn_admission_status(p_payer);
END $$;
COMMIT;
