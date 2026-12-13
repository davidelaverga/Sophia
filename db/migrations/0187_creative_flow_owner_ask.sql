-- CF-01. Local admission contract. No enrollment, spend allowance, runtime route, or provider call is installed.
BEGIN;

CREATE TABLE sophia.creative_flow_budget (
 singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
 limit_micros bigint NOT NULL CHECK (limit_micros BETWEEN 0 AND 150000000)
);

-- Operator evidence is scoped to one owner/project/API account and immutable for this resource epoch.
-- The vault locator is a UUID, so this table cannot accept a provider key as a credential.
CREATE TABLE sophia.creative_flow_resources (
 id uuid PRIMARY KEY,
 project_id uuid NOT NULL REFERENCES sophia.projects(id),
 owner_id uuid NOT NULL,
 account_id uuid NOT NULL,
 provider_org text NOT NULL CHECK (provider_org ~ '^org[-_][a-zA-Z0-9_-]{1,100}$'),
 provider_project text NOT NULL CHECK (provider_project ~ '^proj[-_][a-zA-Z0-9_-]{1,100}$'),
 secret_ref uuid NOT NULL UNIQUE,
 qualification_ref uuid NOT NULL UNIQUE,
 no_cash_evidence_ref uuid,
 -- Keep the original value. A date cast to timestamptz would turn missing time information into a guessed instant.
 expiry_evidence text,
 funding_limit_micros bigint CHECK (funding_limit_micros BETWEEN 1 AND 150000000),
 revoked_at timestamptz,
 UNIQUE (project_id,id,owner_id),
 FOREIGN KEY (account_id,owner_id) REFERENCES sophia.api_accounts(id,owner_id)
);

CREATE TABLE sophia.creative_flow_operations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 resource_id uuid NOT NULL,
 membership_revision bigint NOT NULL,
 request_key text NOT NULL CHECK (length(request_key) BETWEEN 1 AND 160),
 fingerprint bytea NOT NULL,
 stage text NOT NULL CHECK (stage ~ '^[a-z][a-z0-9_]{0,31}$'),
 reply_id uuid,
 draft_digest text CHECK (draft_digest ~ '^[0-9a-f]{64}$'),
 grant_lineage uuid,
 grant_revision bigint,
 model_micros bigint NOT NULL CHECK (model_micros BETWEEN 0 AND 150000000),
 tool_micros bigint NOT NULL CHECK (tool_micros BETWEEN 0 AND 150000000),
 state text NOT NULL CHECK (state IN ('queued','claimed','denied','uncertain','settled','refused')),
 reason text,
 settled_micros bigint CHECK (settled_micros BETWEEN 0 AND 150000000),
 UNIQUE (project_id,actor_id,request_key),
 UNIQUE (project_id,reply_id),
 FOREIGN KEY (project_id,resource_id,actor_id) REFERENCES sophia.creative_flow_resources(project_id,id,owner_id),
 FOREIGN KEY (project_id,reply_id) REFERENCES sophia.conversation_replies(project_id,id),
 FOREIGN KEY (project_id,grant_lineage) REFERENCES sophia.conversation_grants(project_id,lineage_id),
 CHECK ((stage='ask')=(reply_id IS NOT NULL AND draft_digest IS NOT NULL AND grant_lineage IS NOT NULL
                         AND grant_revision IS NOT NULL)),
 CHECK (model_micros+tool_micros BETWEEN 1 AND 150000000),
 CHECK ((settled_micros IS NOT NULL)=(stage<>'ask' AND state IN ('settled','refused'))),
 CHECK ((state='denied')=(reason IS NOT NULL))
);

ALTER TABLE sophia.creative_flow_budget ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.creative_flow_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.creative_flow_operations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.creative_flow_budget,sophia.creative_flow_resources,sophia.creative_flow_operations
 FROM PUBLIC,sophia_api,sophia_worker;

CREATE FUNCTION sophia.creative_flow_resource_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL
   AND to_jsonb(NEW)-'revoked_at'=to_jsonb(OLD)-'revoked_at' THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Creative Flow resource epochs can only be revoked' USING ERRCODE='55000';
END $$;
CREATE TRIGGER creative_flow_resource_immutable BEFORE UPDATE OR DELETE ON sophia.creative_flow_resources
 FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_resource_immutable();

CREATE FUNCTION sophia.creative_flow_expiry(p_evidence text) RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF p_evidence ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9](\.[0-9]{1,6})?(Z|[+-]([01][0-9]|2[0-3]):[0-5][0-9])$'
    AND p_evidence !~ '-00:00$' THEN RETURN p_evidence::timestamptz; END IF;
 RETURN NULL;
