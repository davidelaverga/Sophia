-- CF-03L. Existing native Finch authority and the single 0194 promotional
-- ledger meet only at a separately enrolled, private metered send.
BEGIN;

CREATE TABLE sophia.creative_flow_finch_policies (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL,
 native_grant_id uuid NOT NULL,
 payer_resource_id uuid NOT NULL REFERENCES sophia.creative_flow_live_payer(resource_id),
 phase text NOT NULL CHECK(phase IN ('b1','b2')),
 stage_executor_digest text NOT NULL CHECK(stage_executor_digest ~ '^[0-9a-f]{64}$'),
 sender_login name NOT NULL,
 sender_role_oid oid NOT NULL,
 approval_ref uuid NOT NULL UNIQUE,
 model text NOT NULL CHECK(model='gpt-6.1-sol'),
 service_tier text NOT NULL CHECK(service_tier='default'),
 pricing_region text NOT NULL CHECK(pricing_region ~ '^[A-Za-z0-9_.-]{1,100}$'),
 cache_retention text NOT NULL CHECK(cache_retention='default'),
 input_rate numeric NOT NULL,
 cache_read_rate numeric NOT NULL,
 cache_write_rate numeric NOT NULL,
 output_rate numeric NOT NULL,
 max_input_bytes integer NOT NULL CHECK(max_input_bytes BETWEEN 1 AND 262144),
 framing_tokens integer NOT NULL CHECK(framing_tokens BETWEEN 1 AND 262144),
 max_output_tokens integer NOT NULL CHECK(max_output_tokens BETWEEN 16 AND 16000),
 max_calls integer NOT NULL CHECK(max_calls BETWEEN 1 AND 8),
 run_bound_micros bigint NOT NULL CHECK(run_bound_micros BETWEEN 1 AND 150000000),
 dispatch_timeout_ms integer NOT NULL CHECK(dispatch_timeout_ms BETWEEN 1 AND 120000),
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at) AND expires_at<='2027-01-10 00:00:00+00'),
 revoked_at timestamptz,
 FOREIGN KEY(project_id,native_grant_id) REFERENCES sophia.native_interactive_grants(project_id,id),
 CHECK((input_rate,cache_read_rate,cache_write_rate,output_rate)=(2,0.1,2.5,10)),
 CHECK(max_input_bytes+framing_tokens+max_output_tokens<272000),
 CHECK(ceil((max_input_bytes+framing_tokens)*cache_write_rate+max_output_tokens*output_rate)<=run_bound_micros)
);
CREATE UNIQUE INDEX creative_flow_finch_one_policy ON sophia.creative_flow_finch_policies(project_id,native_grant_id)
 WHERE revoked_at IS NULL;
CREATE TRIGGER creative_flow_finch_policy_immutable BEFORE UPDATE OR DELETE
 ON sophia.creative_flow_finch_policies FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_resource_immutable();

CREATE TABLE sophia.creative_flow_finch_runs (
 project_id uuid NOT NULL,
 run_id uuid NOT NULL,
 policy_id uuid NOT NULL REFERENCES sophia.creative_flow_finch_policies(id),
 operation_id uuid NOT NULL UNIQUE REFERENCES sophia.creative_flow_operations(id),
 PRIMARY KEY(project_id,run_id),
 FOREIGN KEY(project_id,run_id) REFERENCES sophia.native_interactive_runs(project_id,id)
);
CREATE TRIGGER creative_flow_finch_run_immutable BEFORE UPDATE OR DELETE
 ON sophia.creative_flow_finch_runs FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_resource_immutable();

