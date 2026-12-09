-- The Personal ledger records an internal payer, not the credential's external billing identity or hard limit.
-- Hold new effects by default for historical and new payers, while preserving ownership and all usage.
-- Only the operator's existing payer-table privilege can change this hold. It is not a provider qualification.
BEGIN;
ALTER TABLE sophia.personal_companion_payers ADD COLUMN new_dispatch_held boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION sophia.personal_companion_admitted(p_payer text, p_owner uuid) RETURNS boolean LANGUAGE sql STABLE
SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(SELECT FROM sophia.personal_companion_payers WHERE payer=p_payer AND owner_id=p_owner AND NOT new_dispatch_held) $$;

-- Reserve `p_micros` for the caller's call `p_call` on `p_payer`, before the provider is asked: 'reserved', or why
-- nothing may be asked ('not_admitted', also for a caller who is not the payer's enrolled owner, 'held' while a call of the payer is unresolved, 'exhausted', 'not_current' for a
-- call from before an erasure or not begun). A call reserves once.
CREATE OR REPLACE FUNCTION sophia.reserve_personal_companion(p_call uuid, p_payer text, p_route text, p_micros bigint)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.personal_owner(); e bigint; allowance bigint; enrolled uuid; spent bigint;
BEGIN
 IF p_micros IS NULL OR p_micros<=0 THEN RAISE EXCEPTION 'A reservation is a positive amount' USING ERRCODE='22023'; END IF;
 -- The owner's space first, as an erasure takes it (#435 4304290365): the epoch read here stays current until this
 -- reservation commits, so an erasure is wholly before it (not_current) or after it; then the payer (space, payer).
 PERFORM sophia.personal_hold();
 SELECT c.epoch INTO e FROM sophia.personal_companion_calls c WHERE c.owner_id=a AND c.call_id=p_call;
 IF NOT FOUND OR e<>coalesce((SELECT s.epoch FROM sophia.personal_spaces s WHERE s.owner_id=a),0) THEN
  RETURN 'not_current';
 END IF;
 -- One payer's reservations are taken in turn, so two calls can't both fit the last of an allowance.
 SELECT allowance_micros, owner_id INTO allowance, enrolled FROM sophia.personal_companion_payers
  WHERE payer=p_payer AND NOT new_dispatch_held FOR UPDATE;
 IF NOT FOUND OR enrolled<>a THEN RETURN 'not_admitted'; END IF;
 IF EXISTS(SELECT FROM sophia.personal_companion_usage WHERE call_id=p_call) THEN
  RAISE EXCEPTION 'This call already reserved' USING ERRCODE='23505';
 END IF;
 IF EXISTS(SELECT FROM sophia.personal_companion_usage WHERE payer=p_payer AND state IN ('reserved','uncertain')) THEN
  RETURN 'held';
 END IF;
 SELECT coalesce(sum(CASE state WHEN 'settled' THEN used_micros WHEN 'released' THEN 0 ELSE reserved_micros END),0)
  INTO spent FROM sophia.personal_companion_usage WHERE payer=p_payer;
 IF spent+p_micros>allowance THEN RETURN 'exhausted'; END IF;
 INSERT INTO sophia.personal_companion_usage(call_id,owner_id,payer,route_id,epoch,state,reserved_micros)
  VALUES(p_call,a,p_payer,p_route,e,'reserved',p_micros);
 RETURN 'reserved';
END $$;

