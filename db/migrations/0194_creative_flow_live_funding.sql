-- CF-LIVE-01. Enforce one isolated promotional payer across all four Creative Flow stages.
-- No terms, provider credentials, activation, or service-role execution privileges are installed.
BEGIN;

CREATE TABLE sophia.creative_flow_live_payer (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 resource_id uuid NOT NULL UNIQUE REFERENCES sophia.creative_flow_resources(id),
 no_cash_evidence_ref uuid NOT NULL,
 isolation_evidence_ref uuid NOT NULL,
 external_limit_micros bigint NOT NULL CHECK (external_limit_micros BETWEEN 1 AND 150000000),
 attested_at timestamptz NOT NULL CHECK (isfinite(attested_at)),
 assurance_expiry text NOT NULL CHECK (sophia.creative_flow_expiry(assurance_expiry) > attested_at IS TRUE),
 promotional_expiry text NOT NULL CHECK (sophia.creative_flow_expiry(promotional_expiry) > attested_at IS TRUE),
 revoked_at timestamptz
);

CREATE TABLE sophia.creative_flow_live_stage_grants (
 resource_id uuid NOT NULL REFERENCES sophia.creative_flow_live_payer(resource_id),
 stage text NOT NULL CHECK (stage IN ('ask','research','design','prototype')),
 route_id text NOT NULL CHECK (route_id ~ '^[a-z][a-z0-9-]{0,99}$'),
 executor_digest text NOT NULL CHECK (executor_digest ~ '^[a-f0-9]{64}$'),
 grant_limit_micros bigint NOT NULL CHECK (grant_limit_micros BETWEEN 1 AND 150000000),
 operation_limit_micros bigint NOT NULL CHECK (operation_limit_micros BETWEEN 1 AND grant_limit_micros),
 expiry text NOT NULL CHECK (sophia.creative_flow_expiry(expiry) IS NOT NULL),
 revoked_at timestamptz,
 PRIMARY KEY (resource_id,stage),
 CHECK ((stage='ask')=(route_id='creative-flow-openai-responses-v1'))
);

ALTER TABLE sophia.creative_flow_live_payer ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.creative_flow_live_stage_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.creative_flow_live_payer,sophia.creative_flow_live_stage_grants FROM PUBLIC,sophia_api,sophia_worker;
CREATE TRIGGER creative_flow_live_payer_immutable BEFORE UPDATE OR DELETE ON sophia.creative_flow_live_payer
 FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_resource_immutable();
CREATE TRIGGER creative_flow_live_stage_immutable BEFORE UPDATE OR DELETE ON sophia.creative_flow_live_stage_grants
 FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_resource_immutable();

-- Additional bindings live on the incumbent exposure row. An older private or simulated operation cannot become live.
ALTER TABLE sophia.creative_flow_operations
 ADD COLUMN live_work_id uuid,
 ADD COLUMN live_route text,
 ADD COLUMN live_deadline timestamptz,
 ADD COLUMN live_fingerprint bytea,
 ADD CONSTRAINT creative_flow_live_operation_binding CHECK (
  num_nonnulls(live_work_id,live_route,live_deadline,live_fingerprint)=0 OR
  (num_nonnulls(live_work_id,live_route,live_deadline,live_fingerprint)=4
   AND stage IN ('ask','research','design','prototype') AND simulation_selection_revision IS NULL
   AND isfinite(live_deadline) AND octet_length(live_fingerprint)=32));
CREATE UNIQUE INDEX creative_flow_live_work_once ON sophia.creative_flow_operations(project_id,stage,live_work_id)
 WHERE live_work_id IS NOT NULL;

-- Serialize enrollment, contribution connection writes and both admissions on the same account row.
-- The incumbent budget lock already requires read committed. Use fresh snapshots on the connection side too.
CREATE FUNCTION sophia.creative_flow_lock_payer_account(p_account uuid) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Creative Flow payer isolation requires read committed' USING ERRCODE='25001'; END IF;
 PERFORM 1 FROM sophia.api_accounts WHERE id=p_account FOR NO KEY UPDATE;
END $$;

