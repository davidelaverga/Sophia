-- CF-04C. Keep the final authority and wall-clock checks inside the transaction that admits each call.
-- Existing resource, grant, reservation, and settlement records remain authoritative.
BEGIN;

CREATE TABLE sophia.creative_flow_private_executors (
 project_id uuid NOT NULL,
 resource_id uuid NOT NULL,
 owner_id uuid NOT NULL,
 lineage_id uuid NOT NULL,
 grant_revision bigint NOT NULL CHECK (grant_revision>0),
 artifact_digest text NOT NULL CHECK (artifact_digest ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(project_id,resource_id,lineage_id,grant_revision),
 FOREIGN KEY (project_id,resource_id,owner_id) REFERENCES sophia.creative_flow_resources(project_id,id,owner_id),
 FOREIGN KEY (project_id,lineage_id) REFERENCES sophia.conversation_grants(project_id,lineage_id)
);
ALTER TABLE sophia.creative_flow_private_executors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.creative_flow_private_executors FROM PUBLIC,sophia_api,sophia_worker;

-- Old queued Ask rows have no attested executor and cannot newly claim. Existing reservations can still settle.
ALTER TABLE sophia.creative_flow_operations ADD COLUMN provider_executor_digest text
 CHECK (provider_executor_digest IS NULL OR (stage='ask' AND simulation_selection_revision IS NULL
  AND provider_executor_digest ~ '^[0-9a-f]{64}$'));

CREATE OR REPLACE FUNCTION sophia.creative_flow_funding_denial(r sophia.creative_flow_resources, p_now timestamptz)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT CASE WHEN r.revoked_at IS NOT NULL THEN 'resource_revoked'
             WHEN EXISTS (SELECT 1 FROM sophia.creative_flow_simulated_resources WHERE resource_id=r.id)
               THEN 'simulated_resource'
             WHEN sophia.creative_flow_expiry(r.expiry_evidence) IS NULL THEN 'expiry_unknown'
             WHEN sophia.creative_flow_expiry(r.expiry_evidence)<=p_now THEN 'resource_expired'
             WHEN r.no_cash_evidence_ref IS NULL OR r.funding_limit_micros IS NULL
               OR NOT EXISTS (SELECT 1 FROM sophia.api_accounts a WHERE (a.id,a.owner_id)=(r.account_id,r.owner_id)
                 AND a.provider='openai' AND a.category='api' AND a.provenance='owner_declared')
               THEN 'funding_unverified' END
$$;

CREATE OR REPLACE FUNCTION sophia.creative_flow_reply_matches(o sophia.creative_flow_operations) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.conversation_replies q
  JOIN sophia.conversation_messages m ON (m.project_id,m.id)=(q.project_id,q.message_id)
  JOIN sophia.conversations c ON (c.project_id,c.id)=(q.project_id,q.conversation_id)
  WHERE (q.project_id,q.id,q.asked_by)=(o.project_id,o.reply_id,o.actor_id)
    AND q.state='running' AND m.withdrawn_at IS NULL AND m.actor_id=o.actor_id AND m.author='member' AND c.state='open'
    AND encode(sha256(convert_to(m.body,'UTF8')),'hex')=o.draft_digest
    AND NOT EXISTS (SELECT 1 FROM sophia.conversation_reservations v WHERE (v.project_id,v.reply_id)=(q.project_id,q.id))
  FOR SHARE OF q,m,c)
$$;

CREATE OR REPLACE FUNCTION sophia.creative_flow_ask_grant(o sophia.creative_flow_operations,r sophia.creative_flow_resources)
RETURNS sophia.conversation_grants LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT g.* FROM sophia.conversation_grants g
 JOIN sophia.conversation_grant_subjects s USING (project_id,lineage_id)
 JOIN sophia.creative_flow_private_executors e
   ON (e.project_id,e.resource_id,e.owner_id,e.lineage_id,e.grant_revision)=
      (g.project_id,r.id,r.owner_id,g.lineage_id,g.grant_revision)
 WHERE (g.project_id,g.lineage_id,g.grant_revision)=(o.project_id,o.grant_lineage,o.grant_revision)
   AND s.actor_id=o.actor_id AND g.current AND g.state='enabled' AND g.unit='usd'
   AND g.route_id='creative-flow-openai-responses-v1' AND g.owner_resource_ref=r.id::text
   AND g.credential_ref='cf-vault:'||r.secret_ref::text AND g.max_calls_per_reply=1
    AND g.execution='service' AND g.executor_artifact_digest=e.artifact_digest
   AND o.provider_executor_digest=e.artifact_digest
 FOR UPDATE OF g FOR KEY SHARE OF s FOR SHARE OF e
$$;

