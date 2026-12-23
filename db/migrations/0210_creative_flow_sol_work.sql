-- CF-R54. Newly approved owner-metered Sol Research and Prototype in one saved Work.
-- Preserve the existing promotional rules, historical routes and service access.
BEGIN;

CREATE TABLE sophia.creative_flow_sol_work (
 resource_id uuid PRIMARY KEY,
 project_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 conversation_id uuid NOT NULL,
 membership_revision bigint NOT NULL CHECK(membership_revision>0),
 settings_revision bigint NOT NULL CHECK(settings_revision>0),
 approval_ref uuid NOT NULL UNIQUE,
 cap_micros bigint NOT NULL CHECK(cap_micros BETWEEN 1 AND 3000000),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at) AND expires_at<='2027-01-09 23:00:00+00'),
 revoked_at timestamptz,
 FOREIGN KEY(project_id,resource_id,actor_id) REFERENCES sophia.creative_flow_resources(project_id,id,owner_id),
 FOREIGN KEY(project_id,conversation_id) REFERENCES sophia.conversations(project_id,id)
);
CREATE UNIQUE INDEX creative_flow_sol_work_current ON sophia.creative_flow_sol_work(project_id)
 WHERE revoked_at IS NULL;
ALTER TABLE sophia.creative_flow_sol_work ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.creative_flow_sol_work FROM PUBLIC,sophia_api,sophia_worker;
CREATE TRIGGER creative_flow_sol_work_immutable BEFORE UPDATE OR DELETE
 ON sophia.creative_flow_sol_work FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_resource_immutable();

CREATE FUNCTION sophia.creative_flow_sol_scope_current(s sophia.creative_flow_sol_work,r sophia.creative_flow_resources)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF s.resource_id IS NULL OR r.id IS DISTINCT FROM s.resource_id OR s.revoked_at IS NOT NULL
  OR r.revoked_at IS NOT NULL OR r.no_cash_evidence_ref IS NOT NULL
  OR r.funding_limit_micros IS DISTINCT FROM s.cap_micros
  OR (s.expires_at<=sophia.creative_flow_expiry(r.expiry_evidence)) IS NOT TRUE
  OR EXISTS(SELECT 1 FROM sophia.creative_flow_live_payer p WHERE p.resource_id=r.id)
  OR EXISTS(SELECT 1 FROM sophia.creative_flow_simulated_resources x WHERE x.resource_id=r.id)
  OR EXISTS(SELECT 1 FROM sophia.api_connections x WHERE x.account_id=r.account_id) THEN RETURN false; END IF;
 RETURN s.expires_at>clock_timestamp() AND EXISTS(SELECT 1 FROM sophia.projects p
 JOIN sophia.conversations c ON (c.project_id,c.id,c.created_by)=(p.id,s.conversation_id,s.actor_id)
 JOIN sophia.conversation_settings t ON (t.project_id,t.revision)=(p.id,s.settings_revision)
 JOIN sophia.project_members m ON (m.project_id,m.actor_id,m.revision)=(p.id,s.actor_id,s.membership_revision)
 JOIN sophia.api_accounts a ON (a.id,a.owner_id)=(r.account_id,s.actor_id)
 WHERE (p.id,p.created_by)=(s.project_id,s.actor_id) AND p.archived_at IS NULL
  AND m.active AND m.role='admin' AND c.state='open' AND t.state='enabled' AND c.policy=t.policy
  AND (a.provider,a.category,a.provenance)=('openai','api','owner_declared')
  AND a.total_cap_usd*1000000>=s.cap_micros
  AND NOT EXISTS(SELECT FROM sophia.project_members x WHERE x.project_id=p.id AND x.active AND x.actor_id<>m.actor_id));
END $$;

