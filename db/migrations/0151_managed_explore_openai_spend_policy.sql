-- Managed Explore's only adapter uses OpenAI Agents session budgets. They are best effort and can
-- overshoot or continue without a spend reading. Credit observations and grant flags provide no
-- independently enforceable outer bound. This table serves only that adapter.
BEGIN;

LOCK TABLE sophia.managed_explore_grants IN ACCESS EXCLUSIVE MODE;
-- A worker may hold a prepared response in memory. Stop old senders and let their send leases
-- expire before activating the policy. Taking the grant lock first also fences fresh claims.
DO $$
BEGIN
 IF EXISTS (
  SELECT 1 FROM sophia.outbox o JOIN sophia.managed_explore_dispatch_turns x
   ON (x.project_id,x.turn_id)=(o.project_id,o.managed_explore_turn_id)
  WHERE o.destination='managed_explore.turn' AND o.state='dispatching'
   AND o.lease_until>clock_timestamp() AND x.lease_allows_send
 ) THEN
  RAISE EXCEPTION 'Drain Managed Explore send leases before applying the OpenAI spend policy' USING ERRCODE='55000';
 END IF;
END $$;

UPDATE sophia.managed_explore_grants SET enabled=false WHERE enabled;
ALTER TABLE sophia.managed_explore_grants
 ADD CONSTRAINT managed_explore_openai_agents_hard_spend_required CHECK (NOT enabled);

-- The existing session and turn reservation and dispatch routines require an enabled grant.
-- They retain previous receipts and observe possibly effective work before checking permission
-- for a fresh mutation. Keep the start receipt path reachable even after closing the old grants.
CREATE OR REPLACE FUNCTION sophia.start_managed_explore(p_project uuid, p_entry uuid, p_revision bigint,
 p_route text, p_key text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE actor uuid:=sophia.actor_id(); prior jsonb; s sophia.managed_explore_sessions;
 digest text:=encode(sha256(convert_to(jsonb_build_array('start',p_entry,p_revision,p_route)::text,'UTF8')),'hex');
BEGIN
 IF NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Explore session not found' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 prior:=sophia.managed_explore_prior(p_project,actor,p_key,digest);
 IF prior IS NULL THEN RETURN NULL; END IF;
 s:=sophia.managed_explore_owned_session(p_project,(prior->>'sessionId')::uuid);
 IF s.id IS NULL THEN RAISE EXCEPTION 'Explore session not found' USING ERRCODE='22023'; END IF;
 RETURN prior;
END $$;

CREATE OR REPLACE FUNCTION sophia.managed_explore_funding_view(p_route text)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('routeId',p_route,'label','OpenAI API credits',
  'paidWorkStatus','hard_spend_boundary_unverified')
$$;

-- A held paid request may be checked against its committed receipt without admitting a turn.
CREATE FUNCTION sophia.read_managed_explore_turn_receipt(p_project uuid,p_session uuid,p_key text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; result jsonb;
BEGIN
 s:=sophia.managed_explore_owned_session(p_project,p_session);
 IF s.id IS NULL THEN RAISE EXCEPTION 'Explore session not found' USING ERRCODE='22023'; END IF;
 SELECT jsonb_build_object('turnId',t.id) INTO result
 FROM sophia.managed_explore_requests r
 JOIN sophia.managed_explore_turns t ON t.project_id=r.project_id AND t.id::text=r.receipt->>'turnId'
 WHERE r.project_id=p_project AND r.actor_id=s.founder_id AND r.request_key=p_key AND t.session_id=s.id;
 IF result IS NULL THEN RAISE EXCEPTION 'Explore turn receipt not found' USING ERRCODE='22023'; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION sophia.read_managed_explore_turn_receipt(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_managed_explore_turn_receipt(uuid,uuid,text) TO sophia_api;

COMMIT;
