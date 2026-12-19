-- CF-LIVE-05C. Dedicated runtime and one-use model send authority for the 0194
-- promotional payer. This installs no executor, provider, or sender access.
BEGIN;

CREATE TABLE sophia.creative_flow_research_executors (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL,
 resource_id uuid NOT NULL,
 owner_id uuid NOT NULL,
 native_resource_id uuid NOT NULL,
 runtime_id uuid NOT NULL,
 runtime_unit_id text NOT NULL,
 lease_id uuid NOT NULL,
 native_resource_revision bigint NOT NULL CHECK(native_resource_revision>0),
 executor_digest text NOT NULL CHECK(executor_digest ~ '^[0-9a-f]{64}$'),
 vault_ref uuid NOT NULL,
 installation_evidence_ref uuid NOT NULL UNIQUE,
 model_only_evidence_ref uuid NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 revoked_at timestamptz,
 UNIQUE(project_id,id), UNIQUE(project_id,native_resource_id), UNIQUE(runtime_id),
 FOREIGN KEY(project_id,resource_id,owner_id) REFERENCES sophia.creative_flow_resources(project_id,id,owner_id),
 FOREIGN KEY(project_id,native_resource_id) REFERENCES sophia.executor_resources(project_id,id),
 FOREIGN KEY(project_id,runtime_id) REFERENCES sophia.runtime_instances(project_id,id)
);
CREATE UNIQUE INDEX creative_flow_research_one_executor ON sophia.creative_flow_research_executors(resource_id)
 WHERE revoked_at IS NULL;
CREATE TRIGGER creative_flow_research_executor_immutable BEFORE UPDATE OR DELETE
 ON sophia.creative_flow_research_executors FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_resource_immutable();

CREATE TABLE sophia.creative_flow_research_runs (
 project_id uuid NOT NULL,
 task_id uuid NOT NULL,
 attempt_id uuid NOT NULL,
 allowance_id uuid NOT NULL,
 operation_id uuid NOT NULL UNIQUE REFERENCES sophia.creative_flow_operations(id),
 executor_id uuid NOT NULL,
 conversation_id uuid NOT NULL,
 input_id uuid NOT NULL,
 brief_decision_id uuid NOT NULL,
 scope_sha256 bytea NOT NULL CHECK(octet_length(scope_sha256)=32),
 question_sha256 bytea NOT NULL CHECK(octet_length(question_sha256)=32),
 native_grant_revision integer NOT NULL CHECK(native_grant_revision>0),
 PRIMARY KEY(project_id,task_id),
 UNIQUE(project_id,attempt_id), UNIQUE(project_id,allowance_id),
 FOREIGN KEY(project_id,task_id) REFERENCES sophia.research_tasks(project_id,job_id),
 FOREIGN KEY(project_id,attempt_id) REFERENCES sophia.work_attempts(project_id,id),
 FOREIGN KEY(project_id,allowance_id) REFERENCES sophia.research_allowances(project_id,id),
 FOREIGN KEY(project_id,executor_id) REFERENCES sophia.creative_flow_research_executors(project_id,id),
 FOREIGN KEY(project_id,conversation_id) REFERENCES sophia.conversations(project_id,id),
 FOREIGN KEY(project_id,input_id) REFERENCES sophia.saved_conversation_inputs(project_id,id),
 FOREIGN KEY(project_id,brief_decision_id) REFERENCES sophia.decisions(project_id,id)
);

CREATE TABLE sophia.creative_flow_research_sends (
 project_id uuid NOT NULL,
 reservation_id uuid NOT NULL,
 task_id uuid NOT NULL,
 claimed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(project_id,reservation_id),
 FOREIGN KEY(project_id,reservation_id) REFERENCES sophia.research_reservations(project_id,id),
 FOREIGN KEY(project_id,task_id) REFERENCES sophia.creative_flow_research_runs(project_id,task_id)
);
ALTER TABLE sophia.creative_flow_research_executors ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.creative_flow_research_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.creative_flow_research_sends ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.creative_flow_research_executors,sophia.creative_flow_research_runs,sophia.creative_flow_research_sends
 FROM PUBLIC,sophia_api,sophia_worker;