CREATE FUNCTION sophia.creative_flow_sol_work_enroll() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.creative_flow_resources;
BEGIN
 PERFORM 1 FROM sophia.projects WHERE id=NEW.project_id FOR UPDATE;
 SELECT * INTO STRICT r FROM sophia.creative_flow_resources WHERE id=NEW.resource_id FOR UPDATE;
 PERFORM sophia.creative_flow_lock_payer_account(r.account_id);
 IF NOT sophia.creative_flow_sol_scope_current(NEW,r)
  OR EXISTS(SELECT 1 FROM sophia.creative_flow_operations o WHERE o.resource_id=r.id)
  OR EXISTS(SELECT 1 FROM sophia.creative_flow_live_stage_grants g WHERE g.resource_id=r.id)
  OR EXISTS(SELECT 1 FROM sophia.creative_flow_live_payer p
   JOIN sophia.creative_flow_resources legacy ON legacy.id=p.resource_id
   WHERE legacy.project_id=r.project_id AND p.revoked_at IS NULL)
 THEN RAISE EXCEPTION 'Invalid owner-metered Creative Flow Work enrollment' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_sol_work_enroll BEFORE INSERT
 ON sophia.creative_flow_sol_work FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_sol_work_enroll();

-- The same stage table references either immutable owner terms or legacy promotional terms.
-- Old rows retain all values, and a promotional payer cannot be added to an owner-metered resource.
ALTER TABLE sophia.creative_flow_live_stage_grants DROP CONSTRAINT creative_flow_live_stage_grants_resource_id_fkey;
ALTER TABLE sophia.creative_flow_live_stage_grants ADD CONSTRAINT creative_flow_live_stage_grants_resource_id_fkey
 FOREIGN KEY(resource_id) REFERENCES sophia.creative_flow_resources(id);

CREATE FUNCTION sophia.creative_flow_stage_payer() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.creative_flow_sol_work;
BEGIN
 SELECT * INTO s FROM sophia.creative_flow_sol_work WHERE resource_id=NEW.resource_id FOR SHARE;
 IF TG_TABLE_NAME='creative_flow_live_payer' THEN
  IF s.resource_id IS NOT NULL THEN
   RAISE EXCEPTION 'An owner-metered resource cannot become promotional' USING ERRCODE='42501'; END IF;
 ELSIF s.resource_id IS NULL THEN
  IF NOT EXISTS(SELECT 1 FROM sophia.creative_flow_live_payer p WHERE p.resource_id=NEW.resource_id)
  THEN RAISE EXCEPTION 'No qualified payer for stage grant' USING ERRCODE='23503'; END IF;
 ELSIF s.revoked_at IS NOT NULL OR sophia.creative_flow_expiry(NEW.expiry)>s.expires_at
  OR NEW.grant_limit_micros>s.cap_micros
  OR (NEW.stage,NEW.route_id) NOT IN (
   ('research','creative-flow-research-model-v1'),('prototype','creative-flow-finch-prototype-v1'))
 THEN RAISE EXCEPTION 'Stage grant exceeds owner-metered Work terms' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_stage_payer BEFORE INSERT ON sophia.creative_flow_live_stage_grants
 FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_stage_payer();
CREATE TRIGGER creative_flow_stage_payer BEFORE INSERT ON sophia.creative_flow_live_payer
 FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_stage_payer();