CREATE TABLE sophia.creative_flow_finch_sends (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL,
 run_id uuid NOT NULL,
 reservation_id uuid NOT NULL,
 ordinal integer NOT NULL CHECK(ordinal BETWEEN 1 AND 8),
 binding jsonb NOT NULL CHECK(jsonb_typeof(binding)='object'),
 bound_micros bigint NOT NULL CHECK(bound_micros BETWEEN 1 AND 150000000),
 authorized_at timestamptz,
 outcome text CHECK(outcome IN ('settled','uncertain')),
 evidence jsonb,
 cost_micros bigint,
 UNIQUE(project_id,run_id,ordinal), UNIQUE(project_id,reservation_id),
 FOREIGN KEY(project_id,run_id) REFERENCES sophia.creative_flow_finch_runs(project_id,run_id),
 FOREIGN KEY(project_id,reservation_id) REFERENCES sophia.research_reservations(project_id,id),
 CHECK((outcome IS NOT DISTINCT FROM 'settled')=(cost_micros IS NOT NULL)),
 CHECK((outcome IS NOT DISTINCT FROM 'settled')=(evidence IS NOT NULL)),
 CHECK(cost_micros IS NULL OR (authorized_at IS NOT NULL AND cost_micros BETWEEN 0 AND bound_micros))
);
CREATE UNIQUE INDEX creative_flow_finch_response_once ON sophia.creative_flow_finch_sends((evidence->>'responseId'))
 WHERE outcome='settled';
ALTER TABLE sophia.creative_flow_finch_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.creative_flow_finch_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.creative_flow_finch_sends ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.creative_flow_finch_policies,sophia.creative_flow_finch_runs,sophia.creative_flow_finch_sends
 FROM PUBLIC,sophia_api,sophia_worker;

CREATE FUNCTION sophia.creative_flow_finch_send_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.outcome IS NULL
  AND (to_jsonb(OLD)-ARRAY['authorized_at','outcome','evidence','cost_micros'])=
      (to_jsonb(NEW)-ARRAY['authorized_at','outcome','evidence','cost_micros'])
  AND (OLD.authorized_at IS NOT DISTINCT FROM NEW.authorized_at
   OR (OLD.authorized_at IS NULL AND NEW.authorized_at IS NOT NULL AND NEW.outcome IS NULL))
 THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Finch send identity and terminal outcome are immutable' USING ERRCODE='55000';
END $$;
CREATE TRIGGER creative_flow_finch_send_immutable BEFORE UPDATE OR DELETE
 ON sophia.creative_flow_finch_sends FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_finch_send_immutable();

CREATE FUNCTION sophia.creative_flow_finch_hold_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE used_micros bigint; unresolved bigint; terminal boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'A claimed Finch hold cannot be erased' USING ERRCODE='42501'; END IF;
 IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NEW; END IF;
 IF (OLD.state,NEW.state) IS DISTINCT FROM ('claimed'::text,'settled'::text)
  OR (to_jsonb(OLD)-ARRAY['state','settled_micros'])<>(to_jsonb(NEW)-ARRAY['state','settled_micros']) THEN
  RAISE EXCEPTION 'A claimed Finch hold requires metered closure' USING ERRCODE='42501'; END IF;
 SELECT sum(s.cost_micros)::bigint,count(*) FILTER(WHERE s.outcome IS DISTINCT FROM 'settled'),
  bool_and(j.state IN ('succeeded','failed','cancelled'))
 INTO used_micros,unresolved,terminal
 FROM sophia.creative_flow_finch_runs h
 JOIN sophia.creative_flow_finch_sends s ON (s.project_id,s.run_id)=(h.project_id,h.run_id)
 JOIN sophia.native_interactive_runs r ON (r.project_id,r.id)=(h.project_id,h.run_id)
 JOIN sophia.jobs j ON (j.project_id,j.id)=(r.project_id,r.task_id)
 WHERE h.operation_id=OLD.id;
 IF terminal IS NOT TRUE OR unresolved<>0 OR used_micros IS NULL OR NEW.settled_micros IS DISTINCT FROM used_micros THEN
  RAISE EXCEPTION 'A claimed Finch hold requires metered closure' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_finch_hold_guard BEFORE UPDATE OR DELETE ON sophia.creative_flow_operations
 FOR EACH ROW WHEN(OLD.live_route='creative-flow-finch-prototype-v1' AND OLD.state IN ('claimed','settled'))
 EXECUTE FUNCTION sophia.creative_flow_finch_hold_guard();