-- The capability lease and single advertised role identify an isolated
-- installation. Its source-reviewed verification is recorded by the operator.
CREATE FUNCTION sophia.creative_flow_research_executor_current(e sophia.creative_flow_research_executors) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT e.id IS NOT NULL AND e.revoked_at IS NULL AND e.expires_at>clock_timestamp() AND EXISTS(
  SELECT 1 FROM sophia.runtime_instances i
  JOIN sophia.executor_resources n ON (n.project_id,n.id)=(i.project_id,i.resource_id)
  JOIN sophia.creative_flow_resources r ON (r.project_id,r.id,r.owner_id)=(e.project_id,e.resource_id,e.owner_id)
  JOIN sophia.creative_flow_live_stage_grants g ON (g.resource_id,g.stage)=(r.id,'research')
  WHERE (i.project_id,i.id,i.resource_id,i.runtime_unit_id,i.lease_id)=
   (e.project_id,e.runtime_id,e.native_resource_id,e.runtime_unit_id,e.lease_id)
   AND i.state='active' AND i.ready_state='ready' AND i.seen_at>clock_timestamp()-interval '90 seconds'
   AND jsonb_array_length(i.roles)=1
   AND i.roles @> '[{"id":"sophia-research-md-v1","route":"creative-flow-research-model-v1"}]'::jsonb
   AND (n.owner_id,n.revision,n.state,n.harness)=(e.owner_id,e.native_resource_revision,'active','dsh')
   AND g.route_id='creative-flow-research-model-v1' AND g.executor_digest=e.executor_digest
   AND g.revoked_at IS NULL AND r.secret_ref=e.vault_ref
   AND NOT sophia.contribution_resource(n.project_id,n.id)
 )
$$;

CREATE FUNCTION sophia.creative_flow_research_review_current(e sophia.creative_flow_research_executors,p_brief uuid,p_digest bytea)
RETURNS boolean LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT p_digest IS NOT NULL AND EXISTS(
  SELECT 1 FROM sophia.creative_flow_live_research_reviews
  WHERE (project_id,resource_id,owner_id,brief_decision_id)=(e.project_id,e.resource_id,e.owner_id,p_brief)
   AND scope_sha256=p_digest AND executor_digest=e.executor_digest AND revoked_at IS NULL FOR SHARE)
$$;

-- Caller already owns the project lock. Lock the same payer and pilot budget
-- as 0194 before rechecking the immutable admission and current authority.
CREATE FUNCTION sophia.creative_flow_research_current(run sophia.creative_flow_research_runs) RETURNS boolean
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
 RETURN coalesce(allowed AND sophia.creative_flow_research_executor_current(e) AND deadline>clock_timestamp(),false);
END $$;

CREATE FUNCTION sophia.creative_flow_research_receipt(run sophia.creative_flow_research_runs) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('scope',jsonb_build_object('conversationId',run.conversation_id,'briefDecisionId',run.brief_decision_id),
  'messageId',i.message_id,'input',jsonb_build_object('id',i.id,'interactionContract',i.interaction_contract,
   'contractVersion',i.contract_version,'state',i.state,'effect','none'),'task',c.receipt)
 FROM sophia.saved_conversation_inputs i
 JOIN sophia.jobs j ON (j.project_id,j.id)=(run.project_id,run.task_id)
 JOIN sophia.commands c ON (c.project_id,c.id)=(j.project_id,j.command_id)
 WHERE (i.project_id,i.id)=(run.project_id,run.input_id)
$$;

