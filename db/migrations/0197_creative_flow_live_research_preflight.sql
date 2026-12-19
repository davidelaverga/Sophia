-- CF-LIVE-05B. Verify the signed research scope and promotional funding without
-- admitting an unbound native attempt. The installed Research runtime has no
-- route that is both bound to the 0194 payer and restricted to model calls.
BEGIN;

CREATE TABLE sophia.creative_flow_live_research_reviews (
 project_id uuid NOT NULL,
 resource_id uuid NOT NULL,
 owner_id uuid NOT NULL,
 brief_decision_id uuid NOT NULL,
 scope_sha256 bytea NOT NULL CHECK(octet_length(scope_sha256)=32),
 executor_digest text NOT NULL CHECK(executor_digest ~ '^[a-f0-9]{64}$'),
 review_ref uuid NOT NULL UNIQUE,
 revoked_at timestamptz,
 PRIMARY KEY(resource_id,brief_decision_id),
 FOREIGN KEY(project_id,resource_id,owner_id) REFERENCES sophia.creative_flow_resources(project_id,id,owner_id),
 FOREIGN KEY(project_id,brief_decision_id) REFERENCES sophia.decisions(project_id,id)
);
ALTER TABLE sophia.creative_flow_live_research_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.creative_flow_live_research_reviews FROM PUBLIC,sophia_api,sophia_worker;
CREATE TRIGGER creative_flow_live_research_review_immutable BEFORE UPDATE OR DELETE
 ON sophia.creative_flow_live_research_reviews FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_resource_immutable();

-- The canonical native Brief read resolves the current accepted decision and
-- verifies the bytes of its released Brief and supporting sources. Reviews are
-- tied to an audience and eligibility epoch as well as that exact snapshot.
CREATE FUNCTION sophia.creative_flow_live_research_scope(p_project uuid,p_brief uuid) RETURNS bytea
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT sha256(convert_to(jsonb_build_array(p.audience_revision,p.eligibility_revision,b.brief)::text,'UTF8'))
 FROM sophia.projects p
 CROSS JOIN LATERAL (SELECT sophia.native_static_design_current_brief(p.id,p.mission_revision,p_brief) AS brief) b
 WHERE p.id=p_project AND p.archived_at IS NULL AND b.brief IS NOT NULL
$$;

-- Private prerequisite check. NULL means the current recipient, sources and
-- model exposure are qualified; it confers no execution authority or hold.
CREATE FUNCTION sophia.creative_flow_live_research_preflight(p_conversation uuid,p_brief uuid) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE
 c sophia.conversations; r sophia.creative_flow_resources; g sophia.creative_flow_live_stage_grants;
 scope_digest bytea; cap bigint; why text; quote sophia.creative_flow_operations;
BEGIN
 c:=sophia.conversation_locked(p_conversation);
 PERFORM sophia.conversation_writer(c.project_id);
 IF c.state IS DISTINCT FROM 'open' THEN
  RAISE EXCEPTION 'Research is unavailable here' USING ERRCODE='42501'; END IF;
 PERFORM sophia.conversation_open(c.project_id);

 scope_digest:=sophia.creative_flow_live_research_scope(c.project_id,p_brief);
 IF scope_digest IS NULL THEN RETURN 'brief_unavailable'; END IF;
 SELECT x.* INTO r FROM sophia.creative_flow_resources x
 JOIN sophia.creative_flow_live_payer p ON p.resource_id=x.id
 WHERE (x.project_id,x.owner_id)=(c.project_id,sophia.actor_id()) FOR UPDATE OF x;
 IF NOT FOUND THEN RETURN 'promotional_payer_unverified'; END IF;

 PERFORM 1 FROM sophia.api_accounts WHERE id=r.account_id FOR SHARE;
 cap:=sophia.creative_flow_lock_budget();
 SELECT * INTO g FROM sophia.creative_flow_live_stage_grants WHERE (resource_id,stage)=(r.id,'research') FOR SHARE;
 IF NOT FOUND OR g.route_id<>'research-sol-medium-v1' THEN RETURN 'live_stage_unavailable'; END IF;
 IF NOT EXISTS (
   SELECT 1 FROM sophia.creative_flow_live_research_reviews
   WHERE (project_id,resource_id,owner_id,brief_decision_id)=(c.project_id,r.id,r.owner_id,p_brief)
    AND scope_sha256=scope_digest AND executor_digest=g.executor_digest AND revoked_at IS NULL
   FOR SHARE
 ) THEN RETURN 'review_unavailable'; END IF;

 -- Quote against the same global, payer and stage locks as 0194. In contrast
 -- to a queued operation, the proposed amount is not yet in committed totals.
 quote.id:=gen_random_uuid();
 quote.project_id:=c.project_id;
 quote.actor_id:=r.owner_id;
 quote.resource_id:=r.id;
 quote.stage:='research';
 quote.live_route:=g.route_id;
 quote.live_deadline:=sophia.creative_flow_expiry(g.expiry);
 quote.model_micros:=g.operation_limit_micros;
 quote.tool_micros:=0;
 SELECT x.reason INTO why FROM sophia.creative_flow_live_check(quote) x;
 RETURN coalesce(why,sophia.creative_flow_limit_denial(r,cap,quote.model_micros),CASE
   WHEN sophia.creative_flow_committed(NULL)+quote.model_micros>
     least(g.grant_limit_micros,(SELECT p.external_limit_micros FROM sophia.creative_flow_live_payer p WHERE p.resource_id=r.id))
   THEN 'live_grant_limit' END);
END $$;

CREATE FUNCTION sophia.start_qualified_work_research(p_conversation uuid,p_brief uuid,p_key text,p_question text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE why text;
BEGIN
 IF p_brief IS NULL OR p_key IS NULL OR p_key !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'Invalid Work Research request' USING ERRCODE='22023'; END IF;
 PERFORM sophia.conversation_text(p_question,2000);

 -- Fresh and repeated keys go through the same authority checks. There is no
 -- admitted receipt until a payer-bound model-only executor can take the work.
 why:=sophia.creative_flow_live_research_preflight(p_conversation,p_brief);
 IF why IS NOT NULL THEN
  RAISE EXCEPTION 'No research runtime can use the current Work Research approval' USING ERRCODE='55000'; END IF;
 RAISE EXCEPTION 'No research runtime is bound to the qualified model-only payer' USING ERRCODE='55000';
END $$;

REVOKE ALL ON FUNCTION sophia.creative_flow_live_research_scope(uuid,uuid),
 sophia.creative_flow_live_research_preflight(uuid,uuid),
 sophia.start_qualified_work_research(uuid,uuid,text,text) FROM PUBLIC,sophia_api,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.start_qualified_work_research(uuid,uuid,text,text) TO sophia_api;

COMMIT;