-- Include owner terms in account isolation. Existing and unresolved exposure still blocks reuse on revocation.
DO $$
DECLARE d text; seam text:=$a$ SELECT EXISTS($a$;
BEGIN
 d:=pg_get_functiondef('sophia.creative_flow_payer_isolated(uuid)'::regprocedure);
 IF (length(d)-length(replace(d,seam,'')))/length(seam)<>1 THEN RAISE EXCEPTION 'Payer isolation seam changed'; END IF;
 EXECUTE replace(d,seam,$a$ SELECT EXISTS(
  SELECT FROM sophia.creative_flow_sol_work sw JOIN sophia.creative_flow_resources cr ON cr.id=sw.resource_id
  WHERE cr.account_id=p_account AND (sw.revoked_at IS NULL OR EXISTS(
   SELECT FROM sophia.creative_flow_operations q WHERE q.resource_id=sw.resource_id
    AND q.state IN ('queued','claimed','uncertain'))))
 OR EXISTS($a$);
END $$;

CREATE FUNCTION sophia.creative_flow_live_funding_denial(r sophia.creative_flow_resources,o sophia.creative_flow_operations,p_live boolean)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.creative_flow_sol_work;
BEGIN
 SELECT * INTO s FROM sophia.creative_flow_sol_work WHERE resource_id=r.id FOR SHARE;
 IF NOT FOUND THEN RETURN sophia.creative_flow_funding_denial(r,clock_timestamp()); END IF;
 IF NOT p_live OR o.stage NOT IN ('research','prototype') OR o.tool_micros<>0
  OR (o.project_id,o.actor_id) IS DISTINCT FROM (s.project_id,s.actor_id)
  OR NOT sophia.creative_flow_sol_scope_current(s,r) THEN RETURN 'owner_metered_work_unavailable'; END IF;
 RETURN NULL;
END $$;

-- Existing lock order and gross shared/owner exposure calculation stay in both cores.
DO $$
DECLARE d text; seam text:='sophia.creative_flow_funding_denial(r,clock_timestamp())'; signature text;
BEGIN
 FOREACH signature IN ARRAY ARRAY[
  'sophia.creative_flow_queue_core(uuid,text,jsonb,boolean)',
  'sophia.creative_flow_claim_core(uuid,uuid,text,boolean)'
 ] LOOP
  d:=pg_get_functiondef(signature::regprocedure);
  IF (length(d)-length(replace(d,seam,'')))/length(seam)<>(CASE WHEN signature LIKE '%queue%' THEN 2 ELSE 1 END)
  THEN RAISE EXCEPTION 'Live funding seam changed in %',signature; END IF;
  EXECUTE replace(d,seam,'sophia.creative_flow_live_funding_denial(r,o,p_live)');
 END LOOP;
END $$;

CREATE FUNCTION sophia.creative_flow_sol_live_check(o sophia.creative_flow_operations,r sophia.creative_flow_resources)
RETURNS TABLE(reason text,deadline timestamptz,executor text)
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.creative_flow_sol_work; g sophia.creative_flow_live_stage_grants; committed numeric;
BEGIN
 SELECT * INTO STRICT s FROM sophia.creative_flow_sol_work WHERE resource_id=r.id FOR SHARE;
 SELECT * INTO g FROM sophia.creative_flow_live_stage_grants WHERE (resource_id,stage)=(r.id,o.stage) FOR SHARE;
 deadline:=least(o.live_deadline,s.expires_at,sophia.creative_flow_expiry(g.expiry));
 executor:=g.executor_digest;
 SELECT coalesce(sum(CASE WHEN x.state IN ('refused','settled') THEN x.settled_micros
                          ELSE x.model_micros+x.tool_micros END),0) INTO committed
 FROM sophia.creative_flow_operations x WHERE x.resource_id=r.id AND x.state<>'denied';
 reason:=CASE
  WHEN sophia.creative_flow_live_funding_denial(r,o,true) IS NOT NULL THEN 'owner_metered_work_unavailable'
  WHEN (o.stage,o.live_route) NOT IN (
   ('research','creative-flow-research-model-v1'),('prototype','creative-flow-finch-prototype-v1'))
   OR o.live_route IS NULL OR o.live_work_id IS NULL OR o.live_deadline IS NULL
   OR g.resource_id IS NULL OR g.revoked_at IS NOT NULL OR g.route_id<>o.live_route THEN 'live_stage_unavailable'
  WHEN o.model_micros>g.operation_limit_micros THEN 'live_operation_limit'
  WHEN committed>least(s.cap_micros,g.grant_limit_micros) THEN 'live_grant_limit'
  WHEN EXISTS(SELECT 1 FROM sophia.creative_flow_operations x WHERE x.id<>o.id
   AND x.simulation_selection_revision IS NULL AND x.state IN ('queued','claimed','uncertain')) THEN 'live_in_flight'
  WHEN (deadline>clock_timestamp()) IS NOT TRUE THEN 'live_deadline_elapsed' END;
 RETURN NEXT;
END $$;

DO $$
DECLARE d text; seam text:=$a$ SELECT * INTO STRICT r FROM sophia.creative_flow_resources WHERE id=o.resource_id;$a$;
BEGIN
 d:=pg_get_functiondef('sophia.creative_flow_live_check(sophia.creative_flow_operations)'::regprocedure);
 IF (length(d)-length(replace(d,seam,'')))/length(seam)<>1 THEN RAISE EXCEPTION 'Live stage check seam changed'; END IF;
 EXECUTE replace(d,seam,seam||$a$
 IF EXISTS(SELECT 1 FROM sophia.creative_flow_sol_work WHERE resource_id=r.id) THEN
  RETURN QUERY SELECT * FROM sophia.creative_flow_sol_live_check(o,r);
  RETURN;
 END IF;$a$);
END $$;

-- Only the 6.2 model can be enrolled against new owner terms. Preserve older digests and response parsing.
CREATE FUNCTION sophia.creative_flow_sol_research_policy() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.creative_flow_sol_work; e sophia.creative_flow_research_executors;
BEGIN
 SELECT * INTO s FROM sophia.creative_flow_sol_work WHERE resource_id=NEW.resource_id FOR SHARE;
 IF (s.resource_id IS NOT NULL) IS DISTINCT FROM (NEW.model='gpt-6.2-sol') THEN
  RAISE EXCEPTION 'Research model requires matching owner-metered terms' USING ERRCODE='42501'; END IF;
 IF s.resource_id IS NULL THEN RETURN NEW; END IF;
 SELECT * INTO e FROM sophia.creative_flow_research_executors WHERE id=NEW.executor_id;
 IF s.revoked_at IS NOT NULL OR NEW.expires_at>s.expires_at OR NEW.expires_at>e.expires_at
  OR (e.project_id,e.resource_id,e.owner_id) IS DISTINCT FROM (s.project_id,s.resource_id,s.actor_id)
  OR NEW.sender_login<>'sophia_creative_flow_research_sender'
  OR (NEW.input_rate,NEW.cache_read_rate,NEW.cache_write_rate,NEW.output_rate)<>(2,0.1,2.5,10)
 THEN RAISE EXCEPTION 'Invalid owner-metered Research policy' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_sol_research_policy BEFORE INSERT ON sophia.creative_flow_research_meter_policies
 FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_sol_research_policy();

CREATE FUNCTION sophia.creative_flow_sol_research_current(e sophia.creative_flow_research_executors,p_work uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.creative_flow_sol_work;
BEGIN
 SELECT * INTO s FROM sophia.creative_flow_sol_work WHERE resource_id=e.resource_id FOR SHARE;
 IF NOT FOUND THEN
  -- A historical row naming the future model is never interpreted as the new wire authorization.
  RETURN NOT EXISTS(SELECT FROM sophia.creative_flow_research_meter_policies p
   WHERE p.executor_id=e.id AND p.model='gpt-6.2-sol' AND p.revoked_at IS NULL);
 END IF;
 IF (s.project_id,s.actor_id,s.conversation_id) IS DISTINCT FROM (e.project_id,e.owner_id,p_work)
  OR s.revoked_at IS NOT NULL OR s.expires_at<=clock_timestamp() THEN RETURN false; END IF;
 PERFORM 1 FROM sophia.creative_flow_research_meter_policies p
 WHERE (p.executor_id,p.resource_id,p.model)=(e.id,e.resource_id,'gpt-6.2-sol')
  AND p.sender_role_oid=sophia.creative_flow_research_meter_role('sophia_creative_flow_research_sender')
  AND p.revoked_at IS NULL AND p.expires_at>clock_timestamp() FOR SHARE;
 RETURN FOUND;
END $$;

DO $$
DECLARE d text; seam text;
BEGIN
 d:=pg_get_functiondef('sophia.start_qualified_work_research(uuid,uuid,text,text)'::regprocedure);
 seam:=$a$ SELECT x.* INTO r FROM sophia.creative_flow_resources x JOIN sophia.creative_flow_live_payer p ON p.resource_id=x.id
 WHERE (x.project_id,x.owner_id)=(c.project_id,actor) FOR UPDATE OF x;$a$;
 IF cardinality(string_to_array(d,seam))<>2 THEN RAISE EXCEPTION 'Research payer selection seam changed'; END IF;
 d:=replace(d,seam,$a$ SELECT x.* INTO r FROM sophia.creative_flow_resources x
 WHERE (x.project_id,x.owner_id)=(c.project_id,actor) AND (
  EXISTS(SELECT FROM sophia.creative_flow_sol_work s WHERE s.resource_id=x.id AND s.revoked_at IS NULL)
  OR (NOT EXISTS(SELECT FROM sophia.creative_flow_sol_work s WHERE s.project_id=c.project_id)
      AND EXISTS(SELECT FROM sophia.creative_flow_live_payer p WHERE p.resource_id=x.id)))
 FOR UPDATE OF x;$a$);
 seam:=' IF NOT sophia.creative_flow_research_executor_current(e)';
 IF cardinality(string_to_array(d,seam))<>2 THEN RAISE EXCEPTION 'Research Work scope seam changed'; END IF;
 EXECUTE replace(d,seam,seam||$a$
   OR NOT sophia.creative_flow_sol_research_current(e,c.id)$a$);

 d:=pg_get_functiondef('sophia.creative_flow_research_authorized(sophia.creative_flow_research_runs,boolean)'::regprocedure);
 seam:=' allowed:=sophia.creative_flow_limit_denial(payer,cap,0) IS NULL';
 IF cardinality(string_to_array(d,seam))<>2 THEN RAISE EXCEPTION 'Research activity scope seam changed'; END IF;
 EXECUTE replace(d,seam,seam||$a$
  AND sophia.creative_flow_sol_research_current(e,run.conversation_id)$a$);
END $$;

ALTER TABLE sophia.creative_flow_finch_policies
 DROP CONSTRAINT creative_flow_finch_policies_payer_resource_id_fkey,
 ADD CONSTRAINT creative_flow_finch_policies_payer_resource_id_fkey
  FOREIGN KEY(payer_resource_id) REFERENCES sophia.creative_flow_resources(id),
 DROP CONSTRAINT creative_flow_finch_policies_model_check,
 ADD CHECK(model IN ('gpt-6.1-sol','gpt-6.2-sol'));

CREATE FUNCTION sophia.creative_flow_sol_finch_policy() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.creative_flow_sol_work; q sophia.native_interactive_grants; g sophia.creative_flow_live_stage_grants;
BEGIN
 SELECT * INTO s FROM sophia.creative_flow_sol_work WHERE resource_id=NEW.payer_resource_id FOR SHARE;
 IF (s.resource_id IS NOT NULL) IS DISTINCT FROM (NEW.model='gpt-6.2-sol') THEN
  RAISE EXCEPTION 'Finch model requires matching owner-metered terms' USING ERRCODE='42501'; END IF;
 IF s.resource_id IS NULL THEN
  IF NOT EXISTS(SELECT FROM sophia.creative_flow_live_payer p WHERE p.resource_id=NEW.payer_resource_id)
  THEN RAISE EXCEPTION 'No qualified payer for legacy Finch policy' USING ERRCODE='23503'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO q FROM sophia.native_interactive_grants WHERE (project_id,id)=(NEW.project_id,NEW.native_grant_id);
 SELECT * INTO g FROM sophia.creative_flow_live_stage_grants WHERE (resource_id,stage)=(s.resource_id,'prototype');
 IF s.revoked_at IS NOT NULL OR NEW.expires_at>s.expires_at OR NEW.expires_at>q.expires_at
  OR (q.project_id,q.actor_id,q.provider,q.model) IS DISTINCT FROM
   (s.project_id,s.actor_id,'openai-creative-flow-finch'::text,'gpt-6.2-sol'::text)
  OR (g.route_id,g.executor_digest) IS DISTINCT FROM ('creative-flow-finch-prototype-v1'::text,NEW.stage_executor_digest)
  OR NEW.run_bound_micros>g.operation_limit_micros OR NEW.run_bound_micros>q.cap_usd*1000000
  OR ceil((NEW.max_input_bytes+NEW.framing_tokens)*NEW.cache_write_rate
          +NEW.max_output_tokens*NEW.output_rate)*NEW.max_calls>NEW.run_bound_micros
  OR NEW.sender_login<>'sophia_creative_flow_finch_sender'
  OR NEW.sender_role_oid IS DISTINCT FROM sophia.creative_flow_research_meter_role(NEW.sender_login)
  OR (NEW.phase='b2') IS DISTINCT FROM (q.tool_digest=sophia.native_interactive_revision_tool_digest())
 THEN RAISE EXCEPTION 'Invalid owner-metered Finch policy' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_sol_finch_policy BEFORE INSERT ON sophia.creative_flow_finch_policies
 FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_sol_finch_policy();

CREATE FUNCTION sophia.creative_flow_sol_finch_grant_current(q sophia.native_interactive_grants)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE m sophia.creative_flow_finch_policies; s sophia.creative_flow_sol_work; r sophia.creative_flow_resources;
BEGIN
 IF q.provider IS DISTINCT FROM 'openai-creative-flow-finch' OR q.model IS DISTINCT FROM 'gpt-6.2-sol'
 THEN RETURN true; END IF;
 SELECT * INTO m FROM sophia.creative_flow_finch_policies
 WHERE (project_id,native_grant_id,model)=(q.project_id,q.id,q.model)
  AND revoked_at IS NULL AND expires_at>clock_timestamp();
 IF NOT FOUND OR m.sender_role_oid IS DISTINCT FROM sophia.creative_flow_research_meter_role(m.sender_login)
 THEN RETURN false; END IF;
 SELECT * INTO s FROM sophia.creative_flow_sol_work WHERE resource_id=m.payer_resource_id;
 SELECT * INTO r FROM sophia.creative_flow_resources WHERE id=s.resource_id;
 RETURN (q.project_id,q.actor_id) IS NOT DISTINCT FROM (s.project_id,s.actor_id)
  AND sophia.creative_flow_sol_scope_current(s,r)
  AND EXISTS(SELECT FROM sophia.creative_flow_live_stage_grants g
   WHERE (g.resource_id,g.stage,g.route_id,g.executor_digest)=(r.id,'prototype','creative-flow-finch-prototype-v1',m.stage_executor_digest)
    AND g.revoked_at IS NULL AND sophia.creative_flow_expiry(g.expiry)>clock_timestamp());
END $$;

DO $$
DECLARE d text; seam text:=' AND NOT sophia.contribution_resource(q.project_id,q.resource_id)';
BEGIN
 d:=pg_get_functiondef('sophia.native_interactive_qualified(sophia.native_interactive_grants,sophia.runtime_instances)'::regprocedure);
 IF cardinality(string_to_array(d,seam))<>2 THEN RAISE EXCEPTION 'Finch native qualification seam changed'; END IF;
 EXECUTE replace(d,seam,seam||$a$
 AND sophia.creative_flow_sol_finch_grant_current(q)$a$);
END $$;

-- The prototype may receive only the report produced by this exact Research Work and payer.
-- A B2 claim must additionally name the original B1's actual published base version.
CREATE FUNCTION sophia.creative_flow_sol_finch_sources(
 r sophia.native_interactive_runs,m sophia.creative_flow_finch_policies,i sophia.native_sourced_explore_inputs,
 child sophia.native_interactive_revisions) RETURNS boolean
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.creative_flow_sol_work; report sophia.native_sourced_explore_inputs;
BEGIN
 IF m.model<>'gpt-6.2-sol' THEN RETURN true; END IF;
 SELECT * INTO s FROM sophia.creative_flow_sol_work WHERE resource_id=m.payer_resource_id FOR SHARE;
 IF NOT FOUND OR (s.project_id,s.actor_id) IS DISTINCT FROM (r.project_id,r.actor_id) THEN RETURN false; END IF;
 IF m.phase='b1' THEN report:=i;
 ELSE
  SELECT input.* INTO report FROM sophia.managed_explore_sessions session
  JOIN sophia.native_interactive_results parent ON (parent.project_id,parent.session_id,parent.run_id)
   =(session.project_id,session.id,session.native_run_id)
  JOIN sophia.creative_flow_finch_runs b1 ON (b1.project_id,b1.run_id)=(parent.project_id,parent.run_id)
  JOIN sophia.creative_flow_finch_policies policy ON policy.id=b1.policy_id
  JOIN sophia.native_sourced_explore_inputs input ON (input.project_id,input.run_id)=(parent.project_id,parent.run_id)
  WHERE (session.project_id,session.id,session.founder_id,parent.version_id)
   =(s.project_id,child.session_id,s.actor_id,child.parent_version_id)
   AND (policy.phase,policy.model,policy.payer_resource_id)=('b1','gpt-6.2-sol',s.resource_id);
 END IF;
 RETURN EXISTS(
  SELECT FROM sophia.artifact_versions v
  JOIN sophia.creative_flow_research_runs research ON (research.project_id,research.task_id)=(v.project_id,v.job_id)
  JOIN sophia.creative_flow_operations o ON o.id=research.operation_id
  JOIN sophia.creative_flow_research_sends sent ON (sent.project_id,sent.task_id)=(research.project_id,research.task_id)
  JOIN sophia.creative_flow_research_meter_policies policy ON policy.policy_sha256=sent.policy_sha256
  WHERE (v.project_id,v.id,v.source_id,v.source_hash)=(s.project_id,report.version_id,report.source_id,report.sha256)
   AND (o.project_id,o.resource_id,o.actor_id,o.stage,o.state,policy.model)
    =(s.project_id,s.resource_id,s.actor_id,'research','settled','gpt-6.2-sol')
   AND research.conversation_id=s.conversation_id AND sent.metered_response IS NOT NULL);
END $$;

DO $$
DECLARE d text; seam text:=' SELECT * INTO reservation FROM sophia.research_reservations x';
BEGIN
 d:=pg_get_functiondef('sophia.creative_flow_finch_scope(bytea,text,text,jsonb)'::regprocedure);
 IF cardinality(string_to_array(d,seam))<>2 THEN RAISE EXCEPTION 'Finch metered scope seam changed'; END IF;
 EXECUTE replace(d,seam,$a$ IF NOT sophia.creative_flow_sol_finch_sources(run,approval,sourced,child) THEN
  RAISE EXCEPTION 'Finch source is outside the owner-metered Work' USING ERRCODE='42501'; END IF;
$a$||seam);
END $$;

REVOKE ALL ON FUNCTION sophia.creative_flow_sol_scope_current(sophia.creative_flow_sol_work,sophia.creative_flow_resources),
 sophia.creative_flow_sol_work_enroll(),sophia.creative_flow_stage_payer(),
 sophia.creative_flow_live_funding_denial(sophia.creative_flow_resources,sophia.creative_flow_operations,boolean),
 sophia.creative_flow_sol_live_check(sophia.creative_flow_operations,sophia.creative_flow_resources),
 sophia.creative_flow_sol_research_policy(),
 sophia.creative_flow_sol_research_current(sophia.creative_flow_research_executors,uuid),
 sophia.creative_flow_sol_finch_policy(),sophia.creative_flow_sol_finch_grant_current(sophia.native_interactive_grants),
 sophia.creative_flow_sol_finch_sources(sophia.native_interactive_runs,sophia.creative_flow_finch_policies,
  sophia.native_sourced_explore_inputs,sophia.native_interactive_revisions)
 FROM PUBLIC,sophia_api,sophia_worker;

COMMIT;