CREATE OR REPLACE FUNCTION sophia.start_qualified_work_research(p_conversation uuid,p_brief uuid,p_key text,p_question text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE
 actor uuid:=sophia.actor_id(); c sophia.conversations; e sophia.creative_flow_research_executors;
 r sophia.creative_flow_resources; g sophia.research_grants; stage sophia.creative_flow_live_stage_grants;
 o sophia.creative_flow_operations; run sophia.creative_flow_research_runs; t sophia.research_tasks;
 b sophia.execution_bindings; question text; brief jsonb; scope_digest bytea; question_digest bytea;
 source_ids jsonb; task jsonb; input jsonb; hold jsonb; local_key uuid:=gen_random_uuid(); cutoff timestamptz;
BEGIN
 IF p_brief IS NULL OR p_key IS NULL OR p_key !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'Invalid Work Research request' USING ERRCODE='22023'; END IF;
 question:=sophia.conversation_text(p_question,2000);
 question_digest:=sha256(convert_to(question,'UTF8'));
 c:=sophia.conversation_locked(p_conversation);
 PERFORM sophia.conversation_writer(c.project_id);
 IF c.state IS DISTINCT FROM 'open' THEN RAISE EXCEPTION 'Research is unavailable here' USING ERRCODE='42501'; END IF;
 PERFORM sophia.conversation_open(c.project_id);

 SELECT * INTO o FROM sophia.creative_flow_operations
 WHERE (project_id,actor_id,request_key)=(c.project_id,actor,p_key);
 IF FOUND THEN
  SELECT * INTO run FROM sophia.creative_flow_research_runs WHERE operation_id=o.id;
  IF (run.conversation_id,run.brief_decision_id,run.question_sha256) IS DISTINCT FROM (c.id,p_brief,question_digest) THEN
   RAISE EXCEPTION 'Idempotency key reused for different Work Research' USING ERRCODE='23505'; END IF;
  IF NOT sophia.creative_flow_research_current(run) THEN
   RAISE EXCEPTION 'No research runtime can use the current Work Research approval' USING ERRCODE='55000'; END IF;
  RETURN sophia.creative_flow_research_receipt(run);
 END IF;

 SELECT x.* INTO r FROM sophia.creative_flow_resources x JOIN sophia.creative_flow_live_payer p ON p.resource_id=x.id
 WHERE (x.project_id,x.owner_id)=(c.project_id,actor) FOR UPDATE OF x;
 SELECT * INTO e FROM sophia.creative_flow_research_executors WHERE resource_id=r.id AND revoked_at IS NULL FOR SHARE;
 SELECT q.* INTO stage FROM sophia.creative_flow_live_stage_grants q WHERE (q.resource_id,q.stage)=(r.id,'research');
 SELECT * INTO g FROM sophia.research_grants WHERE project_id=c.project_id FOR SHARE;
 SELECT sophia.native_static_design_current_brief(p.id,p.mission_revision,p_brief) INTO brief
 FROM sophia.projects p WHERE p.id=c.project_id AND p.archived_at IS NULL;
 scope_digest:=sophia.creative_flow_live_research_scope(c.project_id,p_brief);
 IF NOT sophia.creative_flow_research_executor_current(e)
   OR NOT sophia.creative_flow_research_review_current(e,p_brief,scope_digest)
   OR g.state IS DISTINCT FROM 'enabled'
   OR EXISTS(SELECT 1 FROM sophia.research_funding_pins WHERE (project_id,requester_id)=(c.project_id,actor)) THEN
  RAISE EXCEPTION 'No research runtime can use the current Work Research approval' USING ERRCODE='55000'; END IF;
 SELECT jsonb_agg(s->'sourceId' ORDER BY ord) INTO source_ids FROM jsonb_array_elements(brief->'sources') WITH ORDINALITY a(s,ord);
 IF source_ids IS NULL THEN RAISE EXCEPTION 'No research runtime can use the reviewed Work sources' USING ERRCODE='55000'; END IF;
 cutoff:=least(e.expires_at,sophia.creative_flow_expiry(stage.expiry));

 -- The incumbent Research writer creates the ordinary goal, job, manifest and
 -- outbox. The selected native binding and the 0194 exposure must both prove out
 -- before this transaction can make any of those rows visible.
 task:=sophia.admit_research_task(c.project_id,'cf-live-research:'||local_key,NULL,
  jsonb_build_object('question',question,'inputSourceIds',source_ids,'outputs',jsonb_build_array('markdown'),
   'preferences',jsonb_build_object('sourceConstraints','Use only the admitted sources. Do not fetch web sources.')),
  'sophia-research-md-v1','creative-flow-research-model-v1');
 SELECT * INTO STRICT t FROM sophia.research_tasks WHERE (project_id,job_id)=(c.project_id,(task->>'taskId')::uuid);
 SELECT * INTO STRICT b FROM sophia.execution_bindings WHERE (project_id,attempt_id)=(c.project_id,(task->>'attemptId')::uuid);
 IF (b.resource_id,b.runtime_unit_id) IS DISTINCT FROM (e.native_resource_id,e.runtime_unit_id) THEN
  RAISE EXCEPTION 'No research runtime matches the current Work Research approval' USING ERRCODE='55000'; END IF;

 hold:=sophia.queue_creative_flow_live(c.project_id,p_key,jsonb_build_object(
  'scope','project','resourceId',r.id,'payerAccountId',r.account_id,'stage','research','workId',t.job_id,
  'routeId','creative-flow-research-model-v1','deadline',to_char(cutoff AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
  'modelMicros',least(stage.operation_limit_micros,(g.task_cap_usd*1000000)::bigint),'toolMicros',0));
 IF hold->>'state' IS DISTINCT FROM 'queued' THEN
  RAISE EXCEPTION 'No research runtime can use the qualified Work Research allowance' USING ERRCODE='55000'; END IF;
 UPDATE sophia.research_allowances SET cap_usd=least(g.task_cap_usd,stage.operation_limit_micros::numeric/1000000),
  headroom_usd=0,max_searches=0,max_reads=0,source_policy='creative-flow-model-v1'
 WHERE (project_id,id)=(c.project_id,t.allowance_id);
 input:=sophia.send_conversation_addressed_input(c.id,'cf-live-research-question:'||local_key,'automatic_v1',
  question,NULL,'[]'::jsonb,NULL::uuid,NULL::uuid);
 INSERT INTO sophia.creative_flow_research_runs(project_id,task_id,attempt_id,allowance_id,operation_id,executor_id,
  conversation_id,input_id,brief_decision_id,scope_sha256,question_sha256,native_grant_revision)
 VALUES(c.project_id,t.job_id,b.attempt_id,t.allowance_id,(hold->>'operationId')::uuid,e.id,
  c.id,(input->>'inputId')::uuid,p_brief,scope_digest,question_digest,g.revision) RETURNING * INTO run;
 IF NOT sophia.creative_flow_research_current(run) THEN
  RAISE EXCEPTION 'No research runtime can use the current Work Research approval' USING ERRCODE='55000'; END IF;
 RETURN sophia.creative_flow_research_receipt(run);
END $$;

CREATE FUNCTION sophia.creative_flow_research_delivery(o sophia.outbox,b sophia.execution_bindings,rt sophia.runtime_instances)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE run sophia.creative_flow_research_runs; e sophia.creative_flow_research_executors;
BEGIN
 IF o.cleanup OR o.destination NOT IN ('native.create','native.resume','native.steer','native.input') THEN RETURN NULL; END IF;
 SELECT * INTO run FROM sophia.creative_flow_research_runs WHERE (project_id,attempt_id)=(b.project_id,b.attempt_id);
 IF NOT FOUND THEN
  IF EXISTS(SELECT 1 FROM sophia.creative_flow_research_executors n
    WHERE (n.project_id,n.native_resource_id)=(b.project_id,b.resource_id))
  THEN RETURN 'the isolated Research executor requires a promotional task'; END IF;
  RETURN NULL;
 END IF;
 SELECT * INTO STRICT e FROM sophia.creative_flow_research_executors WHERE id=run.executor_id;
 IF o.destination<>'native.create' OR (rt.id,b.resource_id,b.runtime_unit_id)
   IS DISTINCT FROM (e.runtime_id,e.native_resource_id,e.runtime_unit_id)
   OR NOT sophia.creative_flow_research_current(run) THEN
  RETURN 'the qualified Work Research binding changed'; END IF;
 RETURN NULL;
END $$;

-- The Work question and sources are only available through the scoped context
-- call. The create, including its replay, carries a fixed instruction.
CREATE FUNCTION sophia.creative_flow_research_command() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.outbox; b sophia.execution_bindings; rt sophia.runtime_instances; why text;
BEGIN
 SELECT * INTO STRICT b FROM sophia.execution_bindings WHERE (project_id,id)=(NEW.project_id,NEW.binding_id);
 IF NOT EXISTS(SELECT 1 FROM sophia.creative_flow_research_executors e
   WHERE (e.project_id,e.native_resource_id)=(b.project_id,b.resource_id))
   AND NOT EXISTS(SELECT 1 FROM sophia.creative_flow_research_runs r WHERE (r.project_id,r.attempt_id)=(NEW.project_id,NEW.attempt_id))
 THEN RETURN NEW; END IF;
 SELECT * INTO STRICT o FROM sophia.outbox WHERE (project_id,id)=(NEW.project_id,NEW.outbox_id);
 SELECT * INTO STRICT rt FROM sophia.runtime_instances WHERE id=NEW.runtime_id;
 why:=sophia.creative_flow_research_delivery(o,b,rt);
 IF why IS NOT NULL THEN RAISE EXCEPTION '%',why USING ERRCODE='55000'; END IF;
 NEW.body:=jsonb_set(NEW.body,'{payload}',jsonb_build_object(
  'role','sophia-research-md-v1','route','creative-flow-research-model-v1',
  'text','Use research_read_context to answer the saved Work question from reviewed sources. State gaps and cite the sources. Do not use web tools.'));
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_research_command BEFORE INSERT ON sophia.runtime_commands
 FOR EACH ROW WHEN(NEW.kind IN ('create','resume','input','steer'))
 EXECUTE FUNCTION sophia.creative_flow_research_command();

CREATE FUNCTION sophia.creative_flow_research_require_scope(
 p_project uuid,p_task uuid,p_runtime uuid,p_resource uuid,p_active boolean
) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE run sophia.creative_flow_research_runs; e sophia.creative_flow_research_executors;
BEGIN
 SELECT * INTO run FROM sophia.creative_flow_research_runs WHERE (project_id,task_id)=(p_project,p_task);
 IF NOT FOUND THEN
  IF EXISTS(SELECT 1 FROM sophia.creative_flow_research_executors WHERE (project_id,native_resource_id)=(p_project,p_resource)) THEN
   RAISE EXCEPTION 'Research operation names work outside the qualified executor' USING ERRCODE='42501'; END IF;
  RETURN;
 END IF;
 SELECT * INTO STRICT e FROM sophia.creative_flow_research_executors WHERE id=run.executor_id;
 IF (p_runtime,p_resource) IS DISTINCT FROM (e.runtime_id,e.native_resource_id)
   OR (p_active AND NOT sophia.creative_flow_research_current(run)) THEN
  RAISE EXCEPTION 'Research operation names a changed qualified Research binding' USING ERRCODE='42501'; END IF;
END $$;

CREATE FUNCTION sophia.creative_flow_research_reserve(p_project uuid,p_allowance uuid,p_key text,p_kind text,
 p_provider text,p_amount numeric,p_purpose text) RETURNS sophia.research_reservations
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE run sophia.creative_flow_research_runs; e sophia.creative_flow_research_executors;
 a sophia.research_allowances; r sophia.research_reservations; o sophia.creative_flow_operations; claim jsonb;
BEGIN
 IF p_kind IS DISTINCT FROM 'model' OR p_provider IS DISTINCT FROM 'openai-creative-flow-research'
   OR p_purpose IS DISTINCT FROM 'call' OR p_amount IS NULL OR p_amount<=0 OR round(p_amount,6)<>p_amount THEN
  RAISE EXCEPTION 'Research operation names a disallowed qualified Research call' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT run FROM sophia.creative_flow_research_runs WHERE (project_id,allowance_id)=(p_project,p_allowance);
 IF NOT sophia.creative_flow_research_current(run) THEN
  RAISE EXCEPTION 'Research operation names a changed qualified Research binding' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT a FROM sophia.research_allowances WHERE (project_id,id)=(p_project,p_allowance) FOR UPDATE;
 SELECT * INTO r FROM sophia.research_reservations WHERE (project_id,allowance_id,reservation_key)=(p_project,p_allowance,p_key);
 IF FOUND THEN
  IF (r.kind,r.provider,r.reserved_usd,r.purpose) IS DISTINCT FROM (p_kind,p_provider,p_amount,p_purpose) THEN
   RAISE EXCEPTION 'Idempotency key reused for another reservation' USING ERRCODE='23505'; END IF;
  RETURN r;
 END IF;
 IF a.overrun_usd>a.reconciled_overrun_usd OR a.reserved_usd+a.spent_usd+a.uncertain_usd+p_amount>a.cap_usd THEN
  RAISE EXCEPTION 'No research runtime can reserve against the qualified model-only limit' USING ERRCODE='55000'; END IF;
 SELECT * INTO STRICT o FROM sophia.creative_flow_operations WHERE id=run.operation_id FOR UPDATE;
 IF o.state='queued' THEN
  SELECT * INTO STRICT e FROM sophia.creative_flow_research_executors WHERE id=run.executor_id;
  claim:=sophia.claim_creative_flow_live(p_project,o.id,e.executor_digest);
  IF claim->>'state' IS DISTINCT FROM 'claimed' THEN
   RAISE EXCEPTION 'No research runtime can claim the qualified payer' USING ERRCODE='55000'; END IF;
 ELSIF o.state<>'claimed' THEN
  RAISE EXCEPTION 'No research runtime can reserve against a closed qualified payer' USING ERRCODE='55000'; END IF;
 INSERT INTO sophia.research_reservations(project_id,allowance_id,reservation_key,kind,provider,purpose,reserved_usd)
 VALUES(p_project,p_allowance,p_key,p_kind,p_provider,p_purpose,p_amount) RETURNING * INTO r;
 UPDATE sophia.research_allowances SET reserved_usd=reserved_usd+p_amount WHERE (project_id,id)=(p_project,p_allowance);
 RETURN r;
END $$;

-- Available only to a separately qualified sender. A second claim exposes
-- nothing even when the first reply was lost.
CREATE FUNCTION sophia.claim_creative_flow_research_model_send(p_token bytea,p_unit text,p_bridge text,p_request jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.research_scope; run sophia.creative_flow_research_runs; e sophia.creative_flow_research_executors;
 r sophia.research_reservations; payer sophia.creative_flow_resources; cutoff timestamptz;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Research sender required' USING ERRCODE='42501'; END IF;
 s:=sophia.research_scope_of(p_token,p_unit,p_bridge,p_request,true);
 SELECT * INTO run FROM sophia.creative_flow_research_runs WHERE (project_id,task_id)=(s.project_id,s.job_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Research operation names work outside the qualified executor' USING ERRCODE='42501'; END IF;
 r:=sophia.research_own_reservation(s,p_request->>'reservationId');
 IF (r.kind,r.provider,r.state) IS DISTINCT FROM ('model'::text,'openai-creative-flow-research'::text,'reserved'::text) THEN
  RAISE EXCEPTION 'Research operation names a disallowed qualified Research call' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT e FROM sophia.creative_flow_research_executors WHERE id=run.executor_id;
 SELECT * INTO STRICT payer FROM sophia.creative_flow_resources WHERE id=e.resource_id;
 SELECT least(x.deadline,e.expires_at) INTO cutoff FROM sophia.creative_flow_operations o
 CROSS JOIN LATERAL sophia.creative_flow_live_check(o) x
 WHERE o.id=run.operation_id AND o.state='claimed' AND x.reason IS NULL;
 IF (cutoff>clock_timestamp()) IS NOT TRUE THEN
  RAISE EXCEPTION 'Research operation names a changed qualified Research binding' USING ERRCODE='42501'; END IF;
 INSERT INTO sophia.creative_flow_research_sends(project_id,reservation_id,task_id)
 VALUES(s.project_id,r.id,s.job_id) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF cutoff<=clock_timestamp() THEN
  RAISE EXCEPTION 'Research operation names an expired qualified Research binding' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('projectId',s.project_id,'taskId',s.job_id,'reservationId',r.id,'resourceId',payer.id,
  'ownerId',payer.owner_id,'payerAccountId',payer.account_id,'vaultRef',payer.secret_ref,'providerOrg',payer.provider_org,
  'providerProject',payer.provider_project,'executorDigest',e.executor_digest,'routeId','creative-flow-research-model-v1',
  'expiresAt',cutoff,'boundMicros',(r.reserved_usd*1000000)::bigint);
END $$;

-- Settlement may arrive after revocation. A settled model call still needs
-- its original send claim. Uncertain exposure remains held for reconciliation.
CREATE FUNCTION sophia.creative_flow_research_settlement_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM sophia.creative_flow_research_runs r WHERE (r.project_id,r.allowance_id)=(NEW.project_id,NEW.allowance_id))
   AND NOT EXISTS(SELECT 1 FROM sophia.creative_flow_research_sends s WHERE (s.project_id,s.reservation_id)=(NEW.project_id,NEW.id)) THEN
  RAISE EXCEPTION 'Research operation has no qualified model send claim' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_research_settlement_guard BEFORE UPDATE OF state ON sophia.research_reservations
 FOR EACH ROW WHEN(NEW.state='settled' AND OLD.state IS DISTINCT FROM NEW.state)
 EXECUTE FUNCTION sophia.creative_flow_research_settlement_guard();

-- Settle or release only a provably terminal task with no outstanding calls.
-- Invoked under the incumbent project lock at denial, publish or settle.
CREATE FUNCTION sophia.close_creative_flow_research(p_project uuid,p_task uuid) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE run sophia.creative_flow_research_runs; a sophia.research_allowances; o sophia.creative_flow_operations;
BEGIN
 SELECT r.* INTO run FROM sophia.creative_flow_research_runs r JOIN sophia.jobs j ON (j.project_id,j.id)=(r.project_id,r.task_id)
 WHERE (r.project_id,r.task_id)=(p_project,p_task) AND j.state IN ('succeeded','failed','cancelled');
 IF NOT FOUND THEN RETURN; END IF;
 SELECT * INTO STRICT a FROM sophia.research_allowances WHERE (project_id,id)=(p_project,run.allowance_id);
 SELECT * INTO STRICT o FROM sophia.creative_flow_operations WHERE id=run.operation_id FOR UPDATE;
 IF o.state NOT IN ('queued','claimed') THEN RETURN; END IF;
 PERFORM sophia.creative_flow_lock_budget();
 IF o.state='queued' AND NOT EXISTS(SELECT 1 FROM sophia.research_reservations WHERE (project_id,allowance_id)=(p_project,a.id)) THEN
  UPDATE sophia.creative_flow_operations SET state='denied',reason='research_before_model' WHERE id=o.id;
 ELSIF o.state='claimed' AND a.reserved_usd=0 AND a.uncertain_usd=0 AND a.spent_usd*1000000<=o.model_micros THEN
  PERFORM sophia.finish_creative_flow_live(p_project,o.id,'settled',(a.spent_usd*1000000)::bigint);
 END IF;
END $$;

-- Amend the exact existing entry points with checked anchors so the shared
-- native paths retain their existing policy and ordering for other purposes.
DO $$
DECLARE d text; anchor text;
BEGIN
 d:=pg_get_functiondef('sophia.native_delivery_ineligible(sophia.outbox,sophia.goals,sophia.commands,sophia.execution_bindings,sophia.runtime_instances)'::regprocedure);
 anchor:='  -- CON-N1-BEGIN';
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research delivery seam changed'; END IF;
 d:=replace(d,' STABLE SECURITY DEFINER',' VOLATILE SECURITY DEFINER');
 EXECUTE replace(d,anchor,$a$  WHEN sophia.creative_flow_research_delivery(o,b,rt) IS NOT NULL
   THEN 'the qualified Work Research binding changed'
$a$||anchor);

 d:=pg_get_functiondef('sophia.research_scope_of(bytea,text,text,jsonb,boolean)'::regprocedure);
 anchor:=' s:=ROW(rt.project_id';
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research runtime scope seam changed'; END IF;
 EXECUTE replace(d,anchor,$a$ PERFORM sophia.creative_flow_research_require_scope(rt.project_id,j.id,rt.id,rt.resource_id,p_fence);
$a$||anchor);

 d:=pg_get_functiondef('sophia.runtime_research_context(bytea,text,text,jsonb)'::regprocedure);
 anchor:=$a$'roster',(SELECT$a$;
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research context roster seam changed'; END IF;
 d:=replace(d,anchor,$a$'roster',CASE WHEN EXISTS(SELECT 1 FROM sophia.creative_flow_research_runs q
  WHERE (q.project_id,q.task_id)=(s.project_id,s.job_id)) THEN '[]'::jsonb ELSE (SELECT$a$);
 anchor:=$a$i.revoked_at IS NULL) x));$a$;
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research context roster terminator changed'; END IF;
 EXECUTE replace(d,anchor,$a$i.revoked_at IS NULL) x) END);$a$);

 d:=pg_get_functiondef('sophia.runtime_poll(bytea,text,text,bigint,integer)'::regprocedure);
 anchor:=' UPDATE sophia.runtime_instances SET seen_at=';
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research runtime poll lock seam changed'; END IF;
 d:=replace(d,anchor,$a$ IF EXISTS(SELECT 1 FROM sophia.creative_flow_research_executors ex
  WHERE (ex.project_id,ex.native_resource_id)=(rt.project_id,rt.resource_id)) THEN
  rt:=sophia.runtime_lease(p_token_sha256,p_unit,p_bridge);
 END IF;
$a$||anchor);
 anchor:=$a$WHEN rc.kind='create' AND EXISTS(
   SELECT 1 FROM sophia.native_interactive_runs$a$;
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research runtime poll seam changed'; END IF;
 EXECUTE replace(d,anchor,$a$WHEN rc.kind='create' AND EXISTS(
   SELECT 1 FROM sophia.creative_flow_research_runs q
    WHERE (q.project_id,q.attempt_id)=(rc.project_id,rc.attempt_id)
     AND NOT sophia.creative_flow_research_current(q)
 ) THEN jsonb_set(rc.body,'{payload}','{"scrubbed":true}'::jsonb)
 $a$||anchor);

 d:=pg_get_functiondef('sophia.reserve_research(uuid,uuid,text,text,text,numeric,text)'::regprocedure);
 anchor:=' IF p_amount IS NULL';
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research reserve seam changed'; END IF;
 d:=replace(d,anchor,$a$ IF EXISTS(SELECT 1 FROM sophia.creative_flow_research_runs WHERE (project_id,allowance_id)=(p_project,p_allowance))
 THEN RETURN sophia.creative_flow_research_reserve(p_project,p_allowance,p_key,p_kind,p_provider,p_amount,p_purpose); END IF;
$a$||anchor);
 anchor:='FROM sophia.research_allowances x WHERE x.project_id=p_project;';
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research project totals seam changed'; END IF;
 EXECUTE replace(d,anchor,$a$FROM sophia.research_allowances x WHERE x.project_id=p_project
  AND NOT EXISTS(SELECT 1 FROM sophia.creative_flow_research_runs q WHERE (q.project_id,q.allowance_id)=(x.project_id,x.id));$a$);

 d:=pg_get_functiondef('sophia.research_task_funding(uuid,uuid)'::regprocedure);
 anchor:=' SELECT * INTO t FROM sophia.api_contribution_tasks';
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research funding read seam changed'; END IF;
 EXECUTE replace(d,anchor,$a$ IF EXISTS(SELECT 1 FROM sophia.creative_flow_research_runs WHERE (project_id,task_id)=(p_project,p_job))
 THEN RAISE EXCEPTION 'No research runtime reports the dedicated payer through the generic funding view' USING ERRCODE='55000'; END IF;
$a$||anchor);

 d:=pg_get_functiondef('sophia.runtime_research_settle(bytea,text,text,jsonb)'::regprocedure);
 anchor:=' RETURN jsonb_build_object';
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research settle seam changed'; END IF;
 EXECUTE replace(d,anchor,' PERFORM sophia.close_creative_flow_research(s.project_id,s.job_id);'||E'\n'||anchor);
END $$;

-- Jobs may terminate through a worker or native receipt rather than submit.
-- At these boundaries the project is already serialized. Use a nonblocking
-- project lock for other writers, retaining the exposure if it must wait.
CREATE FUNCTION sophia.creative_flow_research_close_job() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF sophia.actor_id() IS NOT NULL OR NOT EXISTS(
  SELECT 1 FROM sophia.creative_flow_research_runs WHERE (project_id,task_id)=(NEW.project_id,NEW.id)
 ) THEN RETURN NEW; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=NEW.project_id FOR UPDATE SKIP LOCKED;
 IF FOUND THEN PERFORM sophia.close_creative_flow_research(NEW.project_id,NEW.id); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_research_close_job AFTER UPDATE OF state ON sophia.jobs
 FOR EACH ROW WHEN(OLD.state IS DISTINCT FROM NEW.state AND NEW.state IN ('succeeded','failed','cancelled'))
 EXECUTE FUNCTION sophia.creative_flow_research_close_job();

REVOKE ALL ON FUNCTION sophia.creative_flow_research_executor_current(sophia.creative_flow_research_executors),
 sophia.creative_flow_research_review_current(sophia.creative_flow_research_executors,uuid,bytea),
 sophia.creative_flow_research_current(sophia.creative_flow_research_runs),
 sophia.creative_flow_research_receipt(sophia.creative_flow_research_runs),
 sophia.creative_flow_research_delivery(sophia.outbox,sophia.execution_bindings,sophia.runtime_instances),
 sophia.creative_flow_research_command(),sophia.creative_flow_research_require_scope(uuid,uuid,uuid,uuid,boolean),
 sophia.creative_flow_research_reserve(uuid,uuid,text,text,text,numeric,text),
 sophia.claim_creative_flow_research_model_send(bytea,text,text,jsonb),sophia.creative_flow_research_settlement_guard(),
 sophia.close_creative_flow_research(uuid,uuid),sophia.creative_flow_research_close_job()
 FROM PUBLIC,sophia_api,sophia_worker;

COMMIT;