EXCEPTION WHEN invalid_datetime_format OR datetime_field_overflow OR invalid_time_zone_displacement_value THEN
 RETURN NULL;
END $$;

CREATE FUNCTION sophia.creative_flow_funding_denial(r sophia.creative_flow_resources, p_now timestamptz) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT CASE WHEN r.revoked_at IS NOT NULL THEN 'resource_revoked'
             WHEN sophia.creative_flow_expiry(r.expiry_evidence) IS NULL THEN 'expiry_unknown'
             WHEN sophia.creative_flow_expiry(r.expiry_evidence)<=p_now THEN 'resource_expired'
             WHEN r.no_cash_evidence_ref IS NULL OR r.funding_limit_micros IS NULL THEN 'funding_unverified' END
$$;

-- Owner-facing projection. Its strongest status describes the local evidence fields only.
CREATE FUNCTION sophia.read_creative_flow_resource(p_project uuid,p_resource uuid) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('id',r.id,'projectId',r.project_id,'ownerId',r.owner_id,'payerAccountId',r.account_id,
  'provider','openai','routeId','creative-flow-openai-responses-v1','providerOrg',r.provider_org,
  'providerProject',r.provider_project,'expiresAt',sophia.creative_flow_expiry(r.expiry_evidence),
  'fundingLimitMicros',r.funding_limit_micros,'holdReason',sophia.creative_flow_funding_denial(r,clock_timestamp()))
 FROM sophia.creative_flow_resources r
 WHERE (r.project_id,r.id,r.owner_id)=(p_project,p_resource,sophia.actor_id()) AND sophia.is_member(p_project)
$$;

-- Use the established reply ledger for Ask. There is only one usage debit. Before reserve, or if its outcome
-- is uncertain, count the entire model + tool maximum. Other stages use the same pilot and payer totals.
CREATE FUNCTION sophia.creative_flow_committed(p_account uuid) RETURNS numeric
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT coalesce(sum(CASE
   WHEN o.state='denied' THEN 0
   WHEN v.state='settled' THEN v.used_price_micros
   WHEN o.stage<>'ask' AND o.state IN ('refused','settled') THEN o.settled_micros
   ELSE o.model_micros+o.tool_micros END),0)
 FROM sophia.creative_flow_operations o
 JOIN sophia.creative_flow_resources r ON (r.project_id,r.id)=(o.project_id,o.resource_id)
 LEFT JOIN sophia.conversation_reservations v ON (v.project_id,v.reply_id,v.call_ordinal)=(o.project_id,o.reply_id,1)
 WHERE p_account IS NULL OR r.account_id=p_account
$$;

CREATE FUNCTION sophia.creative_flow_limit_denial(r sophia.creative_flow_resources, p_budget bigint, p_new bigint) RETURNS text
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT CASE WHEN p_budget IS NULL OR p_budget=0 THEN 'funding_unavailable'
             WHEN sophia.creative_flow_committed(NULL)+p_new>p_budget THEN 'shared_limit'
             WHEN sophia.creative_flow_committed(r.account_id)+p_new>
               least(r.funding_limit_micros,(SELECT total_cap_usd*1000000 FROM sophia.api_accounts WHERE id=r.account_id))
             THEN 'payer_limit' END
$$;

CREATE FUNCTION sophia.creative_flow_receipt(o sophia.creative_flow_operations, p_reason text DEFAULT NULL) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('operationId',o.id,'state',coalesce(o.state,'denied'),'reason',coalesce(o.reason,p_reason),
                           'preserveDraft',true)
$$;

-- Project lock first, including across membership/project changes. Then the shared budget lock. The latter is
-- also taken by stage accounting and held through each debit/claim. Require fresh statement snapshots after waits.
CREATE FUNCTION sophia.creative_flow_lock_budget() RETURNS bigint
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE cap bigint;
BEGIN
 IF current_setting('transaction_isolation')<>'read committed' THEN
  RAISE EXCEPTION 'Creative Flow admission requires read committed' USING ERRCODE='25001'; END IF;
 SELECT limit_micros INTO cap FROM sophia.creative_flow_budget WHERE singleton FOR UPDATE;
 RETURN cap;
END $$;