-- Already verified runtime scope takes the project fence. Continue in the
-- lock order shared by the funding lanes: payer/account, then pilot budget.
CREATE FUNCTION sophia.creative_flow_finch_scope(p_token bytea,p_unit text,p_bridge text,p jsonb,
 OUT run sophia.native_interactive_runs,OUT approval sophia.creative_flow_finch_policies,
 OUT resource sophia.creative_flow_resources,OUT reservation sophia.research_reservations,OUT deadline timestamptz
) LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE q sophia.native_interactive_grants; sourced sophia.native_sourced_explore_inputs;
 child sophia.native_interactive_revisions; sender oid; quoted bigint; cutoff timestamptz;
 keys text[]:=ARRAY['executorDigest','projectId','nativeResourceId','payerResourceId','attemptId','nativeSessionId',
  'commandId','authorityEpoch','stage','phase','routeId','revisionBindingSha256','provider','model','expiresAt',
  'callId','ordinal','maxCalls','nativeReservationId','requestSha256','requestBytes','inputBound','maxOutputTokens','boundMicros'];
BEGIN
 sender:=sophia.creative_flow_research_meter_role(session_user);
 IF sender IS NULL OR sophia.actor_id() IS NOT NULL THEN
  RAISE EXCEPTION 'Private Finch sender required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT (p ?& keys) OR p-keys<>'{}'::jsonb
  OR jsonb_typeof(p->'requestSha256') IS DISTINCT FROM 'string'
  OR coalesce(p->>'requestSha256','') !~ '^[0-9a-f]{64}$'
  OR coalesce(p->>'callId','') !~ '^llm-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN
  RAISE EXCEPTION 'Invalid Finch send binding' USING ERRCODE='22023'; END IF;

 run:=sophia.native_interactive_runtime_scope(p_token,p_unit,p_bridge,p,true);
 SELECT * INTO STRICT q FROM sophia.native_interactive_grants WHERE (project_id,id)=(run.project_id,run.grant_id);
 SELECT e.* INTO approval FROM sophia.creative_flow_finch_policies e
 WHERE (e.project_id,e.native_grant_id,e.sender_login,e.sender_role_oid)=(run.project_id,run.grant_id,session_user,sender)
  AND e.revoked_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Finch pricing approval unavailable' USING ERRCODE='42501'; END IF;
 SELECT * INTO resource FROM sophia.creative_flow_resources
 WHERE (project_id,id,owner_id)=(run.project_id,approval.payer_resource_id,run.actor_id) FOR UPDATE;
 IF NOT FOUND OR (p->>'projectId',p->>'nativeResourceId',p->>'payerResourceId',p->>'executorDigest',
  p->>'stage',p->>'phase',p->>'provider',p->>'model')
  IS DISTINCT FROM (run.project_id::text,q.resource_id::text,resource.id::text,q.executor_digest,
   'prototype'::text,approval.phase,q.provider,approval.model)
  OR (q.provider,q.model) IS DISTINCT FROM ('openai-creative-flow-finch'::text,approval.model) THEN
  RAISE EXCEPTION 'Finch payer or executor binding differs' USING ERRCODE='42501'; END IF;
 PERFORM sophia.creative_flow_lock_payer_account(resource.account_id);
 IF NOT EXISTS(
  SELECT 1 FROM sophia.runtime_commands cmd
  JOIN sophia.runtime_receipts rr ON (rr.project_id,rr.runtime_command_id)=(cmd.project_id,cmd.id)
  JOIN sophia.goals g ON (g.project_id,g.id)=(run.project_id,run.goal_id)
  WHERE (cmd.project_id,cmd.attempt_id,cmd.runtime_id,cmd.kind,rr.stage,rr.native_session_id)=
   (run.project_id,run.attempt_id,q.runtime_id,'create','delivered',p->>'nativeSessionId')
   AND cmd.id=sophia.uuid_or_null(p->>'commandId') AND cmd.authority_epoch=g.authority_epoch
   AND cmd.authority_epoch=sophia.conversation_ledger_amount(p,'authorityEpoch')
 ) THEN RAISE EXCEPTION 'Finch call does not name its delivered command' USING ERRCODE='42501'; END IF;

 IF approval.phase='b1' THEN
  SELECT * INTO sourced FROM sophia.native_sourced_explore_inputs WHERE (project_id,run_id)=(run.project_id,run.id);
  PERFORM sophia.lock_native_sourced_explore_report(run,sourced);
  IF p->>'routeId' IS DISTINCT FROM 'native-interactive-v1' OR p->'revisionBindingSha256'<>'null'::jsonb
   OR q.tool_digest IS DISTINCT FROM 'sha256:'||encode(sha256(convert_to(
    E'sophia.native-interactive-inputs.v1\ninteractive_read_input\ninteractive_submit_finch_b1','UTF8')),'hex')
   OR sourced.read_at IS NULL OR sophia.native_sourced_explore_report(run,sourced) IS NULL
   OR (SELECT count(*) FROM (
    SELECT 1 FROM sophia.native_interactive_source_releases x
    WHERE (x.project_id,x.grant_id)=(run.project_id,run.grant_id) AND x.revoked_at IS NULL
     AND (x.source_id,x.source_sha256) IN ((sourced.citation_a,sourced.citation_a_sha256),(sourced.citation_b,sourced.citation_b_sha256))
    ORDER BY x.source_id FOR SHARE
   ) releases)<>2 THEN RAISE EXCEPTION 'Finch B1 source release unavailable' USING ERRCODE='42501'; END IF;
 ELSE
  SELECT * INTO child FROM sophia.native_interactive_revisions WHERE (project_id,run_id)=(run.project_id,run.id);
  IF child.run_id IS NULL OR p->>'routeId' IS DISTINCT FROM 'native-interactive-revision-v1'
   OR p->>'revisionBindingSha256' IS DISTINCT FROM child.binding_sha256
   OR q.tool_digest IS DISTINCT FROM sophia.native_interactive_revision_tool_digest() THEN
   RAISE EXCEPTION 'Finch B2 revision binding unavailable' USING ERRCODE='42501'; END IF;
 END IF;

 SELECT * INTO reservation FROM sophia.research_reservations x
 WHERE (x.project_id,x.id,x.allowance_id)=(run.project_id,sophia.uuid_or_null(p->>'nativeReservationId'),run.allowance_id)
  AND x.reservation_key='sophia-'||run.attempt_id||':'||(p->>'callId')
  AND (x.kind,x.provider,x.purpose,x.state)=('model',q.provider,'call','reserved')
 FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Finch native reservation unavailable' USING ERRCODE='42501'; END IF;
 quoted:=ceil((approval.max_input_bytes+approval.framing_tokens)
  *greatest(approval.input_rate,approval.cache_read_rate,approval.cache_write_rate)
  +approval.max_output_tokens*approval.output_rate)::bigint;
 IF sophia.conversation_ledger_amount(p,'requestBytes') NOT BETWEEN 1 AND approval.max_input_bytes
  OR sophia.conversation_ledger_amount(p,'inputBound')<>approval.max_input_bytes+approval.framing_tokens
  OR sophia.conversation_ledger_amount(p,'maxOutputTokens')<>approval.max_output_tokens
  OR sophia.conversation_ledger_amount(p,'boundMicros')<>quoted OR reservation.reserved_usd*1000000<>quoted
  OR sophia.conversation_ledger_amount(p,'maxCalls')<>approval.max_calls
  OR sophia.conversation_ledger_amount(p,'ordinal') NOT BETWEEN 1 AND approval.max_calls THEN
  RAISE EXCEPTION 'Finch reservation does not match the approved envelope' USING ERRCODE='42501'; END IF;
 cutoff:=sophia.creative_flow_expiry(p->>'expiresAt');
 deadline:=least(cutoff,approval.expires_at,q.expires_at);
 IF cutoff IS NULL OR cutoff>'2027-01-09 23:00:00+00' OR
  deadline<=clock_timestamp()+make_interval(secs=>approval.dispatch_timeout_ms/1000.0) THEN
  RAISE EXCEPTION 'Finch dispatch cannot fit before expiry' USING ERRCODE='42501'; END IF;