CREATE FUNCTION sophia.creative_flow_payer_isolated(p_account uuid) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(SELECT FROM sophia.creative_flow_live_payer p
  JOIN sophia.creative_flow_resources r ON r.id=p.resource_id
  WHERE r.account_id=p_account AND (p.revoked_at IS NULL OR EXISTS(
   SELECT FROM sophia.creative_flow_operations o
   WHERE o.resource_id=p.resource_id AND o.live_work_id IS NOT NULL AND o.state IN ('queued','claimed','uncertain'))))
$$;

CREATE FUNCTION sophia.creative_flow_check_payer_enrollment() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE payer uuid;
BEGIN
 SELECT account_id INTO STRICT payer FROM sophia.creative_flow_resources WHERE id=NEW.resource_id;
 PERFORM sophia.creative_flow_lock_payer_account(payer);
 IF EXISTS(SELECT FROM sophia.api_connections WHERE account_id=payer)
  OR EXISTS(SELECT FROM sophia.creative_flow_operations o JOIN sophia.creative_flow_resources r ON r.id=o.resource_id
    WHERE r.account_id=payer AND o.simulation_selection_revision IS NULL AND o.state IN ('queued','claimed','uncertain'))
 THEN RAISE EXCEPTION 'Creative Flow payer already has a connection or outstanding work' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_live_payer_enrollment BEFORE INSERT ON sophia.creative_flow_live_payer
 FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_check_payer_enrollment();

CREATE FUNCTION sophia.creative_flow_fence_payer_connection() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
BEGIN
 PERFORM sophia.creative_flow_lock_payer_account(NEW.account_id);
 IF sophia.creative_flow_payer_isolated(NEW.account_id) THEN
  RAISE EXCEPTION 'Contribution unavailable: creative_flow_payer_isolated' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_live_payer_connection BEFORE INSERT OR UPDATE ON sophia.api_connections
 FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_fence_payer_connection();

-- Share the existing reservation and settlement logic behind the two guarded entry paths.
-- Only the migration owner may call the cores. Runtime grants, if ever qualified, belong on wrappers.
CREATE FUNCTION sophia.creative_flow_queue_core(p_project uuid,p_key text,p_intent jsonb,p_live boolean) RETURNS jsonb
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
  IF o.live_work_id IS NOT NULL OR digest<>o.fingerprint THEN RETURN sophia.creative_flow_receipt(NULL,'key_conflict'); END IF;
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
 PERFORM sophia.creative_flow_lock_payer_account(r.account_id);
 IF NOT p_live AND sophia.creative_flow_payer_isolated(r.account_id) THEN
  RETURN sophia.creative_flow_receipt(NULL,'promotional_payer_unverified'); END IF;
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

CREATE FUNCTION sophia.creative_flow_claim_core(p_project uuid,p_operation uuid,p_artifact text,p_live boolean) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.creative_flow_operations; r sophia.creative_flow_resources; cap bigint; why text; g sophia.conversation_grants;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Creative Flow sender required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE (project_id,id)=(p_project,p_operation) FOR UPDATE;
 IF NOT FOUND OR o.simulation_selection_revision IS NOT NULL
  OR (o.live_work_id IS NOT NULL) IS DISTINCT FROM p_live THEN
  RETURN sophia.creative_flow_receipt(NULL,'operation_unavailable'); END IF;
 IF o.state<>'queued' THEN RETURN sophia.creative_flow_receipt(o); END IF;
 PERFORM 1 FROM sophia.project_members m JOIN sophia.projects p ON p.id=m.project_id
 WHERE (m.project_id,m.actor_id,m.revision)=(p_project,o.actor_id,o.membership_revision)
  AND p.archived_at IS NULL AND m.active AND m.role IN ('admin','editor') FOR SHARE OF m;
 IF NOT FOUND THEN why:='project_authority_changed'; END IF;
 SELECT * INTO STRICT r FROM sophia.creative_flow_resources
 WHERE (project_id,id,owner_id)=(o.project_id,o.resource_id,o.actor_id) FOR UPDATE;
 PERFORM sophia.creative_flow_lock_payer_account(r.account_id);
 IF NOT p_live AND sophia.creative_flow_payer_isolated(r.account_id) THEN
  why:=coalesce(why,'promotional_payer_unverified');
 END IF;
 IF why IS NULL AND o.stage='ask' THEN
  IF p_artifact IS NULL OR p_artifact IS DISTINCT FROM o.provider_executor_digest THEN
   why:='ask_executor_unavailable';
  ELSE
   why:=sophia.creative_flow_ask_terms(o,r);
  END IF;
 END IF;
 cap:=sophia.creative_flow_lock_budget();
 why:=coalesce(why,sophia.creative_flow_funding_denial(r,clock_timestamp()),sophia.creative_flow_limit_denial(r,cap,0));
 -- The shared budget lock also serializes live admission on other payers.
 IF why IS NULL AND NOT p_live AND EXISTS(SELECT FROM sophia.creative_flow_operations x
    WHERE x.live_work_id IS NOT NULL AND x.state IN ('queued','claimed','uncertain')) THEN
  why:='live_in_flight';
 END IF;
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