CREATE FUNCTION sophia.creative_flow_reply_matches(o sophia.creative_flow_operations) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.conversation_replies q
  JOIN sophia.conversation_messages m ON (m.project_id,m.id)=(q.project_id,q.message_id)
  JOIN sophia.conversations c ON (c.project_id,c.id)=(q.project_id,q.conversation_id)
  WHERE (q.project_id,q.id,q.asked_by)=(o.project_id,o.reply_id,o.actor_id)
    AND q.state='running' AND m.actor_id=o.actor_id AND m.author='member' AND c.state='open'
    AND encode(sha256(convert_to(m.body,'UTF8')),'hex')=o.draft_digest
    AND NOT EXISTS (SELECT 1 FROM sophia.conversation_reservations v WHERE (v.project_id,v.reply_id)=(q.project_id,q.id))
  FOR SHARE OF q,m,c)
$$;

CREATE FUNCTION sophia.creative_flow_ask_grant(o sophia.creative_flow_operations,r sophia.creative_flow_resources)
RETURNS sophia.conversation_grants LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT g.* FROM sophia.conversation_grants g
 JOIN sophia.conversation_grant_subjects s USING (project_id,lineage_id)
 WHERE (g.project_id,g.lineage_id,g.grant_revision)=(o.project_id,o.grant_lineage,o.grant_revision)
   AND s.actor_id=o.actor_id AND g.current AND g.state='enabled' AND g.unit='usd'
   AND g.route_id='creative-flow-openai-responses-v1' AND g.owner_resource_ref=r.id::text
   AND g.credential_ref='cf-vault:'||r.secret_ref::text AND g.max_calls_per_reply=1
 FOR UPDATE OF g
$$;

CREATE FUNCTION sophia.creative_flow_ask_terms(o sophia.creative_flow_operations,r sophia.creative_flow_resources)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE g sophia.conversation_grants; bound bigint:=o.model_micros+o.tool_micros;
BEGIN
 IF NOT sophia.creative_flow_reply_matches(o) OR NOT EXISTS(
    SELECT 1 FROM sophia.conversation_settings WHERE project_id=o.project_id AND state='enabled' FOR SHARE)
 THEN RETURN 'reply_unavailable'; END IF;
 g:=sophia.creative_flow_ask_grant(o,r);
 IF g.lineage_id IS NULL OR g.expires_at<=clock_timestamp() THEN RETURN 'ask_grant_unavailable'; END IF;
 IF g.spent_calls+g.reserved_calls+g.uncertain_calls>=g.total_call_cap OR bound>g.reply_price_cap_micros OR
    g.spent_price_micros+g.reserved_price_micros+g.uncertain_price_micros+bound>g.total_price_cap_micros
 THEN RETURN 'ask_grant_limit'; END IF;
 RETURN NULL;
END $$;

-- Only the trusted server supplies the exposure and saved reply reference. Scope/payer/route must all be explicit.
-- A denied queue has no effect on the existing saved text and never results in a Team post or other provider route.
CREATE FUNCTION sophia.queue_creative_flow(p_project uuid,p_key text,p_intent jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE
 actor uuid:=sophia.actor_id(); r sophia.creative_flow_resources; o sophia.creative_flow_operations;
 cap bigint; why text; revision bigint; digest bytea;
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
   (p_intent->>'payerAccountId')::uuid) FOR SHARE;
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
 IF o.stage='ask' THEN why:=sophia.creative_flow_ask_terms(o,r); END IF;
 cap:=sophia.creative_flow_lock_budget();
 why:=coalesce(why,sophia.creative_flow_funding_denial(r,clock_timestamp()),
               sophia.creative_flow_limit_denial(r,cap,o.model_micros+o.tool_micros));
 IF why IS NOT NULL THEN RETURN sophia.creative_flow_receipt(NULL,why); END IF;
 IF o.stage='ask' AND EXISTS(
    SELECT 1 FROM sophia.creative_flow_operations x JOIN sophia.creative_flow_resources y ON y.id=x.resource_id
    WHERE y.account_id=r.account_id AND x.stage='ask' AND x.state IN ('queued','claimed','uncertain'))
 THEN RETURN sophia.creative_flow_receipt(NULL,'ask_in_flight'); END IF;

 INSERT INTO sophia.creative_flow_operations(project_id,actor_id,resource_id,membership_revision,request_key,fingerprint,
  stage,reply_id,draft_digest,grant_lineage,grant_revision,model_micros,tool_micros,state)
 VALUES (p_project,actor,r.id,revision,p_key,digest,o.stage,o.reply_id,o.draft_digest,o.grant_lineage,o.grant_revision,
         o.model_micros,o.tool_micros,'queued') RETURNING * INTO o;
 RETURN sophia.creative_flow_receipt(o);
END $$;