END $$;

CREATE FUNCTION sophia.creative_flow_finch_funding_current(
 o sophia.creative_flow_operations,m sophia.creative_flow_finch_policies,r sophia.creative_flow_resources,p_deadline timestamptz
) RETURNS timestamptz LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE cap bigint; checked record; cutoff timestamptz;
BEGIN
 PERFORM 1 FROM sophia.project_members member JOIN sophia.projects project ON project.id=member.project_id
 WHERE (member.project_id,member.actor_id,member.revision)=(o.project_id,o.actor_id,o.membership_revision)
  AND project.archived_at IS NULL AND member.active AND member.role IN ('admin','editor') FOR SHARE OF member;
 IF NOT FOUND THEN RAISE EXCEPTION 'Finch payer membership changed' USING ERRCODE='42501'; END IF;
 cap:=sophia.creative_flow_lock_budget();
 SELECT * INTO checked FROM sophia.creative_flow_live_check(o);
 cutoff:=least(p_deadline,checked.deadline);
 IF o.state<>'claimed' OR o.live_route IS DISTINCT FROM 'creative-flow-finch-prototype-v1'
  OR o.model_micros IS DISTINCT FROM m.run_bound_micros OR o.tool_micros<>0
  OR checked.reason IS NOT NULL OR checked.executor IS DISTINCT FROM m.stage_executor_digest
  OR sophia.creative_flow_limit_denial(r,cap,0) IS NOT NULL
  OR (cutoff>clock_timestamp()+make_interval(secs=>m.dispatch_timeout_ms/1000.0)) IS NOT TRUE THEN
  RAISE EXCEPTION 'Finch shared funding unavailable' USING ERRCODE='42501'; END IF;
 RETURN cutoff;