CREATE FUNCTION sophia.creative_flow_finish_core(p_project uuid,p_operation uuid,p_outcome text,p_used bigint,p_live boolean) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.creative_flow_operations; prior bigint;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Creative Flow sender required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE (project_id,id)=(p_project,p_operation) FOR UPDATE;
 IF NOT FOUND OR o.simulation_selection_revision IS NOT NULL
  OR (o.live_work_id IS NOT NULL) IS DISTINCT FROM p_live THEN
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

CREATE OR REPLACE FUNCTION sophia.queue_creative_flow(p_project uuid,p_key text,p_intent jsonb) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.creative_flow_queue_core(p_project,p_key,p_intent,false)
$$;
CREATE OR REPLACE FUNCTION sophia.claim_creative_flow(p_project uuid,p_operation uuid,p_artifact text) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.creative_flow_claim_core(p_project,p_operation,p_artifact,false)
$$;
CREATE OR REPLACE FUNCTION sophia.finish_creative_flow(p_project uuid,p_operation uuid,p_outcome text,p_used bigint)
RETURNS jsonb LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.creative_flow_finish_core(p_project,p_operation,p_outcome,p_used,false)
$$;

-- Called after the incumbent locks the project, resource, account, Ask grant (if any) and shared pilot budget.
-- The incumbent total already includes this row's full exposure, including its tool maximum.
CREATE FUNCTION sophia.creative_flow_live_check(o sophia.creative_flow_operations)
RETURNS TABLE(reason text,deadline timestamptz,executor text)
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE
 r sophia.creative_flow_resources; p sophia.creative_flow_live_payer; g sophia.creative_flow_live_stage_grants;
 grant_expiry timestamptz; observed_at timestamptz;
BEGIN
 SELECT * INTO STRICT r FROM sophia.creative_flow_resources WHERE id=o.resource_id;
 SELECT * INTO p FROM sophia.creative_flow_live_payer WHERE resource_id=r.id FOR SHARE;
 SELECT * INTO g FROM sophia.creative_flow_live_stage_grants WHERE (resource_id,stage)=(r.id,o.stage) FOR SHARE;
 IF o.stage='ask' THEN
  grant_expiry:=(sophia.creative_flow_ask_grant(o,r)).expires_at;
 END IF;
 observed_at:=clock_timestamp();
 deadline:=least(o.live_deadline,sophia.creative_flow_expiry(r.expiry_evidence),sophia.creative_flow_expiry(p.assurance_expiry),
  sophia.creative_flow_expiry(p.promotional_expiry),sophia.creative_flow_expiry(g.expiry),grant_expiry);
 executor:=g.executor_digest;
 reason:=coalesce(sophia.creative_flow_funding_denial(r,observed_at),CASE
  WHEN p.resource_id IS NULL OR p.revoked_at IS NOT NULL OR p.attested_at>observed_at
    OR p.no_cash_evidence_ref IS DISTINCT FROM r.no_cash_evidence_ref
    OR EXISTS (SELECT 1 FROM sophia.api_connections WHERE account_id=r.account_id)
   THEN 'promotional_payer_unverified'
  WHEN g.resource_id IS NULL OR g.revoked_at IS NOT NULL OR g.route_id<>o.live_route
    OR (o.stage='ask' AND g.executor_digest IS DISTINCT FROM o.provider_executor_digest)
   THEN 'live_stage_unavailable'
  WHEN o.stage='ask' AND (grant_expiry>observed_at) IS NOT TRUE THEN 'ask_grant_unavailable'
  WHEN deadline<=observed_at THEN 'live_deadline_elapsed'
  WHEN o.model_micros+o.tool_micros>g.operation_limit_micros THEN 'live_operation_limit'
  WHEN sophia.creative_flow_committed(NULL)>least(p.external_limit_micros,g.grant_limit_micros)
   THEN 'live_grant_limit'
  WHEN EXISTS (SELECT 1 FROM sophia.creative_flow_operations x
    WHERE x.id<>o.id AND x.simulation_selection_revision IS NULL AND x.state IN ('queued','claimed','uncertain'))
   THEN 'live_in_flight'
 END);
 IF reason IS NULL AND (deadline>clock_timestamp()) IS NOT TRUE THEN reason:='live_deadline_elapsed'; END IF;
 RETURN NEXT;