CREATE OR REPLACE FUNCTION sophia.queue_creative_flow(p_project uuid,p_key text,p_intent jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE
 actor uuid:=sophia.actor_id(); r sophia.creative_flow_resources; o sophia.creative_flow_operations;
 cap bigint; why text; revision bigint; digest bytea; g sophia.conversation_grants;
BEGIN
 IF actor IS NULL OR p_project IS NULL OR p_intent->>'scope' IS DISTINCT FROM 'project'
 THEN RETURN sophia.creative_flow_receipt(NULL,'project_scope_required'); END IF;
 IF length(p_key) NOT BETWEEN 1 AND 160 OR p_key IS NULL THEN
  RAISE EXCEPTION 'Invalid Creative Flow request key' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project AND archived_at IS NULL FOR UPDATE;
 SELECT m.revision INTO revision FROM sophia.project_members m JOIN sophia.projects p ON p.id=m.project_id
 WHERE (m.project_id,m.actor_id)=(p_project,actor) AND p.archived_at IS NULL AND m.active AND m.role IN ('admin','editor')
 FOR SHARE OF m;
 IF revision IS NULL THEN RETURN sophia.creative_flow_receipt(NULL,'project_scope_required'); END IF;

 -- Hash only accepted contract fields. Do not retain arbitrary client JSON or embed credential data in receipts.
 digest:=sha256(convert_to(jsonb_build_array(p_intent->'resourceId',p_intent->'payerAccountId',p_intent->'routeId',
  p_intent->'stage',p_intent->'replyId',p_intent->'draftDigest',p_intent->'grantLineage',p_intent->'grantRevision',
  p_intent->'modelMicros',p_intent->'toolMicros')::text,'UTF8'));
 SELECT * INTO o FROM sophia.creative_flow_operations
  WHERE (project_id,actor_id,request_key)=(p_project,actor,p_key);
 IF FOUND THEN
  IF digest<>o.fingerprint THEN RETURN sophia.creative_flow_receipt(NULL,'key_conflict'); END IF;
  RETURN sophia.creative_flow_receipt(o);
 END IF;

 SELECT * INTO r FROM sophia.creative_flow_resources
  WHERE (project_id,id,owner_id,account_id)=(p_project,(p_intent->>'resourceId')::uuid,actor,
   (p_intent->>'payerAccountId')::uuid) FOR UPDATE;
 IF NOT FOUND OR p_intent->>'routeId' IS DISTINCT FROM 'creative-flow-openai-responses-v1'
 THEN RETURN sophia.creative_flow_receipt(NULL,'resource_binding_required'); END IF;

 o.project_id:=p_project; o.actor_id:=actor; o.resource_id:=r.id; o.membership_revision:=revision;
 o.stage:=p_intent->>'stage'; o.reply_id:=(p_intent->>'replyId')::uuid; o.draft_digest:=p_intent->>'draftDigest';
 o.grant_lineage:=(p_intent->>'grantLineage')::uuid; o.grant_revision:=(p_intent->>'grantRevision')::bigint;
 o.model_micros:=sophia.conversation_ledger_amount(p_intent,'modelMicros');
 o.tool_micros:=sophia.conversation_ledger_amount(p_intent,'toolMicros');
 IF o.stage IS NULL OR o.stage !~ '^[a-z][a-z0-9_]{0,31}$'
    OR (o.stage='ask' AND (o.reply_id IS NULL OR o.draft_digest IS NULL OR o.grant_lineage IS NULL
                         OR o.grant_revision IS NULL OR o.model_micros=0))
    OR (o.stage<>'ask' AND num_nonnulls(o.reply_id,o.draft_digest,o.grant_lineage,o.grant_revision)>0)
    OR o.model_micros+o.tool_micros NOT BETWEEN 1 AND 150000000
 THEN RETURN sophia.creative_flow_receipt(NULL,'invalid_exposure'); END IF;
 IF o.stage='ask' AND EXISTS (SELECT 1 FROM sophia.creative_flow_operations
    WHERE (project_id,reply_id)=(o.project_id,o.reply_id))
 THEN RETURN sophia.creative_flow_receipt(NULL,'reply_already_admitted'); END IF;

 -- The send check takes the same locks in the same order. Check wall time after every possibly blocking lock.
 PERFORM 1 FROM sophia.api_accounts WHERE id=r.account_id FOR SHARE;
 IF o.stage='ask' THEN
  SELECT artifact_digest INTO o.provider_executor_digest FROM sophia.creative_flow_private_executors
   WHERE (project_id,resource_id,lineage_id,grant_revision)=(o.project_id,r.id,o.grant_lineage,o.grant_revision);
  why:=sophia.creative_flow_ask_terms(o,r);
 END IF;
 cap:=sophia.creative_flow_lock_budget();
 why:=coalesce(sophia.creative_flow_funding_denial(r,clock_timestamp()),why,
               sophia.creative_flow_limit_denial(r,cap,o.model_micros+o.tool_micros));
 IF why IS NOT NULL THEN RETURN sophia.creative_flow_receipt(NULL,why); END IF;
 IF o.stage='ask' AND EXISTS(
    SELECT 1 FROM sophia.creative_flow_operations x JOIN sophia.creative_flow_resources y ON y.id=x.resource_id
    WHERE y.account_id=r.account_id AND x.stage='ask' AND x.state IN ('queued','claimed','uncertain'))
 THEN RETURN sophia.creative_flow_receipt(NULL,'ask_in_flight'); END IF;

 IF o.stage='ask' THEN
  g:=sophia.creative_flow_ask_grant(o,r);
  IF (g.expires_at>clock_timestamp()) IS NOT TRUE THEN
   RETURN sophia.creative_flow_receipt(NULL,'ask_grant_unavailable'); END IF;
 END IF;
 why:=sophia.creative_flow_funding_denial(r,clock_timestamp());
 IF why IS NOT NULL THEN RETURN sophia.creative_flow_receipt(NULL,why); END IF;

 INSERT INTO sophia.creative_flow_operations(project_id,actor_id,resource_id,membership_revision,request_key,fingerprint,
  stage,reply_id,draft_digest,grant_lineage,grant_revision,model_micros,tool_micros,state,provider_executor_digest)
 VALUES (p_project,actor,r.id,revision,p_key,digest,o.stage,o.reply_id,o.draft_digest,o.grant_lineage,o.grant_revision,
         o.model_micros,o.tool_micros,'queued',o.provider_executor_digest) RETURNING * INTO o;
 RETURN sophia.creative_flow_receipt(o);
END $$;

CREATE OR REPLACE FUNCTION sophia.claim_creative_flow(p_project uuid,p_operation uuid,p_artifact text) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.creative_flow_operations; r sophia.creative_flow_resources; cap bigint; why text; g sophia.conversation_grants;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Creative Flow sender required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE (project_id,id)=(p_project,p_operation) FOR UPDATE;
 IF NOT FOUND THEN RETURN sophia.creative_flow_receipt(NULL,'operation_unavailable'); END IF;
 IF o.state<>'queued' THEN RETURN sophia.creative_flow_receipt(o); END IF;
 -- A guessed private claim cannot consume or release a queued simulator's hold.
 IF o.simulation_selection_revision IS NOT NULL THEN
  RETURN sophia.creative_flow_receipt(NULL,'operation_unavailable'); END IF;
 PERFORM 1 FROM sophia.project_members m JOIN sophia.projects p ON p.id=m.project_id
 WHERE (m.project_id,m.actor_id,m.revision)=(p_project,o.actor_id,o.membership_revision)
  AND p.archived_at IS NULL AND m.active AND m.role IN ('admin','editor') FOR SHARE OF m;
 IF NOT FOUND THEN why:='project_authority_changed'; END IF;
 SELECT * INTO STRICT r FROM sophia.creative_flow_resources
 WHERE (project_id,id,owner_id)=(o.project_id,o.resource_id,o.actor_id) FOR UPDATE;
 PERFORM 1 FROM sophia.api_accounts WHERE id=r.account_id FOR SHARE;
 IF why IS NULL AND o.stage='ask' THEN
  IF p_artifact IS NULL OR p_artifact IS DISTINCT FROM o.provider_executor_digest THEN
   why:='ask_executor_unavailable';
  ELSE
   why:=sophia.creative_flow_ask_terms(o,r);
  END IF;
 END IF;
 cap:=sophia.creative_flow_lock_budget();
 why:=coalesce(why,sophia.creative_flow_funding_denial(r,clock_timestamp()),sophia.creative_flow_limit_denial(r,cap,0));
 IF why IS NULL AND o.stage='ask' THEN
  g:=sophia.creative_flow_ask_grant(o,r);
  IF (g.expires_at>clock_timestamp()) IS NOT TRUE THEN why:='ask_grant_unavailable'; END IF;
 END IF;
 IF why IS NULL AND o.stage='ask' THEN
  BEGIN
   UPDATE sophia.creative_flow_operations SET state='claimed' WHERE id=o.id;
   PERFORM sophia.conversation_reserve(p_project,o.reply_id,1,jsonb_build_object(
    'routeId','creative-flow-openai-responses-v1','credentialRef','cf-vault:'||r.secret_ref::text,'ownerResourceRef',r.id,
    'unit','usd','tokens',0,'priceMicros',o.model_micros+o.tool_micros));
   IF least(g.expires_at,sophia.creative_flow_expiry(r.expiry_evidence))<=clock_timestamp()
   THEN RAISE EXCEPTION 'Creative Flow authority expired' USING ERRCODE='55000'; END IF;
  EXCEPTION WHEN SQLSTATE '55000' OR SQLSTATE '40001' OR insufficient_privilege OR unique_violation THEN
   why:='ask_reservation_denied';
  END;
 END IF;
 UPDATE sophia.creative_flow_operations SET state=CASE WHEN why IS NULL THEN 'claimed' ELSE 'denied' END,reason=why
 WHERE id=o.id RETURNING * INTO o;
 IF why IS NOT NULL OR o.stage<>'ask' THEN RETURN sophia.creative_flow_receipt(o); END IF;
 RETURN sophia.creative_flow_receipt(o)||jsonb_build_object('send',jsonb_build_object(
  'projectId',r.project_id,'ownerId',r.owner_id,'resourceId',r.id,'payerAccountId',r.account_id,'provider','openai',
  'routeId','creative-flow-openai-responses-v1','providerOrg',r.provider_org,'providerProject',r.provider_project,
  'model','gpt-6-luna','reasoningEffort','high','maxOutputTokens',4096,
  'secretRef',r.secret_ref,'expiresAt',least(g.expires_at,sophia.creative_flow_expiry(r.expiry_evidence)),
  'boundMicros',o.model_micros+o.tool_micros));
END $$;

-- The old signature can read existing receipts and claim stage accounting, with no executor authority for Ask.
CREATE OR REPLACE FUNCTION sophia.claim_creative_flow(p_project uuid,p_operation uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.claim_creative_flow(p_project,p_operation,NULL::text)
$$;
REVOKE ALL ON FUNCTION sophia.claim_creative_flow(uuid,uuid,text) FROM PUBLIC,sophia_api,sophia_worker;

CREATE OR REPLACE FUNCTION sophia.finish_creative_flow(p_project uuid,p_operation uuid,p_outcome text,p_used bigint) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.creative_flow_operations; prior bigint;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Creative Flow sender required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE (project_id,id)=(p_project,p_operation) FOR UPDATE;
 IF NOT FOUND OR o.simulation_selection_revision IS NOT NULL THEN
  RETURN sophia.creative_flow_receipt(NULL,'operation_unavailable'); END IF;
 IF p_outcome='uncertain' THEN
  IF p_used IS NOT NULL THEN RAISE EXCEPTION 'Unexpected Creative Flow usage' USING ERRCODE='22023'; END IF;
 ELSIF p_outcome IS NULL OR p_outcome NOT IN ('settled','refused') OR p_used IS NULL
    OR p_used NOT BETWEEN 0 AND o.model_micros+o.tool_micros THEN
  RAISE EXCEPTION 'Invalid Creative Flow outcome or usage bound' USING ERRCODE='22023';
 END IF;
 IF o.state=p_outcome THEN
  prior:=o.settled_micros;
  IF o.stage='ask' THEN SELECT used_price_micros INTO prior FROM sophia.conversation_reservations
   WHERE (project_id,reply_id,call_ordinal)=(o.project_id,o.reply_id,1); END IF;
  IF prior IS NOT DISTINCT FROM p_used THEN RETURN sophia.creative_flow_receipt(o); END IF;
 END IF;
 IF o.state<>'claimed' THEN RETURN sophia.creative_flow_receipt(NULL,'outcome_conflict'); END IF;

 -- The project lock serializes this with our other operations naming the same reply. Lock canonical grant
 -- before shared funding to match admission. A timeout is a durable hold for later operator reconciliation.
 IF o.stage='ask' THEN
  PERFORM 1 FROM sophia.conversation_grants WHERE (project_id,lineage_id)=(p_project,o.grant_lineage) FOR UPDATE;
 END IF;
 PERFORM sophia.creative_flow_lock_budget();
 IF o.stage='ask' THEN
  IF p_outcome='uncertain' THEN PERFORM sophia.conversation_mark_uncertain(p_project,o.reply_id);
  ELSE PERFORM sophia.conversation_settle(p_project,o.reply_id,1,jsonb_build_object('calls',1,'tokens',0,'priceMicros',p_used));
  END IF;
 END IF;
 UPDATE sophia.creative_flow_operations SET state=p_outcome,settled_micros=CASE WHEN stage<>'ask' THEN p_used END
 WHERE id=o.id RETURNING * INTO o;
 RETURN sophia.creative_flow_receipt(o);
END $$;

CREATE OR REPLACE FUNCTION sophia.creative_flow_simulation_grant(r sophia.creative_flow_resources)
RETURNS sophia.conversation_grants LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT g.* FROM sophia.conversation_grants g JOIN sophia.conversation_grant_subjects s USING (project_id,lineage_id)
 WHERE g.project_id=r.project_id AND s.actor_id=r.owner_id AND g.current AND g.state='enabled' AND g.unit='usd'
   AND g.route_id='creative-flow-simulated-ask-v1' AND g.owner_resource_ref=r.id::text
   AND g.credential_ref='cf-sim:'||r.id::text AND g.max_calls_per_reply=1 AND g.execution='service'
   AND g.executor_artifact_digest=sophia.creative_flow_simulation_artifact() AND g.expires_at>clock_timestamp()
   AND g.spent_calls+g.reserved_calls+g.uncertain_calls+sophia.creative_flow_knowledge_reads(g.project_id,g.lineage_id)<g.total_call_cap
 FOR UPDATE OF g FOR KEY SHARE OF s
$$;

CREATE FUNCTION sophia.creative_flow_simulation_time_current(
 r sophia.creative_flow_resources,g sophia.conversation_grants
) RETURNS boolean LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT (g.expires_at>clock_timestamp() AND sophia.creative_flow_expiry(r.expiry_evidence)>clock_timestamp()) IS TRUE
$$;

CREATE OR REPLACE FUNCTION sophia.send_creative_flow_simulated_ask(
 p_conversation uuid,p_key text,p_text text,p_name text,p_selection text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE
 actor uuid:=sophia.actor_id(); c sophia.conversations; r sophia.creative_flow_resources;
 g sophia.conversation_grants; prior sophia.creative_flow_operations; receipt jsonb;
 body text; digest bytea; cap bigint; bound constant bigint:=40960;
 p_revision text:=split_part(p_selection,'/',3);
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 c:=sophia.conversation_locked(p_conversation);
 PERFORM sophia.conversation_writer(c.project_id);
 IF split_part(p_selection,'/',1) IS DISTINCT FROM c.project_id::text
 THEN RAISE EXCEPTION 'No project access' USING ERRCODE='42501'; END IF;
 body:=sophia.conversation_text(p_text,4000);
 digest:=sha256(convert_to(jsonb_build_array(c.id,body,p_selection)::text,'UTF8'));
 SELECT * INTO prior FROM sophia.creative_flow_operations
 WHERE (project_id,actor_id,request_key)=(c.project_id,actor,p_key);
 IF FOUND THEN
   IF prior.simulation_selection_revision IS NULL OR prior.fingerprint<>digest
   THEN RAISE EXCEPTION 'Idempotency key reused for different simulated Ask' USING ERRCODE='23505'; END IF;
   RETURN sophia.send_conversation_message(c.id,p_key,p_text,true,p_name);
 END IF;
 IF EXISTS (SELECT 1 FROM sophia.conversation_requests
    WHERE (project_id,actor_id,idempotency_key)=(c.project_id,actor,p_key))
 THEN RAISE EXCEPTION 'Idempotency key reused for an earlier conversation request' USING ERRCODE='23505'; END IF;
 r:=sophia.creative_flow_current_simulation(c.project_id,actor,p_revision);
 IF split_part(p_selection,'/',2) IS DISTINCT FROM r.id::text
 THEN RAISE EXCEPTION 'The simulated binding selection changed' USING ERRCODE='40001'; END IF;
 g:=sophia.creative_flow_simulation_grant(r);
 IF g.lineage_id IS NULL OR g.reply_price_cap_micros<bound OR
    g.spent_price_micros+g.reserved_price_micros+g.uncertain_price_micros+bound>g.total_price_cap_micros
 THEN RAISE EXCEPTION 'The simulated reply allowance is unavailable' USING ERRCODE='40001'; END IF;
 cap:=sophia.creative_flow_lock_budget();
 IF NOT sophia.creative_flow_simulation_time_current(r,g)
 THEN RAISE EXCEPTION 'The simulated Ask authority expired' USING ERRCODE='40001'; END IF;
 IF sophia.creative_flow_limit_denial(r,cap,bound) IS NOT NULL OR EXISTS(
   SELECT 1 FROM sophia.creative_flow_operations o JOIN sophia.creative_flow_resources b ON b.id=o.resource_id
   WHERE b.account_id=r.account_id AND o.stage='ask' AND o.state IN ('queued','claimed','uncertain'))
 THEN RAISE EXCEPTION 'The simulated funding limit is unavailable' USING ERRCODE='40001'; END IF;

 receipt:=sophia.send_conversation_message(c.id,p_key,p_text,true,p_name);
 IF NOT EXISTS (SELECT 1 FROM sophia.conversation_replies q
   WHERE (q.project_id,q.id,q.asked_by)=(c.project_id,(receipt->>'replyId')::uuid,actor) AND q.state='pending')
 THEN RAISE EXCEPTION 'Sophia cannot answer this simulated request' USING ERRCODE='40001'; END IF;
 IF NOT sophia.creative_flow_simulation_time_current(r,g)
 THEN RAISE EXCEPTION 'The simulated Ask authority expired' USING ERRCODE='40001'; END IF;
 INSERT INTO sophia.creative_flow_operations(project_id,actor_id,resource_id,membership_revision,request_key,
   fingerprint,stage,reply_id,draft_digest,grant_lineage,grant_revision,model_micros,tool_micros,state,
   simulation_selection_revision)
 VALUES(c.project_id,actor,r.id,split_part(p_revision,':',1)::bigint,p_key,digest,'ask',(receipt->>'replyId')::uuid,
   sophia.conversation_digest(body),g.lineage_id,g.grant_revision,bound,0,'queued',p_revision);
 RETURN receipt;
END $$;

-- Reuse the same checks at simulator dispatch, claim, GO, and reservation. The resource and payer
-- rows are held by current_simulation. The grant row and subject are held by simulation_grant.
CREATE FUNCTION sophia.creative_flow_check_simulation(o sophia.creative_flow_operations) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.creative_flow_resources; g sophia.conversation_grants; cap bigint;
BEGIN
 IF o.state IS DISTINCT FROM 'queued' OR o.simulation_selection_revision IS NULL THEN
  RAISE EXCEPTION 'No queued simulated Ask authority' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.conversation_replies q
 JOIN sophia.conversation_messages m ON (m.project_id,m.id)=(q.project_id,q.message_id)
 JOIN sophia.conversations c ON (c.project_id,c.id)=(q.project_id,q.conversation_id)
 WHERE (q.project_id,q.id,q.asked_by)=(o.project_id,o.reply_id,o.actor_id)
   AND q.state IN ('pending','running') AND c.state='open' AND m.withdrawn_at IS NULL
   AND (m.author,m.actor_id)=('member',o.actor_id) AND sophia.conversation_digest(m.body)=o.draft_digest
 FOR SHARE OF q,m,c NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'The simulated Ask draft is unavailable' USING ERRCODE='42501'; END IF;
 r:=sophia.creative_flow_current_simulation(o.project_id,o.actor_id,o.simulation_selection_revision);
 g:=sophia.creative_flow_simulation_grant(r);
 IF r.id IS DISTINCT FROM o.resource_id OR (g.lineage_id,g.grant_revision) IS DISTINCT FROM
    (o.grant_lineage,o.grant_revision) THEN
  RAISE EXCEPTION 'The simulated reply terms changed' USING ERRCODE='40001'; END IF;
 cap:=sophia.creative_flow_lock_budget();
 IF sophia.creative_flow_limit_denial(r,cap,0) IS NOT NULL OR NOT sophia.creative_flow_simulation_time_current(r,g)
 THEN RAISE EXCEPTION 'The simulated Ask authority is unavailable' USING ERRCODE='40001'; END IF;
EXCEPTION WHEN lock_not_available THEN
 RAISE EXCEPTION 'The simulated Ask authority is changing' USING ERRCODE='40001';
END $$;

CREATE FUNCTION sophia.creative_flow_private_route(p_route text,p_credential text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT p_route='creative-flow-openai-responses-v1' OR coalesce(p_credential LIKE 'cf-vault:%',false)
$$;

-- An ordinary conversation worker never receives a private provider route or its vault reference.
-- A simulator create must retain the exact approved executor tuple and pass current authority.
CREATE OR REPLACE FUNCTION sophia.creative_flow_fence_simulation_dispatch() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.creative_flow_operations; credential text;
BEGIN
 SELECT credential_ref INTO credential FROM sophia.conversation_grants
 WHERE (project_id,lineage_id)=(NEW.project_id,NEW.lineage_id);
 SELECT * INTO o FROM sophia.creative_flow_operations
 WHERE (project_id,reply_id)=(NEW.project_id,NEW.reply_id);
 IF sophia.creative_flow_private_route(NEW.route_id,credential) OR
    (o.id IS NOT NULL AND o.simulation_selection_revision IS NULL) THEN
  RAISE EXCEPTION 'The private Creative Flow route cannot dispatch through Work' USING ERRCODE='42501'; END IF;
 IF o.id IS NULL AND NEW.route_id<>'creative-flow-simulated-ask-v1' THEN RETURN NEW; END IF;
 IF (NEW.execution,NEW.route_id,NEW.executor_artifact_digest,NEW.lineage_id) IS DISTINCT FROM
    ('service','creative-flow-simulated-ask-v1',sophia.creative_flow_simulation_artifact(),o.grant_lineage)
 THEN RAISE EXCEPTION 'The simulated executor changed' USING ERRCODE='40001'; END IF;
 PERFORM sophia.creative_flow_check_simulation(o);
 RETURN NEW;
END $$;

-- The outbox can settle an ineligible create before producing a runtime command.
CREATE FUNCTION sophia.creative_flow_delivery_denial(p_project uuid,p_reply uuid) RETURNS text
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.creative_flow_operations; g sophia.conversation_grants;
BEGIN
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE (project_id,reply_id)=(p_project,p_reply);
 SELECT * INTO g FROM sophia.conversation_grants WHERE project_id=p_project AND current;
 IF sophia.creative_flow_private_route(g.route_id,g.credential_ref) OR
    (o.id IS NOT NULL AND o.simulation_selection_revision IS NULL) THEN
  RETURN 'private Creative Flow route unavailable for Work'; END IF;
 IF o.id IS NULL AND g.route_id IS DISTINCT FROM 'creative-flow-simulated-ask-v1' THEN RETURN NULL; END IF;
 PERFORM sophia.creative_flow_check_simulation(o);
 RETURN NULL;
EXCEPTION WHEN insufficient_privilege OR serialization_failure THEN
 RETURN 'simulated Ask authority unavailable';
END $$;

-- Claim and GO also fence already-dispatched commands. The correlation is the runtime's scoped command,
-- and it is compared to the durable dispatch provenance, not to an executor asserted by a client.
CREATE FUNCTION sophia.creative_flow_check_work_command(rc sophia.runtime_commands,p_reply uuid) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE p sophia.conversation_dispatch_provenance; o sophia.creative_flow_operations;
BEGIN
 SELECT * INTO p FROM sophia.conversation_dispatch_provenance
 WHERE (project_id,runtime_command_id,reply_id)=(rc.project_id,rc.id,p_reply);
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE (project_id,reply_id)=(rc.project_id,p_reply);
 IF sophia.creative_flow_private_route(coalesce(p.route_id,rc.body#>>'{payload,route}'),
                                      rc.body#>>'{payload,conversation,credentialRef}')
    OR (o.id IS NOT NULL AND o.simulation_selection_revision IS NULL) THEN
  RAISE EXCEPTION 'The private Creative Flow route cannot execute through Work' USING ERRCODE='42501'; END IF;
 IF o.id IS NULL AND coalesce(p.route_id,rc.body#>>'{payload,route}') IS DISTINCT FROM 'creative-flow-simulated-ask-v1'
 THEN RETURN; END IF;
 IF (p.execution,p.route_id,p.executor_artifact_digest,p.lineage_id) IS DISTINCT FROM
    ('service','creative-flow-simulated-ask-v1',sophia.creative_flow_simulation_artifact(),o.grant_lineage)
 THEN RAISE EXCEPTION 'The simulated executor changed' USING ERRCODE='40001'; END IF;
 PERFORM sophia.creative_flow_check_simulation(o);
END $$;

CREATE OR REPLACE FUNCTION sophia.creative_flow_fence_simulation_reservation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.creative_flow_operations; r sophia.creative_flow_resources; g sophia.conversation_grants;
BEGIN
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE (project_id,reply_id)=(NEW.project_id,NEW.reply_id);
 IF sophia.creative_flow_private_route(NEW.route_id,NEW.credential_ref) OR
    (o.id IS NOT NULL AND o.simulation_selection_revision IS NULL) THEN
  -- The private claim marks the operation only inside the same transaction that inserts its reservation.
  -- No worker or API role can mark it or add a new call. A denial rolls back the mark.
  IF o.state IS DISTINCT FROM 'claimed' OR o.provider_executor_digest IS NULL THEN
   RAISE EXCEPTION 'No matching private Ask claim' USING ERRCODE='42501'; END IF;
  SELECT * INTO STRICT r FROM sophia.creative_flow_resources
  WHERE (project_id,id,owner_id)=(o.project_id,o.resource_id,o.actor_id);
  g:=sophia.creative_flow_ask_grant(o,r);
  IF (NEW.lineage_id,NEW.grant_revision,NEW.route_id,NEW.credential_ref,NEW.owner_resource_ref,
       NEW.call_ordinal,NEW.unit,NEW.amount_tokens,NEW.amount_price_micros)
   IS DISTINCT FROM (g.lineage_id,g.grant_revision,g.route_id,g.credential_ref,g.owner_resource_ref,
       1,'usd'::text,0::bigint,o.model_micros+o.tool_micros)
   OR sophia.creative_flow_funding_denial(r,clock_timestamp()) IS NOT NULL
   OR (g.expires_at>clock_timestamp()) IS NOT TRUE THEN
   RAISE EXCEPTION 'Private Ask authority changed' USING ERRCODE='42501'; END IF;
  RETURN NEW;
 END IF;

 IF o.id IS NULL AND NEW.route_id<>'creative-flow-simulated-ask-v1' THEN RETURN NEW; END IF;
 IF (NEW.lineage_id,NEW.grant_revision,NEW.route_id,NEW.credential_ref,NEW.owner_resource_ref,
       NEW.call_ordinal,NEW.unit,NEW.amount_tokens,NEW.amount_price_micros)
   IS DISTINCT FROM (o.grant_lineage,o.grant_revision,'creative-flow-simulated-ask-v1'::text,
       'cf-sim:'||o.resource_id::text,o.resource_id::text,1,'usd'::text,0::bigint,o.model_micros)
   OR o.tool_micros IS DISTINCT FROM 0::bigint THEN
  RAISE EXCEPTION 'No matching simulated Ask admission' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE id=o.id FOR UPDATE NOWAIT;
 PERFORM sophia.creative_flow_check_simulation(o);
 UPDATE sophia.creative_flow_operations SET state='claimed' WHERE id=o.id AND state='queued';
 IF NOT FOUND THEN RAISE EXCEPTION 'The simulated Ask was already claimed' USING ERRCODE='40001'; END IF;
 RETURN NEW;
EXCEPTION WHEN lock_not_available THEN
 RAISE EXCEPTION 'The Creative Flow operation is changing' USING ERRCODE='40001';
END $$;

-- Keep the existing Work execution state machine and its other product fences in place.
DO $$
DECLARE def text; anchor text; seam text; signature regprocedure;
BEGIN
 FOREACH signature IN ARRAY ARRAY[
  'sophia.conversation_execution_claim(uuid,uuid,text,bigint)'::regprocedure,
  'sophia.conversation_execution_go(uuid,uuid,text,bigint)'::regprocedure
 ] LOOP
  def:=pg_get_functiondef(signature);
  anchor:=' IF sophia.interactive_work_ineligible(r.project_id,r.id,';
  IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'CF-04C Work execution seam changed'; END IF;
  EXECUTE replace(def,anchor,' PERFORM sophia.creative_flow_check_work_command(rc,r.id);'||E'\n'||anchor);
 END LOOP;
 def:=pg_get_functiondef('sophia.runtime_conversation_reserve(bytea,text,text,jsonb)'::regprocedure);
 anchor:=E'\n RETURN sophia.conversation_reserve(';
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'CF-04C Work reservation seam changed'; END IF;
 -- A lost reservation response must never produce a second positive send permission, or release its hold.
 EXECUTE replace(def,anchor,E'\n PERFORM sophia.creative_flow_check_work_command(rc,r.id);'||anchor);
 def:=pg_get_functiondef('sophia.conversation_delivery_ineligible(sophia.outbox)'::regprocedure);
 anchor:=E'\n RETURN v.o_privacy;';
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'CF-04C Work delivery seam changed'; END IF;
 seam:=$seam$
 IF v.o_privacy IS NULL THEN
  RETURN sophia.creative_flow_delivery_denial(o.project_id,r.id);
 END IF;$seam$;
 EXECUTE replace(def,anchor,seam||anchor);
END $$;

CREATE OR REPLACE FUNCTION sophia.prepare_knowledge_only_work(p_input uuid,p_selection text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE r sophia.conversation_replies; g sophia.conversation_grants; b sophia.conversation_source_bound_replies;
 resource sophia.creative_flow_resources; k record; pilot bigint;
BEGIN
 SELECT x.* INTO r FROM sophia.conversation_source_bound_replies saved JOIN sophia.conversation_replies x
  ON x.project_id=saved.project_id AND x.id=saved.reply_id
  WHERE saved.input_id=p_input AND x.asked_by=sophia.actor_id();
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=r.project_id FOR UPDATE;
 PERFORM sophia.conversation_writer(r.project_id);
 SELECT * INTO STRICT b FROM sophia.conversation_source_bound_replies WHERE input_id=p_input FOR UPDATE;
 IF b.simulation_selection IS NOT NULL AND b.simulation_selection IS DISTINCT FROM p_selection
 THEN RAISE EXCEPTION 'Idempotency key reused for a different simulated selection' USING ERRCODE='23505'; END IF;
 IF p_selection IS NOT NULL AND split_part(p_selection,'/',1) IS DISTINCT FROM r.project_id::text
 THEN RAISE EXCEPTION 'No project access' USING ERRCODE='42501'; END IF;
 IF r.state<>'pending' THEN
  IF p_selection IS NOT NULL AND b.simulation_selection IS NULL
  THEN RAISE EXCEPTION 'Idempotency key reused for an earlier Work request' USING ERRCODE='23505'; END IF;
  RETURN NULL;
 END IF;
 IF p_selection IS NULL THEN
  SELECT * INTO g FROM sophia.conversation_grants
   WHERE project_id=r.project_id AND current AND route_id='local-synthetic-knowledge-work' FOR SHARE;
  IF NOT FOUND THEN RETURN NULL; END IF;
 ELSE
  resource:=sophia.creative_flow_current_simulation(r.project_id,r.asked_by,split_part(p_selection,'/',3));
  IF split_part(p_selection,'/',2) IS DISTINCT FROM resource.id::text
  THEN RAISE EXCEPTION 'The simulated binding selection changed' USING ERRCODE='40001'; END IF;
  g:=sophia.creative_flow_simulation_grant(resource);
  PERFORM 1 FROM sophia.creative_flow_knowledge_terms
   WHERE (project_id,lineage_id,grant_revision)=(g.project_id,g.lineage_id,g.grant_revision) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The simulated Knowledge allowance is unavailable' USING ERRCODE='40001'; END IF;
  pilot:=sophia.creative_flow_lock_budget();
  IF NOT sophia.creative_flow_simulation_time_current(resource,g)
   OR sophia.creative_flow_limit_denial(resource,pilot,1) IS NOT NULL
   OR g.total_price_cap_micros<=g.spent_price_micros+g.reserved_price_micros+g.uncertain_price_micros
   OR g.total_call_cap<=g.spent_calls+g.reserved_calls+g.uncertain_calls
     +sophia.creative_flow_knowledge_reads(g.project_id,g.lineage_id)
     +(SELECT count(*) FROM sophia.creative_flow_operations o
       WHERE o.project_id=g.project_id AND o.grant_lineage=g.lineage_id AND o.stage='ask' AND o.state='queued')
  THEN RAISE EXCEPTION 'The simulated Knowledge allowance is unavailable' USING ERRCODE='40001'; END IF;
  -- Freeze the scope before returning any blocked or successful outcome so the key cannot be rebound.
  UPDATE sophia.conversation_source_bound_replies SET knowledge_only=true,binding_id=g.lineage_id,
   grant_lineage=g.lineage_id,grant_revision=g.grant_revision,simulation_selection=p_selection,
   simulation_resource_id=resource.id WHERE project_id=r.project_id AND reply_id=r.id;
 END IF;
 IF (g.state='enabled' AND g.expires_at>clock_timestamp()
  AND g.spent_calls+g.reserved_calls+g.uncertain_calls<g.total_call_cap
  AND EXISTS(SELECT 1 FROM sophia.conversation_settings s WHERE s.project_id=r.project_id AND s.state='enabled')
  AND EXISTS(SELECT 1 FROM sophia.conversation_grant_subjects s WHERE s.project_id=r.project_id
        AND s.lineage_id=g.lineage_id AND s.actor_id=r.asked_by)) IS NOT TRUE THEN
  RETURN jsonb_build_object('status','denied'); END IF;
 IF (SELECT count(*) FROM sophia.conversation_replies x WHERE x.project_id=r.project_id
  AND x.id<>r.id AND x.state IN ('pending','running','outcome_unknown'))>=2 THEN
  RETURN jsonb_build_object('status','retryable'); END IF;
 SELECT v.id AS version_id,v.artifact_id,v.source_hash,t.body,s.byte_length,
   a.passage_block,a.passage_word,a.passage_count INTO k
 FROM sophia.saved_conversation_input_addressing a JOIN sophia.artifact_versions v
   ON v.project_id=a.project_id AND v.id=a.artifact_version_id
 JOIN sophia.source_objects s ON s.project_id=v.project_id AND s.id=v.source_id
 JOIN sophia.source_texts t ON t.project_id=s.project_id AND t.source_id=s.id
 WHERE a.project_id=r.project_id AND a.input_id=p_input AND a.passage_version=1
   AND v.state IN ('stable','superseded') AND s.scope='project' AND s.eligible AND s.state='ready'
   AND split_part(lower(s.mime),';',1)='text/markdown' AND s.sha256=v.source_hash
 FOR SHARE OF v,s,t;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','source_unavailable'); END IF;
 IF octet_length(k.body)<>k.byte_length OR encode(sha256(convert_to(k.body,'UTF8')),'hex')<>k.source_hash THEN
  RETURN jsonb_build_object('status','source_changed'); END IF;
 IF p_selection IS NOT NULL AND NOT sophia.creative_flow_simulation_time_current(resource,g)
 THEN RAISE EXCEPTION 'The simulated Knowledge authority expired' USING ERRCODE='40001'; END IF;
 IF p_selection IS NULL THEN
  UPDATE sophia.conversation_source_bound_replies SET knowledge_only=true,binding_id=g.lineage_id,
   grant_lineage=g.lineage_id,grant_revision=g.grant_revision WHERE project_id=r.project_id AND reply_id=r.id;
 END IF;
 RETURN jsonb_build_object('status','ready','mode','knowledge_only','projectId',r.project_id,'markdown',k.body,
  'knowledge',jsonb_build_object('projectId',r.project_id,'artifactId',k.artifact_id,'artifactVersionId',k.version_id,
   'locator',jsonb_build_object('block',k.passage_block,'word',k.passage_word,'count',k.passage_count)));
END $$;

CREATE OR REPLACE FUNCTION sophia.creative_flow_knowledge_binding_current(
 q sophia.conversation_replies,b sophia.conversation_source_bound_replies,g sophia.conversation_grants
) RETURNS boolean LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.creative_flow_knowledge_terms k
  JOIN sophia.creative_flow_resources r ON r.id=b.simulation_resource_id
  JOIN sophia.creative_flow_resource_selections c ON (c.project_id,c.owner_id,c.resource_id)=(r.project_id,r.owner_id,r.id)
  JOIN sophia.projects p ON p.id=c.project_id AND p.archived_at IS NULL
  JOIN sophia.project_members m ON (m.project_id,m.actor_id,m.revision)=(c.project_id,c.owner_id,c.membership_revision)
  JOIN sophia.api_accounts a ON (a.id,a.owner_id)=(r.account_id,r.owner_id)
  WHERE (k.project_id,k.lineage_id,k.grant_revision)=(g.project_id,g.lineage_id,g.grant_revision)
    AND (r.project_id,r.owner_id)=(q.project_id,q.asked_by) AND m.active AND m.role IN ('editor','admin')
    AND b.simulation_selection=p.id::text||'/'||r.id::text||'/'||m.revision::text||':'||c.revision::text
    AND sophia.creative_flow_simulated_status(r,a,clock_timestamp())='eligible'
    AND g.expires_at>clock_timestamp()
    AND g.unit='usd' AND g.route_id='creative-flow-simulated-ask-v1' AND g.owner_resource_ref=r.id::text
    AND g.credential_ref='cf-sim:'||r.id::text AND g.max_calls_per_reply=1 AND g.execution='service'
    AND g.executor_artifact_digest=sophia.creative_flow_simulation_artifact()
 )
$$;

REVOKE ALL ON FUNCTION
 sophia.creative_flow_simulation_time_current(sophia.creative_flow_resources,sophia.conversation_grants),
 sophia.creative_flow_check_simulation(sophia.creative_flow_operations),
 sophia.creative_flow_private_route(text,text),
 sophia.creative_flow_delivery_denial(uuid,uuid),
 sophia.creative_flow_check_work_command(sophia.runtime_commands,uuid)
 FROM PUBLIC,sophia_api,sophia_worker;

COMMIT;
