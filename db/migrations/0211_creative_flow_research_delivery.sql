-- CF-R71. Private one-use transport of the original qualified Work Research 202.
BEGIN;

CREATE TABLE sophia.creative_flow_research_delivery_mailbox (
 project_id uuid NOT NULL,
 attempt_id uuid NOT NULL,
 runtime_id uuid NOT NULL,
 lease_id uuid NOT NULL,
 lease_epoch bigint NOT NULL,
 bridge_id text NOT NULL,
 executor_id uuid NOT NULL,
 executor_digest text NOT NULL,
 owner_id uuid NOT NULL,
 conversation_id uuid NOT NULL,
 brief_id uuid NOT NULL,
 task_id uuid NOT NULL,
 created_xid xid8 NOT NULL,
 expires_at timestamptz NOT NULL,
 body bytea CHECK(octet_length(body) BETWEEN 1 AND 64000),
 digest text CHECK(digest ~ '^[0-9a-f]{64}$'),
 state text NOT NULL DEFAULT 'preparing' CHECK(state IN ('preparing','staged','claimed','bound','expired')),
 PRIMARY KEY(runtime_id,lease_id),
 UNIQUE(project_id,attempt_id),
 FOREIGN KEY(project_id,attempt_id) REFERENCES sophia.creative_flow_research_runs(project_id,attempt_id),
 CHECK((body IS NOT NULL)=(state='staged')),
 CHECK(digest IS NOT NULL OR state IN ('preparing','expired'))
);
ALTER TABLE sophia.creative_flow_research_delivery_mailbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.creative_flow_research_delivery_mailbox FROM PUBLIC,sophia_api,sophia_worker;

CREATE FUNCTION sophia.start_work_research_delivery(p_conversation uuid,p_brief uuid,p_key text,p_question text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE c sophia.conversations; run sophia.creative_flow_research_runs;
 e sophia.creative_flow_research_executors; rt sophia.runtime_instances; o sophia.creative_flow_operations; receipt jsonb;
BEGIN
 c:=sophia.conversation_locked(p_conversation);
 PERFORM sophia.conversation_writer(c.project_id);
 IF EXISTS(SELECT 1 FROM sophia.creative_flow_operations WHERE
   (project_id,actor_id,request_key)=(c.project_id,sophia.actor_id(),p_key)) THEN
  RAISE EXCEPTION 'Work Research delivery already admitted' USING ERRCODE='23505'; END IF;
 receipt:=sophia.start_qualified_work_research(p_conversation,p_brief,p_key,p_question);
 SELECT * INTO STRICT run FROM sophia.creative_flow_research_runs WHERE
  (project_id,attempt_id)=(c.project_id,(receipt->'task'->>'attemptId')::uuid);
 SELECT * INTO STRICT e FROM sophia.creative_flow_research_executors WHERE id=run.executor_id;
 SELECT * INTO STRICT rt FROM sophia.runtime_instances WHERE
  (project_id,id,resource_id,runtime_unit_id)=(e.project_id,e.runtime_id,e.native_resource_id,e.runtime_unit_id);
 SELECT * INTO STRICT o FROM sophia.creative_flow_operations WHERE id=run.operation_id;
 IF (rt.project_id,rt.lease_id,rt.ready_state) IS DISTINCT FROM (c.project_id,e.lease_id,'ready'::text)
   OR rt.state<>'active' OR rt.bridge_instance_id IS NULL OR sophia.contribution_resource(rt.project_id,rt.resource_id)
   OR e.owner_id IS DISTINCT FROM sophia.actor_id()
   OR NOT EXISTS(SELECT 1 FROM sophia.creative_flow_sol_work x WHERE
    (x.resource_id,x.project_id,x.actor_id,x.conversation_id)=(e.resource_id,c.project_id,e.owner_id,c.id)) THEN
  RAISE EXCEPTION 'Private Work Research delivery unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO sophia.creative_flow_research_delivery_mailbox(project_id,attempt_id,runtime_id,lease_id,lease_epoch,
  bridge_id,executor_id,executor_digest,owner_id,conversation_id,brief_id,task_id,created_xid,expires_at)
 VALUES(c.project_id,run.attempt_id,rt.id,rt.lease_id,rt.lease_epoch,rt.bridge_instance_id,e.id,e.executor_digest,e.owner_id,
  c.id,run.brief_decision_id,run.task_id,pg_current_xact_id(),least(e.expires_at,o.live_deadline,
  clock_timestamp()+interval '15 minutes',timestamptz '2027-01-09 23:00:00+00'));
 RETURN receipt;