END $$;

CREATE FUNCTION sophia.claim_creative_flow_finch_send(p_token bytea,p_unit text,p_bridge text,p jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE scope record; r sophia.native_interactive_runs; m sophia.creative_flow_finch_policies;
 resource sophia.creative_flow_resources; hold sophia.creative_flow_finch_runs;
 o sophia.creative_flow_operations; s sophia.creative_flow_finch_sends;
 native_id uuid; next_ordinal integer; used_micros numeric; booked jsonb; cutoff timestamptz; bound bigint;
BEGIN
 SELECT * INTO scope FROM sophia.creative_flow_finch_scope(p_token,p_unit,p_bridge,p);
 r:=scope.run; m:=scope.approval; resource:=scope.resource; native_id:=(scope.reservation).id;
 cutoff:=scope.deadline; bound:=sophia.conversation_ledger_amount(p,'boundMicros');
 SELECT * INTO hold FROM sophia.creative_flow_finch_runs WHERE (project_id,run_id)=(r.project_id,r.id);
 IF NOT FOUND THEN
  -- The signed native run supplies the actual owner actor. Only the existing
  -- same-owner grant may book the incumbent operation under that identity.
  PERFORM set_config('sophia.actor_id',r.actor_id::text,true);
  booked:=sophia.queue_creative_flow_live(r.project_id,'cf-finch:'||r.id,jsonb_build_object(
   'scope','project','resourceId',resource.id,'payerAccountId',resource.account_id,
   'stage','prototype','workId',r.task_id,'routeId','creative-flow-finch-prototype-v1',
   'deadline',to_char(cutoff AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'modelMicros',m.run_bound_micros,'toolMicros',0));
  PERFORM set_config('sophia.actor_id','',true);
  IF booked->>'state' IS DISTINCT FROM 'queued' THEN
   RAISE EXCEPTION 'Finch shared runway unavailable' USING ERRCODE='42501'; END IF;
  booked:=sophia.claim_creative_flow_live(r.project_id,(booked->>'operationId')::uuid,m.stage_executor_digest);
  IF booked->>'state' IS DISTINCT FROM 'claimed' THEN
   RAISE EXCEPTION 'Finch shared claim unavailable' USING ERRCODE='42501'; END IF;
  INSERT INTO sophia.creative_flow_finch_runs(project_id,run_id,policy_id,operation_id)
   VALUES(r.project_id,r.id,m.id,(booked->>'operationId')::uuid) RETURNING * INTO hold;
 END IF;
 IF hold.policy_id<>m.id THEN RAISE EXCEPTION 'Finch run approval changed' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT o FROM sophia.creative_flow_operations WHERE (project_id,id)=(r.project_id,hold.operation_id) FOR UPDATE;
 cutoff:=sophia.creative_flow_finch_funding_current(o,m,resource,cutoff);
 IF EXISTS(SELECT 1 FROM sophia.creative_flow_finch_sends x WHERE (x.project_id,x.reservation_id)=(r.project_id,native_id))
 THEN RETURN NULL; END IF;
 SELECT coalesce(max(x.ordinal),0)+1,coalesce(sum(x.cost_micros),0) INTO next_ordinal,used_micros
 FROM sophia.creative_flow_finch_sends x WHERE (x.project_id,x.run_id)=(r.project_id,r.id);
 IF next_ordinal<>sophia.conversation_ledger_amount(p,'ordinal') OR used_micros+bound>m.run_bound_micros
  OR EXISTS(SELECT 1 FROM sophia.creative_flow_finch_sends x WHERE (x.project_id,x.run_id)=(r.project_id,r.id)
    AND x.outcome IS DISTINCT FROM 'settled') THEN
  RAISE EXCEPTION 'Finch call does not fit the active run hold' USING ERRCODE='42501'; END IF;
 INSERT INTO sophia.creative_flow_finch_sends(project_id,run_id,reservation_id,ordinal,binding,bound_micros)
  VALUES(r.project_id,r.id,native_id,next_ordinal,p,bound) RETURNING * INTO s;
 RETURN jsonb_build_object('claimId',s.id,'projectId',r.project_id,'operationId',o.id,'taskId',r.task_id,
  'nativeReservationId',s.reservation_id,'callId',p->>'callId','requestSha256',p->>'requestSha256',
  'payerResourceId',resource.id,'payerAccountId',resource.account_id,'ownerId',resource.owner_id,
  'vaultRef',resource.secret_ref,'providerOrg',resource.provider_org,'providerProject',resource.provider_project,
  'approvalRef',m.approval_ref,'expiresAt',cutoff,'boundMicros',bound);
END $$;

CREATE FUNCTION sophia.authorize_creative_flow_finch_send(p_token bytea,p_unit text,p_bridge text,p_claim uuid,p jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE scope record; r sophia.native_interactive_runs; m sophia.creative_flow_finch_policies;
 o sophia.creative_flow_operations; s sophia.creative_flow_finch_sends;
BEGIN
 SELECT * INTO scope FROM sophia.creative_flow_finch_scope(p_token,p_unit,p_bridge,p);
 r:=scope.run; m:=scope.approval;
 SELECT x.* INTO o FROM sophia.creative_flow_operations x JOIN sophia.creative_flow_finch_runs h ON h.operation_id=x.id
 WHERE (h.project_id,h.run_id,h.policy_id)=(r.project_id,r.id,m.id) FOR UPDATE OF x;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM sophia.creative_flow_finch_funding_current(o,m,scope.resource,scope.deadline);
 SELECT * INTO s FROM sophia.creative_flow_finch_sends
 WHERE (project_id,run_id,id)=(r.project_id,r.id,p_claim) FOR UPDATE;
 IF NOT FOUND OR s.binding IS DISTINCT FROM p OR s.authorized_at IS NOT NULL OR s.outcome IS NOT NULL THEN RETURN false; END IF;
 UPDATE sophia.creative_flow_finch_sends SET authorized_at=clock_timestamp() WHERE id=s.id;
 RETURN true;
END $$;

-- Job terminality permits collection of metered usage. It never certifies
-- usage or erases an open or uncertain private claim.
CREATE FUNCTION sophia.close_creative_flow_finch(p_project uuid,p_run uuid) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE operation uuid; used_micros bigint;
BEGIN
 SELECT h.operation_id INTO operation FROM sophia.creative_flow_finch_runs h
 JOIN sophia.native_interactive_runs r ON (r.project_id,r.id)=(h.project_id,h.run_id)
 JOIN sophia.jobs j ON (j.project_id,j.id)=(r.project_id,r.task_id)
 WHERE (h.project_id,h.run_id)=(p_project,p_run) AND j.state IN ('succeeded','failed','cancelled');
 IF NOT FOUND OR EXISTS(SELECT 1 FROM sophia.creative_flow_finch_sends
  WHERE (project_id,run_id)=(p_project,p_run) AND outcome IS DISTINCT FROM 'settled') THEN RETURN; END IF;
 SELECT sum(cost_micros)::bigint INTO used_micros FROM sophia.creative_flow_finch_sends
 WHERE (project_id,run_id)=(p_project,p_run);
 IF used_micros IS NOT NULL THEN
  PERFORM sophia.finish_creative_flow_live(p_project,operation,'settled',used_micros); END IF;
END $$;

CREATE FUNCTION sophia.creative_flow_finch_close_job() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE run_id uuid;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RETURN NEW; END IF;
 SELECT r.id INTO run_id FROM sophia.native_interactive_runs r
 JOIN sophia.creative_flow_finch_runs h ON (h.project_id,h.run_id)=(r.project_id,r.id)
 WHERE (r.project_id,r.task_id)=(NEW.project_id,NEW.id);
 IF NOT FOUND THEN RETURN NEW; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=NEW.project_id FOR UPDATE SKIP LOCKED;
 IF FOUND THEN PERFORM sophia.close_creative_flow_finch(NEW.project_id,run_id); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_finch_close_job AFTER UPDATE OF state ON sophia.jobs FOR EACH ROW
 WHEN(OLD.state IS DISTINCT FROM NEW.state AND NEW.state IN ('succeeded','failed','cancelled'))
 EXECUTE FUNCTION sophia.creative_flow_finch_close_job();

CREATE FUNCTION sophia.record_creative_flow_finch_outcome(p_claim uuid,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE sender oid; s sophia.creative_flow_finch_sends; m sophia.creative_flow_finch_policies;
 input_count bigint; cached bigint; written bigint; output_count bigint; total bigint; cost bigint;
 kind text:=p->>'outcome'; receipt jsonb;
BEGIN
 sender:=sophia.creative_flow_research_meter_role(session_user);
 IF sender IS NULL OR sophia.actor_id() IS NOT NULL THEN
  RAISE EXCEPTION 'Private Finch sender required' USING ERRCODE='42501'; END IF;
 SELECT x.* INTO s FROM sophia.creative_flow_finch_sends x
 JOIN sophia.creative_flow_finch_runs h ON (h.project_id,h.run_id)=(x.project_id,x.run_id)
 JOIN sophia.creative_flow_finch_policies a ON a.id=h.policy_id
 WHERE x.id=p_claim AND (a.sender_login,a.sender_role_oid)=(session_user,sender);
 IF NOT FOUND OR p->'requestSha256' IS DISTINCT FROM s.binding->'requestSha256' THEN RETURN NULL; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=s.project_id FOR UPDATE;
 SELECT * INTO STRICT s FROM sophia.creative_flow_finch_sends WHERE id=p_claim FOR UPDATE;
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR kind IS NULL OR kind NOT IN ('settled','uncertain') THEN RETURN NULL; END IF;
 IF kind='uncertain' AND p-ARRAY['outcome','requestSha256']<>'{}'::jsonb THEN RETURN NULL; END IF;
 IF s.outcome='uncertain' AND kind<>'uncertain' THEN RETURN NULL; END IF;
 IF s.outcome='settled' AND kind='settled' AND s.evidence IS DISTINCT FROM p THEN RETURN NULL; END IF;
 IF s.outcome IS NULL AND kind='uncertain' THEN
  UPDATE sophia.creative_flow_finch_sends SET outcome='uncertain' WHERE id=s.id RETURNING * INTO s;
 ELSIF s.outcome IS NULL THEN
  SELECT a.* INTO STRICT m FROM sophia.creative_flow_finch_policies a
  JOIN sophia.creative_flow_finch_runs h ON a.id=h.policy_id WHERE (h.project_id,h.run_id)=(s.project_id,s.run_id);
  IF s.authorized_at IS NULL
   OR p-ARRAY['outcome','requestSha256','responseId','model','serviceTier','inputTokens','cachedTokens','cacheWriteTokens',
    'outputTokens','totalTokens','costMicros']<>'{}'::jsonb
   OR jsonb_typeof(p->'responseId') IS DISTINCT FROM 'string'
   OR (p->>'responseId') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$'
   OR (p->>'model',p->>'serviceTier') IS DISTINCT FROM (m.model,m.service_tier) THEN RETURN NULL; END IF;
  input_count:=sophia.conversation_ledger_amount(p,'inputTokens');
  cached:=sophia.conversation_ledger_amount(p,'cachedTokens');
  written:=sophia.conversation_ledger_amount(p,'cacheWriteTokens');
  output_count:=sophia.conversation_ledger_amount(p,'outputTokens');
  total:=sophia.conversation_ledger_amount(p,'totalTokens');
  IF input_count NOT BETWEEN 1 AND m.max_input_bytes+m.framing_tokens OR output_count NOT BETWEEN 1 AND m.max_output_tokens
   OR cached+written>input_count OR total<>input_count+output_count THEN RETURN NULL; END IF;
  cost:=ceil((input_count-cached-written)*m.input_rate+cached*m.cache_read_rate
   +written*m.cache_write_rate+output_count*m.output_rate)::bigint;
  IF cost>s.bound_micros OR cost<>sophia.conversation_ledger_amount(p,'costMicros') THEN RETURN NULL; END IF;
  UPDATE sophia.creative_flow_finch_sends SET outcome='settled',evidence=p,cost_micros=cost
   WHERE id=s.id RETURNING * INTO s;
 END IF;
 IF s.outcome='settled' THEN PERFORM sophia.close_creative_flow_finch(s.project_id,s.run_id); END IF;
 receipt:=jsonb_build_object('callId',s.binding->>'callId','nativeReservationId',s.reservation_id,
   'requestSha256',s.binding->>'requestSha256','outcome',s.outcome);
 IF s.outcome='settled' THEN
  receipt:=receipt||jsonb_build_object('providerRequestId',s.evidence->>'responseId','costMicros',s.cost_micros); END IF;
 RETURN receipt;
END $$;

REVOKE ALL ON FUNCTION sophia.creative_flow_finch_send_immutable(),sophia.creative_flow_finch_hold_guard(),
 sophia.creative_flow_finch_scope(bytea,text,text,jsonb),
 sophia.creative_flow_finch_funding_current(sophia.creative_flow_operations,sophia.creative_flow_finch_policies,sophia.creative_flow_resources,timestamptz),
 sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb),sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb),
 sophia.close_creative_flow_finch(uuid,uuid),sophia.creative_flow_finch_close_job(),
 sophia.record_creative_flow_finch_outcome(uuid,jsonb)
 FROM PUBLIC,sophia_api,sophia_worker;
COMMIT;