END $$;

CREATE FUNCTION sophia.queue_creative_flow_live(p_project uuid,p_key text,p_intent jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE
 actor uuid:=sophia.actor_id(); request_fingerprint bytea; work uuid; cutoff timestamptz; response jsonb;
 phase text:=p_intent->>'stage'; route text:=p_intent->>'routeId'; why text; o sophia.creative_flow_operations;
BEGIN
 IF actor IS NULL OR p_project IS NULL OR p_intent->>'scope' IS DISTINCT FROM 'project'
 THEN RETURN sophia.creative_flow_receipt(NULL,'project_scope_required'); END IF;
 IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 160
 THEN RAISE EXCEPTION 'Invalid Creative Flow request key' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project AND archived_at IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT sophia.is_member(p_project) THEN RETURN sophia.creative_flow_receipt(NULL,'project_scope_required'); END IF;

 work:=(p_intent->>'workId')::uuid;
 cutoff:=sophia.creative_flow_expiry(p_intent->>'deadline');
 IF work IS NULL OR cutoff IS NULL OR phase IS NULL OR phase NOT IN ('ask','research','design','prototype')
   OR route IS NULL OR route !~ '^[a-z][a-z0-9-]{0,99}$'
 THEN RETURN sophia.creative_flow_receipt(NULL,'live_binding_required'); END IF;
 request_fingerprint:=sha256(convert_to(jsonb_build_array(work,cutoff AT TIME ZONE 'UTC',route,
   p_intent->'resourceId',p_intent->'payerAccountId',phase,p_intent->'replyId',p_intent->'draftDigest',
   p_intent->'grantLineage',p_intent->'grantRevision',p_intent->'modelMicros',p_intent->'toolMicros')::text,'UTF8'));
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE (project_id,actor_id,request_key)=(p_project,actor,p_key);
 IF FOUND THEN
  IF o.live_fingerprint IS DISTINCT FROM request_fingerprint THEN RETURN sophia.creative_flow_receipt(NULL,'key_conflict'); END IF;
  RETURN sophia.creative_flow_receipt(o);
 END IF;
 IF EXISTS (SELECT 1 FROM sophia.creative_flow_operations
   WHERE (project_id,stage,live_work_id)=(p_project,phase,work))
 THEN RETURN sophia.creative_flow_receipt(NULL,'work_already_admitted'); END IF;
 IF cutoff<=clock_timestamp() THEN RETURN sophia.creative_flow_receipt(NULL,'live_deadline_elapsed'); END IF;

 -- The incumbent route value selects the ledger, not the provider. The stage grant binds the actual route.
 response:=sophia.creative_flow_queue_core(p_project,p_key,
  p_intent||'{"routeId":"creative-flow-openai-responses-v1"}'::jsonb,true);
 IF response->>'state'<>'queued' THEN RETURN response; END IF;
 SELECT * INTO STRICT o FROM sophia.creative_flow_operations WHERE id=(response->>'operationId')::uuid;
 o.live_work_id:=work; o.live_route:=route; o.live_deadline:=cutoff;
 SELECT c.reason INTO why FROM sophia.creative_flow_live_check(o) c;
 UPDATE sophia.creative_flow_operations
 SET live_work_id=work,live_route=route,live_deadline=cutoff,live_fingerprint=request_fingerprint,
  state=CASE WHEN why IS NULL THEN 'queued' ELSE 'denied' END,reason=why WHERE id=o.id RETURNING * INTO o;
 RETURN sophia.creative_flow_receipt(o);
END $$;

CREATE FUNCTION sophia.read_creative_flow_live(p_project uuid,p_key text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT sophia.creative_flow_receipt(o) FROM sophia.creative_flow_operations o
 WHERE (o.project_id,o.actor_id,o.request_key)=(p_project,sophia.actor_id(),p_key)
  AND o.live_work_id IS NOT NULL AND sophia.is_member(p_project)
$$;

CREATE FUNCTION sophia.claim_creative_flow_live(p_project uuid,p_operation uuid,p_artifact text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE o sophia.creative_flow_operations; r sophia.creative_flow_resources; response jsonb; checkup record; why text;
 cutoff timestamptz;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Creative Flow sender required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE (project_id,id)=(p_project,p_operation) FOR UPDATE;
 IF NOT FOUND OR o.live_work_id IS NULL THEN RETURN sophia.creative_flow_receipt(NULL,'operation_unavailable'); END IF;
 IF o.state<>'queued' THEN RETURN sophia.creative_flow_receipt(o); END IF;

 -- The check and the original Ask reservation are one transaction. If the live check refuses after the shared
 -- lock wait, roll back that reservation before recording a terminal denial and exposing any dispatch details.
 BEGIN
  response:=sophia.creative_flow_claim_core(p_project,p_operation,p_artifact,true);
  IF response->>'state'<>'claimed' THEN RETURN response; END IF;
  SELECT * INTO checkup FROM sophia.creative_flow_live_check(o);
  cutoff:=least(checkup.deadline,(response#>>'{send,expiresAt}')::timestamptz);
  why:=coalesce(checkup.reason,CASE
   WHEN p_artifact IS NULL OR p_artifact IS DISTINCT FROM checkup.executor THEN 'live_executor_unavailable'
   WHEN (cutoff>clock_timestamp()) IS NOT TRUE THEN 'live_deadline_elapsed' END);
  IF why IS NOT NULL THEN RAISE EXCEPTION 'Creative Flow live denial' USING ERRCODE='CF001'; END IF;
 EXCEPTION WHEN SQLSTATE 'CF001' THEN
  UPDATE sophia.creative_flow_operations SET state='denied',reason=why WHERE id=o.id RETURNING * INTO o;
  RETURN sophia.creative_flow_receipt(o);
 END;

 SELECT * INTO STRICT r FROM sophia.creative_flow_resources WHERE id=o.resource_id;
 RETURN response||jsonb_build_object('send',coalesce(response->'send','{}'::jsonb)||jsonb_build_object(
  'projectId',r.project_id,'ownerId',r.owner_id,'resourceId',r.id,'payerAccountId',r.account_id,'provider','openai',
  'providerOrg',r.provider_org,'providerProject',r.provider_project,'secretRef',r.secret_ref,'routeId',o.live_route,
  'stage',o.stage,'workId',o.live_work_id,'expiresAt',cutoff,'modelMicros',o.model_micros,'toolMicros',o.tool_micros,
  'boundMicros',o.model_micros+o.tool_micros));
END $$;

CREATE FUNCTION sophia.finish_creative_flow_live(p_project uuid,p_operation uuid,p_outcome text,p_used bigint) RETURNS jsonb
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT sophia.creative_flow_finish_core(p_project,p_operation,p_outcome,p_used,true)
$$;

REVOKE ALL ON FUNCTION sophia.creative_flow_lock_payer_account(uuid),sophia.creative_flow_payer_isolated(uuid),
 sophia.creative_flow_check_payer_enrollment(),sophia.creative_flow_fence_payer_connection(),
 sophia.creative_flow_queue_core(uuid,text,jsonb,boolean),sophia.creative_flow_claim_core(uuid,uuid,text,boolean),
 sophia.creative_flow_finish_core(uuid,uuid,text,bigint,boolean),
 sophia.creative_flow_live_check(sophia.creative_flow_operations),
 sophia.queue_creative_flow_live(uuid,text,jsonb),sophia.read_creative_flow_live(uuid,text),
 sophia.claim_creative_flow_live(uuid,uuid,text),
 sophia.finish_creative_flow_live(uuid,uuid,text,bigint) FROM PUBLIC,sophia_api,sophia_worker;
COMMIT;