END $$;

CREATE FUNCTION sophia.stage_work_research_delivery(p_project uuid,p_attempt uuid,p_body bytea)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE value jsonb;
BEGIN
 IF p_body IS NULL OR octet_length(p_body) NOT BETWEEN 1 AND 64000 THEN RETURN false; END IF;
 value:=convert_from(p_body,'UTF8')::jsonb;
 UPDATE sophia.creative_flow_research_delivery_mailbox SET
  body=p_body,digest=encode(sha256(p_body),'hex'),state='staged'
 WHERE (project_id,attempt_id,owner_id,created_xid,state)=
  (p_project,p_attempt,sophia.actor_id(),pg_current_xact_id(),'preparing')
  AND clock_timestamp()<expires_at
  AND value->'scope'->>'conversationId'=conversation_id::text AND value->'scope'->>'briefDecisionId'=brief_id::text
  AND value->'task'->>'taskId'=task_id::text AND value->'task'->>'attemptId'=attempt_id::text
  AND value->'task'->>'projectId'=project_id::text AND value->'task'->>'kind'='research'
  AND value->'task'->>'stage'='admitted' AND value->'message'->>'actorId'=owner_id::text;
 RETURN FOUND;
END $$;

CREATE FUNCTION sophia.runtime_work_research_delivery(p_token bytea,p_unit text,p_bridge text,p_scope jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE rt sophia.runtime_instances; m sophia.creative_flow_research_delivery_mailbox;
 run sophia.creative_flow_research_runs; kind text:=p_scope->>'action'; result jsonb; effective_end timestamptz;
BEGIN
 rt:=sophia.runtime_lease(p_token,p_unit,p_bridge);
 IF rt.state<>'active' OR rt.ready_state<>'ready' OR sophia.contribution_resource(rt.project_id,rt.resource_id)
   OR rt.lease_id IS DISTINCT FROM (p_scope->>'leaseId')::uuid
   OR rt.lease_epoch IS DISTINCT FROM (p_scope->>'leaseEpoch')::bigint
   OR rt.project_id IS DISTINCT FROM (p_scope->>'projectId')::uuid THEN
  RAISE EXCEPTION 'Private Work Research generation unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO m FROM sophia.creative_flow_research_delivery_mailbox
  WHERE (runtime_id,lease_id)=(rt.id,rt.lease_id) FOR UPDATE;
 IF NOT FOUND THEN RETURN '{"state":"empty"}'::jsonb; END IF;
 IF (m.owner_id,m.conversation_id,m.brief_id,m.executor_id,m.executor_digest,m.lease_epoch,m.bridge_id)
  IS DISTINCT FROM ((p_scope->>'ownerId')::uuid,(p_scope->>'conversationId')::uuid,(p_scope->>'briefDecisionId')::uuid,
   (p_scope->>'executorId')::uuid,p_scope->>'executorDigest',rt.lease_epoch,p_bridge) THEN
  RAISE EXCEPTION 'Private Work Research scope unavailable' USING ERRCODE='42501'; END IF;
 result:=jsonb_build_object('state',m.state,'receiptSha256',m.digest,'attemptId',m.attempt_id,'taskId',m.task_id);
 IF clock_timestamp()>=m.expires_at THEN
  UPDATE sophia.creative_flow_research_delivery_mailbox SET body=NULL,state='expired'
   WHERE (runtime_id,lease_id)=(rt.id,rt.lease_id) AND state IN ('preparing','staged');
  IF kind='status' THEN RETURN result||'{"state":"expired"}'::jsonb; END IF;
  RAISE EXCEPTION 'Private Work Research delivery expired' USING ERRCODE='42501';
 END IF;
 SELECT * INTO STRICT run FROM sophia.creative_flow_research_runs WHERE (project_id,attempt_id)=(m.project_id,m.attempt_id);
 IF NOT sophia.creative_flow_research_current(run) THEN
  IF kind='status' THEN RETURN result||'{"state":"held"}'::jsonb; END IF;
  RAISE EXCEPTION 'Private Work Research authority unavailable' USING ERRCODE='42501'; END IF;
 SELECT least(m.expires_at,c.deadline) INTO effective_end FROM sophia.creative_flow_operations o
 CROSS JOIN LATERAL sophia.creative_flow_live_check(o) c WHERE o.id=run.operation_id;
 IF effective_end IS NULL OR clock_timestamp()>=effective_end THEN
  IF kind='status' THEN RETURN result||'{"state":"expired"}'::jsonb; END IF;
  RAISE EXCEPTION 'Private Work Research delivery expired' USING ERRCODE='42501'; END IF;
 result:=result||jsonb_build_object('expiresAt',to_char(effective_end AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
 IF kind='status' THEN RETURN result; END IF;
 IF kind='claim' AND m.state='staged' AND EXISTS(
   SELECT 1 FROM sophia.creative_flow_operations WHERE id=run.operation_id AND state='queued') THEN
  UPDATE sophia.creative_flow_research_delivery_mailbox SET body=NULL,state='claimed'
   WHERE (runtime_id,lease_id)=(rt.id,rt.lease_id);
  RETURN result||jsonb_build_object('state','claimed','body',encode(m.body,'base64'));
 END IF;
 IF kind='ack' AND m.state IN ('claimed','bound') AND m.digest IS NOT DISTINCT FROM p_scope->>'receiptSha256' THEN
  UPDATE sophia.creative_flow_research_delivery_mailbox SET state='bound'
   WHERE (runtime_id,lease_id)=(rt.id,rt.lease_id) AND state='claimed';
  RETURN result||'{"state":"bound"}'::jsonb;
 END IF;
 RAISE EXCEPTION 'Private Work Research delivery unavailable' USING ERRCODE='42501';
END $$;

-- Receipt-only reconciliation: linked IDs only, no raw body or admission side effects.
CREATE FUNCTION sophia.read_work_research_delivery(p_project uuid,p_conversation uuid,p_brief uuid,p_key text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('attemptId',m.attempt_id,'taskId',m.task_id)
 FROM sophia.creative_flow_research_delivery_mailbox m
 JOIN sophia.creative_flow_research_runs r ON (r.project_id,r.attempt_id)=(m.project_id,m.attempt_id)
 JOIN sophia.creative_flow_operations o ON o.id=r.operation_id AND (o.project_id,o.actor_id)=(m.project_id,m.owner_id)
 WHERE (m.project_id,m.owner_id,m.conversation_id,m.brief_id,o.request_key)=
  (p_project,sophia.actor_id(),p_conversation,p_brief,p_key)
  AND sophia.can_edit(p_project) AND m.digest IS NOT NULL
$$;

-- Run independently of worker polls, including on opted-in API restart. Keep the one-use evidence.
CREATE FUNCTION sophia.prune_work_research_delivery() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN
  RAISE EXCEPTION 'Private Work Research maintenance requires a service transaction' USING ERRCODE='42501'; END IF;
 UPDATE sophia.creative_flow_research_delivery_mailbox SET body=NULL,state='expired'
  WHERE state IN ('preparing','staged') AND expires_at<=clock_timestamp();
END $$;

REVOKE ALL ON FUNCTION sophia.start_work_research_delivery(uuid,uuid,text,text),
 sophia.stage_work_research_delivery(uuid,uuid,bytea),sophia.runtime_work_research_delivery(bytea,text,text,jsonb),
 sophia.read_work_research_delivery(uuid,uuid,uuid,text),sophia.prune_work_research_delivery()
 FROM PUBLIC,sophia_worker,sophia_api;
GRANT EXECUTE ON FUNCTION sophia.start_work_research_delivery(uuid,uuid,text,text),
 sophia.stage_work_research_delivery(uuid,uuid,bytea),sophia.runtime_work_research_delivery(bytea,text,text,jsonb),
 sophia.read_work_research_delivery(uuid,uuid,uuid,text),sophia.prune_work_research_delivery() TO sophia_api;
COMMIT;
