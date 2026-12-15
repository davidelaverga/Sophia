-- CF-03I. Bind each qualified 0200 send to an operator-approved four-rate
-- envelope. The existing reservation and promotional operation still account
-- for all exposure. Install no policy, login, or service execution grant.
BEGIN;

CREATE TABLE sophia.creative_flow_research_meter_policies (
 policy_sha256 text PRIMARY KEY CHECK(policy_sha256 ~ '^[0-9a-f]{64}$'),
 executor_id uuid NOT NULL REFERENCES sophia.creative_flow_research_executors(id),
 resource_id uuid NOT NULL,
 stage text NOT NULL DEFAULT 'research' CHECK(stage='research'),
 sender_login name NOT NULL,
 sender_role_oid oid NOT NULL,
 approval_ref uuid NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL CHECK(isfinite(expires_at)),
 revoked_at timestamptz,
 model text NOT NULL CHECK(model ~ '^[A-Za-z0-9_.-]{1,100}$'),
 service_tier text NOT NULL CHECK(service_tier='default'),
 pricing_region text NOT NULL CHECK(pricing_region ~ '^[A-Za-z0-9_.-]{1,100}$'),
 cache_retention text NOT NULL CHECK(cache_retention='default'),
 max_input_bytes integer NOT NULL CHECK(max_input_bytes BETWEEN 1 AND 262144),
 framing_tokens integer NOT NULL CHECK(framing_tokens BETWEEN 1 AND 262144),
 max_output_tokens integer NOT NULL CHECK(max_output_tokens BETWEEN 16 AND 16000),
 input_rate numeric NOT NULL CHECK(input_rate BETWEEN 0 AND 1000),
 cache_read_rate numeric NOT NULL CHECK(cache_read_rate BETWEEN 0 AND 1000),
 cache_write_rate numeric NOT NULL CHECK(cache_write_rate BETWEEN 0 AND 1000),
 output_rate numeric NOT NULL CHECK(output_rate BETWEEN 0 AND 1000),
 FOREIGN KEY(resource_id,stage) REFERENCES sophia.creative_flow_live_stage_grants(resource_id,stage),
 CHECK(max_input_bytes+framing_tokens+max_output_tokens<272000)
);
CREATE UNIQUE INDEX creative_flow_research_meter_current
 ON sophia.creative_flow_research_meter_policies(executor_id) WHERE revoked_at IS NULL;
ALTER TABLE sophia.creative_flow_research_meter_policies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.creative_flow_research_meter_policies FROM PUBLIC,sophia_api,sophia_worker;

-- Run as the migration owner through the private entry point or enrollment trigger.
-- Check the actual login and pin its oid as well as its name.
CREATE FUNCTION sophia.creative_flow_research_meter_role(p_name name) RETURNS oid
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT r.oid FROM pg_roles r JOIN pg_namespace n ON n.nspname='sophia'
 WHERE r.rolname=p_name AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole OR r.rolreplication)
  AND NOT pg_has_role(r.oid,n.nspowner,'MEMBER')
  AND NOT pg_has_role(r.oid,current_user,'MEMBER')
  AND NOT pg_has_role(r.oid,'sophia_api','MEMBER') AND NOT pg_has_role(r.oid,'sophia_worker','MEMBER')
$$;

CREATE FUNCTION sophia.creative_flow_research_meter_policy_digest() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 NEW.sender_role_oid:=sophia.creative_flow_research_meter_role(NEW.sender_login);
 IF NEW.sender_role_oid IS NULL OR NOT EXISTS(
  SELECT 1 FROM sophia.creative_flow_research_executors e
  JOIN sophia.creative_flow_live_stage_grants g ON (g.resource_id,g.stage)=(e.resource_id,'research')
  WHERE (e.id,e.resource_id)=(NEW.executor_id,NEW.resource_id)
   AND g.executor_digest=e.executor_digest AND g.route_id='creative-flow-research-model-v1'
 ) THEN RAISE EXCEPTION 'Invalid Research meter enrollment' USING ERRCODE='42501'; END IF;
 NEW.policy_sha256:=encode(sha256(convert_to(jsonb_build_array(
  'creative-flow-research-meter-v1',NEW.executor_id,NEW.resource_id,NEW.stage,NEW.sender_login,NEW.sender_role_oid,
  NEW.approval_ref,extract(epoch FROM NEW.expires_at),NEW.model,NEW.service_tier,NEW.pricing_region,NEW.cache_retention,
  NEW.max_input_bytes,NEW.framing_tokens,NEW.max_output_tokens,
  trim_scale(NEW.input_rate),trim_scale(NEW.cache_read_rate),trim_scale(NEW.cache_write_rate),trim_scale(NEW.output_rate)
 )::text,'UTF8')),'hex');
 RETURN NEW;