CREATE FUNCTION sophia.read_creative_flow(p_project uuid,p_key text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.creative_flow_receipt(o) FROM sophia.creative_flow_operations o
 WHERE (o.project_id,o.actor_id,o.request_key)=(p_project,sophia.actor_id(),p_key) AND sophia.is_member(p_project)
$$;

-- Claim is single-use, even if its response is lost. A replay only reports the receipt, never the secret reference.
-- A claimed row is full outstanding exposure after a restart. No lease timeout may yield another send.
CREATE FUNCTION sophia.claim_creative_flow(p_project uuid,p_operation uuid) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.creative_flow_operations; r sophia.creative_flow_resources; cap bigint; why text;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Creative Flow sender required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE (project_id,id)=(p_project,p_operation) FOR UPDATE;
 IF NOT FOUND THEN RETURN sophia.creative_flow_receipt(NULL,'operation_unavailable'); END IF;
 IF o.state<>'queued' THEN RETURN sophia.creative_flow_receipt(o); END IF;
 PERFORM 1 FROM sophia.project_members m JOIN sophia.projects p ON p.id=m.project_id
 WHERE (m.project_id,m.actor_id,m.revision)=(p_project,o.actor_id,o.membership_revision)
  AND p.archived_at IS NULL AND m.active AND m.role IN ('admin','editor') FOR SHARE OF m;
 IF NOT FOUND THEN why:='project_authority_changed'; END IF;
 SELECT * INTO STRICT r FROM sophia.creative_flow_resources WHERE id=o.resource_id FOR SHARE;
 PERFORM 1 FROM sophia.api_accounts WHERE id=r.account_id FOR SHARE;
 IF why IS NULL AND o.stage='ask' THEN why:=sophia.creative_flow_ask_terms(o,r); END IF;
 cap:=sophia.creative_flow_lock_budget();
 why:=coalesce(why,sophia.creative_flow_funding_denial(r,clock_timestamp()),sophia.creative_flow_limit_denial(r,cap,0));
 IF why IS NULL AND o.stage='ask' THEN
  -- Same pre-call ledger as the retained reply service. The ledger rechecks grant expiry inside reserve.
  BEGIN
   PERFORM sophia.conversation_reserve(p_project,o.reply_id,1,jsonb_build_object(
    'routeId','creative-flow-openai-responses-v1','credentialRef','cf-vault:'||r.secret_ref::text,'ownerResourceRef',r.id,
    'unit','usd','tokens',0,'priceMicros',o.model_micros+o.tool_micros));
  EXCEPTION WHEN SQLSTATE '55000' OR insufficient_privilege OR unique_violation THEN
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
  'secretRef',r.secret_ref,'expiresAt',sophia.creative_flow_expiry(r.expiry_evidence),
  'boundMicros',o.model_micros+o.tool_micros));
END $$;

-- Called only with trusted provider evidence. Unknown keeps full exposure. A definite refusal may
-- have reported usage. Outcome reports replay or conflict under the same claim; they never claim again.
CREATE FUNCTION sophia.finish_creative_flow(p_project uuid,p_operation uuid,p_outcome text,p_used bigint) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.creative_flow_operations; prior bigint;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Creative Flow sender required' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO o FROM sophia.creative_flow_operations WHERE (project_id,id)=(p_project,p_operation) FOR UPDATE;
 IF NOT FOUND THEN RETURN sophia.creative_flow_receipt(NULL,'operation_unavailable'); END IF;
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

REVOKE ALL ON FUNCTION sophia.creative_flow_resource_immutable(),sophia.creative_flow_expiry(text),
 sophia.creative_flow_funding_denial(sophia.creative_flow_resources,timestamptz),sophia.creative_flow_committed(uuid),
 sophia.creative_flow_limit_denial(sophia.creative_flow_resources,bigint,bigint),
 sophia.creative_flow_receipt(sophia.creative_flow_operations,text),sophia.creative_flow_lock_budget(),
 sophia.creative_flow_reply_matches(sophia.creative_flow_operations),
 sophia.creative_flow_ask_grant(sophia.creative_flow_operations,sophia.creative_flow_resources),
 sophia.creative_flow_ask_terms(sophia.creative_flow_operations,sophia.creative_flow_resources),
 sophia.queue_creative_flow(uuid,text,jsonb),sophia.read_creative_flow(uuid,text),
 sophia.read_creative_flow_resource(uuid,uuid),
 sophia.claim_creative_flow(uuid,uuid),sophia.finish_creative_flow(uuid,uuid,text,bigint)
 FROM PUBLIC,sophia_api,sophia_worker;
COMMIT;
