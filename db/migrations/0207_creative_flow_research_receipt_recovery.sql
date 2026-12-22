-- CF-E19. Recover the exact signed admission receipt of published Research after runtime retirement.
BEGIN;

-- Both paths still require the same enrolled executor and advertised capability.
-- Only the completed receipt read can proceed without the original lease's live readiness.
CREATE FUNCTION sophia.creative_flow_research_executor_allowed(e sophia.creative_flow_research_executors,p_published_replay boolean) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT e.id IS NOT NULL AND e.revoked_at IS NULL AND e.expires_at>clock_timestamp() AND EXISTS(
  SELECT 1 FROM sophia.runtime_instances i
  JOIN sophia.executor_resources n ON (n.project_id,n.id)=(i.project_id,i.resource_id)
  JOIN sophia.creative_flow_resources r ON (r.project_id,r.id,r.owner_id)=(e.project_id,e.resource_id,e.owner_id)
  JOIN sophia.creative_flow_live_stage_grants g ON (g.resource_id,g.stage)=(r.id,'research')
  WHERE (i.project_id,i.id,i.resource_id,i.runtime_unit_id)=
   (e.project_id,e.runtime_id,e.native_resource_id,e.runtime_unit_id)
   AND i.state='active' AND (p_published_replay IS TRUE OR (
    i.lease_id=e.lease_id AND i.ready_state='ready' AND i.seen_at>clock_timestamp()-interval '90 seconds'))
   AND jsonb_array_length(i.roles)=1
   AND i.roles @> '[{"id":"sophia-research-md-v1","route":"creative-flow-research-model-v1"}]'::jsonb
   AND (n.owner_id,n.revision,n.state,n.harness)=(e.owner_id,e.native_resource_revision,'active','dsh')
   AND g.route_id='creative-flow-research-model-v1' AND g.executor_digest=e.executor_digest
   AND g.revoked_at IS NULL AND r.secret_ref=e.vault_ref
   AND NOT sophia.contribution_resource(n.project_id,n.id)
 )
$$;

CREATE OR REPLACE FUNCTION sophia.creative_flow_research_executor_current(e sophia.creative_flow_research_executors)
RETURNS boolean LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.creative_flow_research_executor_allowed(e,false)
$$;

-- Caller already owns the project lock. Preserve the existing payer, Brief, authority and input checks.
CREATE FUNCTION sophia.creative_flow_research_authorized(run sophia.creative_flow_research_runs,p_replay boolean) RETURNS boolean
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE e sophia.creative_flow_research_executors; o sophia.creative_flow_operations;
 payer sophia.creative_flow_resources; cap bigint; why text; deadline timestamptz; allowed boolean;
BEGIN
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE id=run.operation_id;
 SELECT * INTO e FROM sophia.creative_flow_research_executors WHERE id=run.executor_id FOR SHARE;
 IF e.id IS NULL OR (o.project_id,o.actor_id,o.resource_id,o.live_work_id,o.live_route,o.stage,o.tool_micros)
   IS DISTINCT FROM (run.project_id,e.owner_id,e.resource_id,run.task_id,'creative-flow-research-model-v1'::text,'research'::text,0::bigint)
   OR o.state NOT IN ('queued','claimed','settled','refused') THEN RETURN false; END IF;
 SELECT * INTO payer FROM sophia.creative_flow_resources WHERE id=o.resource_id FOR UPDATE;
 PERFORM 1 FROM sophia.api_accounts WHERE id=payer.account_id FOR SHARE;
 cap:=sophia.creative_flow_lock_budget();
 SELECT c.reason,c.deadline INTO why,deadline FROM sophia.creative_flow_live_check(o) c;
 -- A completed receipt does not hold a flight slot, and a different flight
 -- cannot change the prior task's exact authority.
 IF why IS NOT NULL AND NOT (why='live_in_flight' AND o.state IN ('settled','refused')) THEN RETURN false; END IF;
 allowed:=sophia.creative_flow_limit_denial(payer,cap,0) IS NULL
  AND sophia.creative_flow_live_research_scope(run.project_id,run.brief_decision_id) IS NOT DISTINCT FROM run.scope_sha256
  AND sophia.creative_flow_research_review_current(e,run.brief_decision_id,run.scope_sha256)
  AND EXISTS(SELECT 1 FROM sophia.project_members m WHERE (m.project_id,m.actor_id,m.revision)=
    (o.project_id,o.actor_id,o.membership_revision) AND m.active AND m.role IN ('admin','editor') FOR SHARE)
  AND EXISTS(SELECT 1 FROM sophia.research_grants g WHERE g.project_id=run.project_id AND g.state='enabled'
    AND g.revision=run.native_grant_revision FOR SHARE)
  AND EXISTS(SELECT 1 FROM sophia.saved_conversation_inputs i
    JOIN sophia.conversations c ON (c.project_id,c.id)=(i.project_id,i.conversation_id)
    JOIN sophia.conversation_settings s ON s.project_id=c.project_id
    JOIN sophia.conversation_messages m ON (m.project_id,m.id)=(i.project_id,i.message_id)
    WHERE (i.project_id,i.id,i.actor_id,i.conversation_id)=(run.project_id,run.input_id,o.actor_id,run.conversation_id)
     AND c.state='open' AND s.state='enabled' AND m.withdrawn_at IS NULL
     AND sha256(convert_to(m.body,'UTF8'))=run.question_sha256 FOR SHARE OF c,s,m);
 RETURN coalesce(allowed AND deadline>clock_timestamp() AND (
  sophia.creative_flow_research_executor_current(e) OR (
   p_replay IS TRUE AND o.state='settled' AND EXISTS(
    SELECT 1 FROM sophia.jobs j
    WHERE (j.project_id,j.id,j.attempt_id)=(run.project_id,run.task_id,run.attempt_id)
     AND j.kind='research' AND j.state='succeeded' AND j.artifact_id IS NOT NULL AND j.result_source_id IS NOT NULL
     AND NOT sophia.source_withdrawn(run.project_id,j.result_source_id))
   AND sophia.creative_flow_research_executor_allowed(e,true)
  )),false);
END $$;

CREATE OR REPLACE FUNCTION sophia.creative_flow_research_current(run sophia.creative_flow_research_runs)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 RETURN sophia.creative_flow_research_authorized(run,false);
END $$;

REVOKE ALL ON FUNCTION sophia.creative_flow_research_authorized(sophia.creative_flow_research_runs,boolean),
 sophia.creative_flow_research_executor_allowed(sophia.creative_flow_research_executors,boolean)
 FROM PUBLIC,sophia_api,sophia_worker;

-- Change only the already-admitted, exact-match branch of the signed command.
DO $$
DECLARE d text; anchor text:=$a$  IF NOT sophia.creative_flow_research_current(run) THEN
   RAISE EXCEPTION 'No research runtime can use the current Work Research approval' USING ERRCODE='55000'; END IF;
  RETURN sophia.creative_flow_research_receipt(run);$a$;
BEGIN
 d:=pg_get_functiondef('sophia.start_qualified_work_research(uuid,uuid,text,text)'::regprocedure);
 IF d IS NULL OR (length(d)-length(replace(d,anchor,'')))/length(anchor)<>1 THEN
  RAISE EXCEPTION 'Work Research receipt replay seam changed'; END IF;
 EXECUTE replace(d,anchor,replace(anchor,'creative_flow_research_current(run)','creative_flow_research_authorized(run,true)'));
END $$;

COMMIT;