-- Recheck the hold and cap under the payer lock before issuing a grant for external work.
-- Already-issued launches and their subsequent settlement keep the original authority and current protocols.
CREATE OR REPLACE FUNCTION sophia.begin_personal_answer_launch(p_call uuid, p_claim uuid, p_digest text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE a uuid:=sophia.personal_owner(); l sophia.personal_answer_launches; t sophia.personal_turns;
 k sophia.personal_answer_controls; d sophia.personal_input_decisions; u sophia.personal_companion_usage; e bigint;
 why text; allowance bigint; committed_micros numeric;
BEGIN
 PERFORM sophia.personal_hold();
 SELECT * INTO l FROM sophia.personal_answer_launches WHERE call_id=p_call AND owner_id=a FOR UPDATE;
 IF NOT FOUND THEN RETURN 'not_tagged'; END IF;
 IF l.state='launching' THEN RETURN 'already_launched'; END IF;
 IF l.state='denied' THEN RETURN 'withdrawn'; END IF;
 IF l.state='refused' THEN RETURN 'refused'; END IF;
 e:=coalesce((SELECT s.epoch FROM sophia.personal_spaces s WHERE s.owner_id=a),0);
 IF p_digest IS DISTINCT FROM l.execution_digest THEN why:='execution_changed';
 ELSIF l.epoch<>e THEN why:='not_current';
 ELSE
  SELECT * INTO t FROM sophia.personal_turns WHERE owner_id=a AND id=l.turn_id;
  IF NOT FOUND OR t.reply<>'pending' OR t.answering_claim IS DISTINCT FROM p_claim THEN why:='not_current'; END IF;
 END IF;
 IF why IS NULL AND l.input_id IS NOT NULL THEN
  SELECT * INTO k FROM sophia.personal_answer_controls WHERE owner_id=a AND input_id=l.input_id;
  IF coalesce(k.state,'active')<>'active' OR coalesce(k.revision,0)<>l.control_revision THEN why:='withdrawn';
  ELSE
   SELECT * INTO d FROM sophia.personal_input_decisions WHERE owner_id=a AND input_id=l.input_id
    ORDER BY seq DESC LIMIT 1;
   IF NOT FOUND OR d.outcome<>'admitted' OR d.turn_id<>l.turn_id OR d.epoch<>e
    OR d.profile IS DISTINCT FROM l.execution THEN why:='not_admitted'; END IF;
  END IF;
 END IF;
 IF why IS NULL THEN
  -- The payer's authority, its row held from here to COMMIT: the space first, then the payer (0073's order).
  SELECT allowance_micros INTO allowance FROM sophia.personal_companion_payers
   WHERE payer=l.execution->>'payer' AND owner_id=a AND NOT new_dispatch_held FOR UPDATE;
  IF NOT FOUND THEN why:='not_admitted'; END IF;
 END IF;
 IF why IS NULL THEN
  SELECT * INTO u FROM sophia.personal_companion_usage WHERE call_id=p_call AND owner_id=a;
  IF NOT FOUND OR u.state<>'reserved' OR u.payer<>l.execution->>'payer' OR u.route_id<>l.execution->>'routeId' THEN
   why:='not_reserved'; END IF;
 END IF;
 IF why IS NULL THEN
  -- A reservation was made at an earlier snapshot. Recheck the current allowance under the same payer lock
  -- before granting the external effect. Include this reservation in the total and hold unknown usage.
  SELECT coalesce(sum(CASE state WHEN 'settled' THEN used_micros ELSE reserved_micros END),0)
   INTO committed_micros FROM sophia.personal_companion_usage
   WHERE payer=u.payer AND state IN ('settled','reserved','uncertain');
  IF committed_micros>allowance THEN why:='allowance_reduced'; END IF;
 END IF;
 IF why IS NULL THEN
  UPDATE sophia.personal_answer_launches SET state='launching', decided_at=pg_catalog.clock_timestamp()
   WHERE call_id=p_call;
  RETURN 'granted';
 END IF;
 UPDATE sophia.personal_answer_launches SET state='refused', refused_reason=why, decided_at=pg_catalog.clock_timestamp()
  WHERE call_id=p_call;
 PERFORM sophia.release_personal_companion(p_call,'refused_before_launch');
 RETURN CASE WHEN why='withdrawn' THEN 'withdrawn' ELSE 'refused' END;
END $$;
-- A53 operation receipts are recoverable even when this owner can no longer start an answer.
-- Use a read snapshot of the owner's epoch and key. A missing receipt never creates a space or appends a decision.
CREATE FUNCTION sophia.personal_answer_replay(p_key text,p_epoch bigint,p_operation text,p_semantic jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF p_epoch IS DISTINCT FROM coalesce((SELECT epoch FROM sophia.personal_spaces WHERE owner_id=sophia.personal_owner()),0) THEN
  RAISE EXCEPTION 'Stale request: what it wrote has since been erased' USING ERRCODE='40001'; END IF;
 RETURN sophia.personal_prior(p_key,p_operation,p_semantic);
END $$;
REVOKE ALL ON FUNCTION sophia.personal_answer_replay(text,bigint,text,jsonb) FROM PUBLIC;

CREATE FUNCTION sophia.replay_personal_answer_send(p_key text,p_epoch bigint,p_text text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.personal_answer_replay(p_key,p_epoch,'send_answer_input',jsonb_build_object(
  'text',sophia.personal_digest(sophia.personal_text(p_text,4000)),'answerContract','personal_answer_v1','contractVersion',1))
$$;
CREATE FUNCTION sophia.replay_personal_answer_retry(p_key text,p_epoch bigint,p_input uuid,p_expected integer) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.personal_answer_replay(p_key,p_epoch,'retry_answer_input',jsonb_build_object(
  'inputId',p_input,'expectedSeq',sophia.personal_answer_expected(p_expected)))
$$;
REVOKE ALL ON FUNCTION sophia.replay_personal_answer_send(text,bigint,text),
 sophia.replay_personal_answer_retry(text,bigint,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.replay_personal_answer_send(text,bigint,text),
 sophia.replay_personal_answer_retry(text,bigint,uuid,integer) TO sophia_api;

COMMIT;