END $$;
CREATE TRIGGER creative_flow_research_meter_policy_digest BEFORE INSERT
 ON sophia.creative_flow_research_meter_policies FOR EACH ROW
 EXECUTE FUNCTION sophia.creative_flow_research_meter_policy_digest();
CREATE TRIGGER creative_flow_research_meter_policy_immutable BEFORE UPDATE OR DELETE
 ON sophia.creative_flow_research_meter_policies FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_resource_immutable();

ALTER TABLE sophia.creative_flow_research_sends
 ADD COLUMN policy_sha256 text REFERENCES sophia.creative_flow_research_meter_policies(policy_sha256),
 ADD COLUMN request_sha256 text,
 ADD COLUMN request_bytes integer,
 ADD COLUMN input_cap integer,
 ADD COLUMN output_cap integer,
 ADD COLUMN bound_micros bigint,
 ADD COLUMN metered_response jsonb,
 ADD COLUMN metered_cost_micros bigint,
 ADD CONSTRAINT creative_flow_research_meter_send_shape CHECK (
  num_nonnulls(policy_sha256,request_sha256,request_bytes,input_cap,output_cap,bound_micros) IN (0,6)
  AND (request_sha256 IS NULL OR (request_sha256 ~ '^[0-9a-f]{64}$' AND request_bytes BETWEEN 1 AND 262144
   AND input_cap>request_bytes AND output_cap BETWEEN 16 AND 16000
   AND input_cap::bigint+output_cap<272000 AND bound_micros BETWEEN 1 AND 150000000))
  AND ((metered_response IS NULL AND metered_cost_micros IS NULL) OR
   (policy_sha256 IS NOT NULL AND metered_response IS NOT NULL AND metered_cost_micros IS NOT NULL
    AND jsonb_typeof(metered_response)='object'
    AND metered_cost_micros BETWEEN 0 AND bound_micros)));
CREATE UNIQUE INDEX creative_flow_research_meter_response_once
 ON sophia.creative_flow_research_sends((metered_response->>'responseId')) WHERE metered_response IS NOT NULL;

