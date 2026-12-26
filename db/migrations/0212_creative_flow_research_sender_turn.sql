-- Keep both turn checks on the metered Research sender connection.
BEGIN;

CREATE FUNCTION sophia.check_creative_flow_research_sender_turn(
 p_token bytea,p_unit text,p_bridge text,p_request jsonb
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE
 action text:=p_request->>'action';
 keys text[]:=ARRAY['action','attemptId','nativeSessionId','taskId','reservationId','policySha256'];
 uuid_pattern constant text:='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
 digest_pattern constant text:='^[0-9a-f]{64}$';
 scope sophia.research_scope;
 run sophia.creative_flow_research_runs;
 sender oid;
 requested_micros bigint;
BEGIN
 sender:=sophia.creative_flow_research_meter_role(session_user);
 IF session_user<>'sophia_creative_flow_research_sender' OR sender IS NULL
  OR coalesce(current_setting('sophia.actor_id',true),'')<>'' THEN
  RAISE EXCEPTION 'Research sender required' USING ERRCODE='42501'; END IF;

 IF action='authorize_launch' THEN
  keys:=keys||ARRAY['requestSha256','boundMicros'];
 ELSIF action IS DISTINCT FROM 'previous_settled' THEN
  RAISE EXCEPTION 'Invalid Research turn request' USING ERRCODE='22023'; END IF;
 IF octet_length(p_token) IS DISTINCT FROM 32
  OR coalesce(p_unit,'')='' OR coalesce(p_bridge,'')=''
  OR jsonb_typeof(p_request) IS DISTINCT FROM 'object'
  OR NOT p_request ?& keys OR p_request-keys<>'{}'::jsonb
  OR EXISTS(SELECT FROM unnest(keys) k(name) WHERE
   jsonb_typeof(p_request->k.name) IS DISTINCT FROM CASE WHEN k.name='boundMicros' THEN 'number' ELSE 'string' END)
  OR (p_request->>'attemptId') !~ uuid_pattern OR (p_request->>'taskId') !~ uuid_pattern
  OR (p_request->>'reservationId') !~ uuid_pattern OR (p_request->>'policySha256') !~ digest_pattern
  OR (p_request->>'nativeSessionId')='' THEN
  RAISE EXCEPTION 'Invalid Research turn request' USING ERRCODE='22023'; END IF;
 IF action='authorize_launch' THEN
  IF (p_request->>'requestSha256') !~ digest_pattern OR (p_request->>'boundMicros') !~ '^[1-9][0-9]{0,8}$' THEN
   RAISE EXCEPTION 'Invalid Research turn request' USING ERRCODE='22023'; END IF;
  requested_micros:=(p_request->>'boundMicros')::bigint;
  IF requested_micros>150000000 THEN
   RAISE EXCEPTION 'Invalid Research turn request' USING ERRCODE='22023'; END IF;
 END IF;

 -- This takes the stock project/lease/goal locks and rechecks the approved
 -- owner, Work, payer, Brief and grant through the current qualified scope.
 scope:=sophia.research_scope_of(p_token,p_unit,p_bridge,
  jsonb_build_object('attemptId',p_request->'attemptId','nativeSessionId',p_request->'nativeSessionId'),true);
 SELECT * INTO run FROM sophia.creative_flow_research_runs q
 WHERE (q.project_id,q.task_id,q.attempt_id,q.allowance_id)=
  (scope.project_id,scope.job_id,scope.attempt_id,scope.allowance_id)
  AND q.task_id=(p_request->>'taskId')::uuid;
 IF NOT FOUND THEN RAISE EXCEPTION 'Qualified Research turn unavailable' USING ERRCODE='42501'; END IF;

 IF action='authorize_launch' THEN
  -- Keep the original reservation/session and policy locks until the
  -- outer sender transaction has initiated transport.
  PERFORM sophia.creative_flow_research_require_metered_send(scope,p_request->>'reservationId');
 END IF;

 RETURN EXISTS(
  SELECT FROM sophia.research_reservations r
  JOIN sophia.research_allowances a ON (a.project_id,a.id)=(r.project_id,r.allowance_id)
  JOIN sophia.creative_flow_research_sends sent ON (sent.project_id,sent.reservation_id)=(r.project_id,r.id)
  JOIN sophia.creative_flow_research_executors e ON (e.project_id,e.id)=(run.project_id,run.executor_id)
  JOIN sophia.creative_flow_research_meter_policies m
   ON (m.policy_sha256,m.executor_id,m.resource_id)=(sent.policy_sha256,e.id,e.resource_id)
  WHERE (r.project_id,r.id,r.allowance_id,a.root_job_id,sent.task_id)=
    (scope.project_id,(p_request->>'reservationId')::uuid,scope.allowance_id,scope.job_id,scope.job_id)
   AND (r.kind,r.provider,r.purpose)=('model','openai-creative-flow-research','call')
   AND (e.runtime_id,e.owner_id)=(scope.runtime_id,scope.actor_id)
   AND (m.policy_sha256,m.sender_role_oid,m.sender_login)=(p_request->>'policySha256',sender,session_user)
   AND m.model='gpt-6.2-sol' AND m.revoked_at IS NULL
   AND EXISTS(SELECT FROM sophia.creative_flow_sol_work w
     WHERE (w.project_id,w.actor_id,w.resource_id,w.conversation_id)=
       (run.project_id,e.owner_id,e.resource_id,run.conversation_id)
      AND w.revoked_at IS NULL AND least(w.expires_at,m.expires_at,e.expires_at)>clock_timestamp())
   AND CASE action
    WHEN 'previous_settled' THEN r.state='settled' AND sent.metered_response IS NOT NULL
    WHEN 'authorize_launch' THEN
     r.state='reserved' AND sent.metered_response IS NULL
     AND starts_with(r.reservation_key,scope.native_session_id||':')
     AND sent.request_sha256=p_request->>'requestSha256'
     AND sent.bound_micros=requested_micros AND r.reserved_usd*1000000=requested_micros
     AND a.source_policy='creative-flow-model-v1' AND a.headroom_usd=0
     AND a.reserved_usd>=r.reserved_usd AND a.overrun_usd<=a.reconciled_overrun_usd
     AND a.reserved_usd+a.spent_usd+a.uncertain_usd<=a.cap_usd
    ELSE false END
 );
END $$;

REVOKE ALL ON FUNCTION sophia.check_creative_flow_research_sender_turn(bytea,text,text,jsonb)
 FROM PUBLIC,sophia_api,sophia_worker;

DO $$
DECLARE
 entry regprocedure:='sophia.check_creative_flow_research_sender_turn(bytea,text,text,jsonb)'::regprocedure;
 sender oid:=to_regrole('sophia_creative_flow_research_sender');
BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
  WHERE p.oid=entry AND p.proowner=n.nspowner
   AND NOT EXISTS(SELECT FROM aclexplode(p.proacl) a WHERE a.grantee<>p.proowner)) THEN
  RAISE EXCEPTION 'Unexpected Research turn routine owner or default grants';
 END IF;
 -- Clean fixture installs can leave this optional login unenrolled. Creating
 -- roles and issuing authentication are separate operator actions.
 IF sender IS NOT NULL THEN
  IF sophia.creative_flow_research_meter_role('sophia_creative_flow_research_sender') IS DISTINCT FROM sender THEN
   RAISE EXCEPTION 'Unsafe Research sender login';
  END IF;
  GRANT EXECUTE ON FUNCTION sophia.check_creative_flow_research_sender_turn(bytea,text,text,jsonb)
   TO sophia_creative_flow_research_sender;
 END IF;
END $$;

COMMIT;