-- Terminal hold for existing callers, including principals with a pre-0204
-- direct grant. Preserve the signature while requiring the new bound claim.
CREATE OR REPLACE FUNCTION sophia.claim_creative_flow_research_model_send(p_token bytea,p_unit text,p_bridge text,p_request jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 RAISE EXCEPTION 'Research model send requires a metered claim' USING ERRCODE='42501';
END $$;

CREATE FUNCTION sophia.claim_creative_flow_research_metered_send(
 p_token bytea,p_unit text,p_bridge text,p_request jsonb,p_envelope jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.research_scope; run sophia.creative_flow_research_runs; e sophia.creative_flow_research_executors;
 r sophia.research_reservations; payer sophia.creative_flow_resources; cutoff timestamptz;
 policy sophia.creative_flow_research_meter_policies; sender oid; wire_bytes bigint; worst_case bigint;
BEGIN
 sender:=sophia.creative_flow_research_meter_role(session_user);
 IF sophia.actor_id() IS NOT NULL OR sender IS NULL THEN
  RAISE EXCEPTION 'Research sender required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_envelope) IS DISTINCT FROM 'object'
  OR p_envelope-ARRAY['policySha256','requestSha256','requestBytes','inputCap','outputCap','boundMicros']<>'{}'::jsonb
  OR coalesce(p_envelope->>'policySha256','') !~ '^[0-9a-f]{64}$'
  OR coalesce(p_envelope->>'requestSha256','') !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'Invalid Research request envelope' USING ERRCODE='22023'; END IF;

 s:=sophia.research_scope_of(p_token,p_unit,p_bridge,p_request,true);
 SELECT * INTO run FROM sophia.creative_flow_research_runs WHERE (project_id,task_id)=(s.project_id,s.job_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Research operation names work outside the qualified executor' USING ERRCODE='42501'; END IF;
 r:=sophia.research_own_reservation(s,p_request->>'reservationId');
 -- Serialize against the existing end path on the same row. Recheck state
 -- after locking so a concurrent release cannot leave a send on a closed hold.
 SELECT * INTO STRICT r FROM sophia.research_reservations WHERE (project_id,id)=(r.project_id,r.id) FOR UPDATE;
 IF (r.kind,r.provider,r.purpose,r.state) IS DISTINCT FROM
  ('model'::text,'openai-creative-flow-research'::text,'call'::text,'reserved'::text) THEN
  RAISE EXCEPTION 'Research operation names a disallowed qualified Research call' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT e FROM sophia.creative_flow_research_executors WHERE id=run.executor_id;
 SELECT * INTO STRICT payer FROM sophia.creative_flow_resources WHERE id=e.resource_id;
 SELECT m.* INTO policy FROM sophia.creative_flow_research_meter_policies m
 WHERE (m.policy_sha256,m.executor_id,m.resource_id,m.sender_role_oid,m.sender_login)=
  (p_envelope->>'policySha256',e.id,e.resource_id,sender,session_user)
  AND m.revoked_at IS NULL AND m.expires_at>clock_timestamp() FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Research meter policy is unavailable' USING ERRCODE='42501'; END IF;

 wire_bytes:=sophia.conversation_ledger_amount(p_envelope,'requestBytes');
 worst_case:=ceil((policy.max_input_bytes+policy.framing_tokens)
  *greatest(policy.input_rate,policy.cache_read_rate,policy.cache_write_rate)+policy.max_output_tokens*policy.output_rate)::bigint;
 IF wire_bytes NOT BETWEEN 1 AND policy.max_input_bytes
  OR sophia.conversation_ledger_amount(p_envelope,'inputCap')<>policy.max_input_bytes+policy.framing_tokens
  OR sophia.conversation_ledger_amount(p_envelope,'outputCap')<>policy.max_output_tokens
  OR sophia.conversation_ledger_amount(p_envelope,'boundMicros')<>worst_case
  OR r.reserved_usd*1000000<>worst_case THEN
  RAISE EXCEPTION 'Research metered envelope differs from the approved reservation' USING ERRCODE='42501'; END IF;
 SELECT least(x.deadline,e.expires_at,policy.expires_at) INTO cutoff FROM sophia.creative_flow_operations o
 CROSS JOIN LATERAL sophia.creative_flow_live_check(o) x
 WHERE o.id=run.operation_id AND o.state='claimed' AND x.reason IS NULL;
 IF (cutoff>clock_timestamp()) IS NOT TRUE THEN
  RAISE EXCEPTION 'Research operation names a changed qualified Research binding' USING ERRCODE='42501'; END IF;
 INSERT INTO sophia.creative_flow_research_sends(project_id,reservation_id,task_id,policy_sha256,request_sha256,
  request_bytes,input_cap,output_cap,bound_micros)
 VALUES(s.project_id,r.id,s.job_id,policy.policy_sha256,p_envelope->>'requestSha256',
  wire_bytes,policy.max_input_bytes+policy.framing_tokens,policy.max_output_tokens,worst_case) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF cutoff<=clock_timestamp() THEN
  RAISE EXCEPTION 'Research operation names an expired qualified Research binding' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('projectId',s.project_id,'taskId',s.job_id,'reservationId',r.id,'resourceId',payer.id,
  'ownerId',payer.owner_id,'payerAccountId',payer.account_id,'vaultRef',payer.secret_ref,'providerOrg',payer.provider_org,
  'providerProject',payer.provider_project,'executorDigest',e.executor_digest,'routeId','creative-flow-research-model-v1',
  'expiresAt',cutoff,'boundMicros',worst_case,'policySha256',policy.policy_sha256,'requestSha256',p_envelope->>'requestSha256');
END $$;

CREATE FUNCTION sophia.record_creative_flow_research_metered_response(p_reservation uuid,p_response jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE sender oid; r sophia.research_reservations; response_send sophia.creative_flow_research_sends;
 policy sophia.creative_flow_research_meter_policies; input_count bigint; cached bigint; written bigint;
 output_count bigint; total bigint; cost bigint;
BEGIN
 sender:=sophia.creative_flow_research_meter_role(session_user);
 IF sophia.actor_id() IS NOT NULL OR sender IS NULL THEN
  RAISE EXCEPTION 'Research sender required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_response) IS DISTINCT FROM 'object'
  OR p_response-ARRAY['policySha256','requestSha256','responseId','model','serviceTier','inputTokens','cachedTokens',
   'cacheWriteTokens','outputTokens','totalTokens']<>'{}'::jsonb
  OR coalesce(p_response->>'responseId','') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$'
  OR jsonb_typeof(p_response->'responseId') IS DISTINCT FROM 'string' THEN RETURN false; END IF;

 -- Late receipt after expiry or revocation is valid for its original claim
 -- and login. An ordinary scoped API caller cannot attest this receipt.
 SELECT m.* INTO policy FROM sophia.creative_flow_research_meter_policies m
 WHERE (m.policy_sha256,m.sender_role_oid,m.sender_login)=(p_response->>'policySha256',sender,session_user);
 IF NOT FOUND OR (p_response->>'model',p_response->>'serviceTier') IS DISTINCT FROM (policy.model,policy.service_tier)
  THEN RETURN false; END IF;
 SELECT rr.* INTO r FROM sophia.research_reservations rr
 JOIN sophia.creative_flow_research_sends s ON (s.project_id,s.reservation_id)=(rr.project_id,rr.id)
 WHERE (s.reservation_id,s.policy_sha256)=(p_reservation,policy.policy_sha256) FOR UPDATE OF rr;
 IF NOT FOUND OR r.state='released' THEN RETURN false; END IF;
 SELECT s.* INTO STRICT response_send FROM sophia.creative_flow_research_sends s
 WHERE (s.project_id,s.reservation_id)=(r.project_id,r.id);
 IF response_send.metered_response IS NOT NULL THEN RETURN response_send.metered_response=p_response; END IF;
 IF r.state NOT IN ('reserved','uncertain') OR
  response_send.request_sha256 IS DISTINCT FROM p_response->>'requestSha256' THEN RETURN false; END IF;
 input_count:=sophia.conversation_ledger_amount(p_response,'inputTokens');
 cached:=sophia.conversation_ledger_amount(p_response,'cachedTokens');
 written:=sophia.conversation_ledger_amount(p_response,'cacheWriteTokens');
 output_count:=sophia.conversation_ledger_amount(p_response,'outputTokens');
 total:=sophia.conversation_ledger_amount(p_response,'totalTokens');
 IF input_count NOT BETWEEN 1 AND response_send.input_cap OR output_count NOT BETWEEN 1 AND response_send.output_cap
  OR cached+written>input_count OR total<>input_count+output_count THEN RETURN false; END IF;
 cost:=ceil((input_count-cached-written)*policy.input_rate+cached*policy.cache_read_rate
  +written*policy.cache_write_rate+output_count*policy.output_rate)::bigint;
 IF cost>response_send.bound_micros OR cost>r.reserved_usd*1000000 THEN RETURN false; END IF;
 UPDATE sophia.creative_flow_research_sends SET metered_response=p_response,metered_cost_micros=cost
 WHERE (project_id,reservation_id)=(r.project_id,r.id);
 RETURN true;
END $$;

-- The scope reader already holds the 0200 authority fence. Lock the approved
-- policy and reservation through the connector's synchronous launch step.
CREATE FUNCTION sophia.creative_flow_research_require_metered_send(
 s sophia.research_scope,p_reservation text
) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.research_reservations; deadline timestamptz;
BEGIN
 r:=sophia.research_own_reservation(s,p_reservation);
 SELECT m.expires_at INTO deadline
 FROM sophia.research_reservations rr
 JOIN sophia.creative_flow_research_sends claim ON (claim.project_id,claim.reservation_id)=(rr.project_id,rr.id)
 JOIN sophia.creative_flow_research_runs run ON (run.project_id,run.task_id)=(claim.project_id,claim.task_id)
 JOIN sophia.creative_flow_research_meter_policies m ON (m.policy_sha256,m.executor_id)=(claim.policy_sha256,run.executor_id)
 WHERE (rr.project_id,rr.id,claim.task_id)=(s.project_id,r.id,s.job_id)
  AND rr.state='reserved' AND m.revoked_at IS NULL
 FOR SHARE OF rr,m;
 IF (deadline>clock_timestamp()) IS NOT TRUE THEN
  RAISE EXCEPTION 'Research metered send is no longer available' USING ERRCODE='42501'; END IF;
END $$;

-- Validate the caller's actual evidence before the incumbent ledger's
-- idempotent return. The trigger separately guards the persisted transition.
CREATE FUNCTION sophia.creative_flow_research_require_metered_end(
 r sophia.research_reservations,p_outcome text,p_cost numeric,p_usage jsonb,p_request_id text
) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.creative_flow_research_sends; response jsonb; usage jsonb;
BEGIN
 IF p_outcome NOT IN ('settled','released') OR NOT EXISTS(
  SELECT 1 FROM sophia.creative_flow_research_runs x WHERE (x.project_id,x.allowance_id)=(r.project_id,r.allowance_id)
 ) THEN RETURN; END IF;
 SELECT * INTO s FROM sophia.creative_flow_research_sends WHERE (project_id,reservation_id)=(r.project_id,r.id);
 IF p_outcome='released' THEN
  IF s.reservation_id IS NOT NULL THEN
   RAISE EXCEPTION 'Claimed Research exposure cannot be released' USING ERRCODE='42501'; END IF;
  RETURN;
 END IF;
 IF s.metered_response IS NULL THEN
  RAISE EXCEPTION 'Qualified Research settlement requires a metered response' USING ERRCODE='42501'; END IF;
 response:=s.metered_response;
 usage:=jsonb_build_object('provider','openai-creative-flow-research','model',response->'model',
  'inputTokens',(response->>'inputTokens')::bigint-(response->>'cachedTokens')::bigint-(response->>'cacheWriteTokens')::bigint,
  'outputTokens',response->'outputTokens','cacheReadTokens',response->'cachedTokens',
  'cacheWriteTokens',response->'cacheWriteTokens');
 IF (p_cost,p_usage,p_request_id) IS DISTINCT FROM (s.metered_cost_micros/1000000::numeric,usage,response->>'responseId') THEN
  RAISE EXCEPTION 'Research settlement differs from the metered response' USING ERRCODE='42501'; END IF;
END $$;

CREATE OR REPLACE FUNCTION sophia.creative_flow_research_settlement_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.creative_flow_research_require_metered_end(OLD,NEW.state,NEW.settled_usd,NEW.usage,NEW.provider_request_id);
 RETURN NEW;
END $$;
DROP TRIGGER creative_flow_research_settlement_guard ON sophia.research_reservations;
CREATE TRIGGER creative_flow_research_settlement_guard BEFORE UPDATE OF state,settled_usd,usage,provider_request_id
 ON sophia.research_reservations FOR EACH ROW
 WHEN(NEW.state IN ('settled','released') AND (OLD.state,OLD.settled_usd,OLD.usage,OLD.provider_request_id)
  IS DISTINCT FROM (NEW.state,NEW.settled_usd,NEW.usage,NEW.provider_request_id))
 EXECUTE FUNCTION sophia.creative_flow_research_settlement_guard();

DO $$
DECLARE d text; anchor text:=' IF r.state=p_outcome AND (p_outcome<>''settled'' OR r.settled_usd=p_cost) THEN RETURN r; END IF;';
BEGIN
 d:=pg_get_functiondef('sophia.end_research_reservation(uuid,uuid,text,numeric,jsonb,text)'::regprocedure);
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research ledger settlement seam changed'; END IF;
 EXECUTE replace(d,anchor,$a$ PERFORM sophia.creative_flow_research_require_metered_end(r,p_outcome,p_cost,p_usage,p_request_id);
$a$||anchor);

 d:=pg_get_functiondef('sophia.runtime_research_context(bytea,text,text,jsonb)'::regprocedure);
 anchor:=' IF p_request ? ''sourceId'' THEN';
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research meter send scope seam changed'; END IF;
 EXECUTE replace(d,anchor,$a$ IF p_request ? 'reservationId' AND EXISTS(
  SELECT 1 FROM sophia.creative_flow_research_runs q WHERE (q.project_id,q.task_id)=(s.project_id,s.job_id)
 ) THEN PERFORM sophia.creative_flow_research_require_metered_send(s,p_request->>'reservationId'); END IF;
$a$||anchor);

 -- A pre-0204 claimed reservation may have been ended without evidence.
 -- Preserve its terminal history but keep any still-open promotion held.
 d:=pg_get_functiondef('sophia.close_creative_flow_research(uuid,uuid)'::regprocedure);
 anchor:='a.spent_usd*1000000<=o.model_micros THEN';
 IF strpos(d,anchor)=0 THEN RAISE EXCEPTION 'Research meter closure seam changed'; END IF;
 EXECUTE replace(d,anchor,$a$a.spent_usd*1000000<=o.model_micros
  AND NOT EXISTS(SELECT 1 FROM sophia.creative_flow_research_sends s
   WHERE (s.project_id,s.task_id)=(run.project_id,run.task_id) AND s.metered_response IS NULL) THEN$a$);
END $$;

REVOKE ALL ON FUNCTION sophia.creative_flow_research_meter_role(name),
 sophia.creative_flow_research_meter_policy_digest(),sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb),
 sophia.record_creative_flow_research_metered_response(uuid,jsonb),
 sophia.creative_flow_research_require_metered_send(sophia.research_scope,text),
 sophia.creative_flow_research_require_metered_end(sophia.research_reservations,text,numeric,jsonb,text)
 FROM PUBLIC,sophia_api,sophia_worker;
COMMIT;
