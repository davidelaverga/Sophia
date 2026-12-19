-- CF-07E. Luna Standard, default cache retention, with explicit four-part pricing and usage.
-- Null marks an existing three-rate approval or receipt. Preserve history and never dispatch a legacy approval.
BEGIN;

ALTER TABLE sophia.creative_flow_live_ask_egress ADD COLUMN cache_write_micros_per_million integer,
 ADD CONSTRAINT creative_flow_live_ask_luna_standard_price CHECK (cache_write_micros_per_million IS NULL OR
  (input_micros_per_million,cached_micros_per_million,cache_write_micros_per_million,output_micros_per_million)
   =(100000,10000,125000,500000));
ALTER TABLE sophia.creative_flow_live_ask_dispatches ADD COLUMN cache_write_input_tokens integer,
 ADD CONSTRAINT creative_flow_live_ask_complete_cache_count CHECK (cache_write_input_tokens IS NULL OR
  (result IN ('published','withheld') AND cache_write_input_tokens BETWEEN 0 AND input_tokens-cached_input_tokens) IS TRUE);

-- The existing read, claim and one-use final authorization all use this exact approval.
CREATE OR REPLACE FUNCTION sophia.creative_flow_live_ask_current(o sophia.creative_flow_operations) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE
 r sophia.creative_flow_resources; g sophia.conversation_grants; e sophia.creative_flow_live_ask_egress;
 qtext text; stext text; review record; cap bigint; cutoff timestamptz;
BEGIN
 IF o.stage<>'ask' OR o.live_selection_revision IS NULL OR o.live_work_id IS DISTINCT FROM o.reply_id
  OR o.live_route IS DISTINCT FROM 'creative-flow-openai-responses-v1' OR o.tool_micros<>0 THEN RETURN NULL; END IF;
 SELECT m.body INTO qtext FROM sophia.conversation_replies q
 JOIN sophia.conversations c ON (c.project_id,c.id)=(q.project_id,q.conversation_id)
 JOIN sophia.conversation_messages m ON (m.project_id,m.conversation_id,m.id,m.seq)=(q.project_id,q.conversation_id,q.message_id,q.cutoff_seq)
 JOIN sophia.conversation_requests w ON (w.project_id,w.actor_id,w.idempotency_key,w.message_id)=(o.project_id,o.actor_id,o.request_key,m.id)
 JOIN sophia.conversation_settings cfg ON cfg.project_id=q.project_id AND cfg.state='enabled'
 JOIN sophia.project_members pm ON (pm.project_id,pm.actor_id,pm.revision)=(q.project_id,o.actor_id,o.membership_revision)
 JOIN sophia.creative_flow_live_resource_selections s ON (s.project_id,s.owner_id,s.resource_id,s.membership_revision)=
  (pm.project_id,pm.actor_id,o.resource_id,pm.revision)
 WHERE (q.project_id,q.asked_by,q.id)=(o.project_id,o.actor_id,o.reply_id) AND q.state='running' AND c.state='open'
  AND m.author='member' AND m.actor_id=o.actor_id AND m.withdrawn_at IS NULL AND sophia.conversation_digest(m.body)=o.draft_digest
  AND w.operation='send' AND w.semantic_request @> jsonb_build_object('subject','creative_flow_live_ask.v1','conversationId',c.id,
   'textSha256',o.draft_digest,'askSophia',true,'resourceId',o.resource_id,'selectionRevision',o.live_selection_revision)
  AND w.receipt @> jsonb_build_object('conversationId',c.id,'messageId',m.id,'replyId',q.id,'sophia','asked')
  AND pm.active AND pm.role IN ('admin','editor') AND o.live_selection_revision=pm.revision::text||':'||s.revision::text
  AND NOT EXISTS(SELECT 1 FROM sophia.work_attempts wa WHERE (wa.project_id,wa.conversation_reply_id)=(q.project_id,q.id))
 FOR SHARE OF q,c,m,w,cfg,pm,s;
 IF NOT FOUND THEN RETURN NULL; END IF;

 SELECT * INTO e FROM sophia.creative_flow_live_ask_egress
  WHERE (project_id,operation_id)=(o.project_id,o.id) AND revoked_at IS NULL AND draft_sha256=o.draft_digest
    AND cache_write_micros_per_million IS NOT NULL FOR SHARE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM sophia.projects p
  WHERE p.id=o.project_id AND p.archived_at IS NULL AND p.audience_revision=e.audience_revision)
 THEN RETURN NULL; END IF;
 SELECT b.body INTO stext FROM sophia.source_objects s
 JOIN sophia.source_texts b ON (b.project_id,b.source_id)=(s.project_id,s.id)
 WHERE (s.project_id,s.id,s.sha256,s.eligibility_revision)=(o.project_id,e.source_id,e.source_sha256,e.source_revision)
  AND s.scope='project' AND s.eligible AND s.state='ready' AND octet_length(b.body)=s.byte_length
  AND octet_length(qtext)+octet_length(b.body)<=16000 AND sophia.conversation_digest(b.body)=e.source_sha256
 FOR SHARE OF s,b;
 IF NOT FOUND OR btrim(stext,E' \t\r\n')='' THEN RETURN NULL; END IF;
 SELECT * INTO STRICT r FROM sophia.creative_flow_resources WHERE (project_id,owner_id,id)=(o.project_id,o.actor_id,o.resource_id) FOR UPDATE;
 PERFORM 1 FROM sophia.api_accounts WHERE id=r.account_id FOR SHARE;
 g:=sophia.creative_flow_ask_grant(o,r);
 IF g.lineage_id IS NULL THEN RETURN NULL; END IF;
 cap:=sophia.creative_flow_lock_budget();
 SELECT * INTO review FROM sophia.creative_flow_live_check(o);
 cutoff:=least(review.deadline,g.expires_at,e.expires_at);
 IF review.reason IS NOT NULL OR sophia.creative_flow_limit_denial(r,cap,0) IS NOT NULL
  OR (cutoff>clock_timestamp()) IS NOT TRUE
  OR o.model_micros>6048
  OR ceil((e.input_tokens_limit::bigint*greatest(e.input_micros_per_million,e.cached_micros_per_million,
    e.cache_write_micros_per_million)+4096::bigint*e.output_micros_per_million)/1000000.0)>o.model_micros
 THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('binding',jsonb_build_object('projectId',o.project_id,'operationId',o.id,'scope','synthetic-finch',
  'funding','verified-isolated-promotion','signedActorId',o.actor_id,'ownerId',r.owner_id,'resourceId',r.id,'payerAccountId',r.account_id,
  'providerOrg',r.provider_org,'providerProject',r.provider_project,'workId',o.live_work_id,'replyId',o.reply_id,'requestKey',o.request_key,
  'grantLineage',o.grant_lineage,'grantRevision',o.grant_revision,'selectionRevision',o.live_selection_revision,
  'executorArtifactDigest',o.provider_executor_digest,'credentialRef',r.secret_ref,'draftDigest',o.draft_digest,'sourceDigest',e.source_sha256,
  'expiresAt',cutoff),'question',qtext,'source',stext,'price',jsonb_build_object('inputTokensUpperBound',e.input_tokens_limit,
  'inputMicrosPerMillion',e.input_micros_per_million,'cachedMicrosPerMillion',e.cached_micros_per_million,'cacheWriteMicrosPerMillion',e.cache_write_micros_per_million,
  'outputMicrosPerMillion',e.output_micros_per_million));
END $$;

CREATE OR REPLACE FUNCTION sophia.record_creative_flow_live_ask_outcome(
 p_project uuid,p_operation uuid,p_artifact text,p_claim uuid,p_outcome jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE
 o sophia.creative_flow_operations:=sophia.creative_flow_live_ask_locked(p_project,p_operation,p_artifact);
 d sophia.creative_flow_live_ask_dispatches; e sophia.creative_flow_live_ask_egress; kind text:=p_outcome->>'state';
 evidence jsonb:=p_outcome->'evidence'; approval jsonb; settlement jsonb; disposition text; reply_state text; balance_state text;
 provider_response text; amount bigint; input bigint; output bigint; cached bigint; cache_write bigint; total bigint; answer text; quote text; body text;
 conversation uuid; answer_message uuid; safe_to_settle boolean:=false;
BEGIN
 IF o.id IS NULL THEN RETURN '{"result":"unavailable"}'::jsonb; END IF;
 SELECT * INTO d FROM sophia.creative_flow_live_ask_dispatches WHERE (project_id,operation_id,claim_id)=(p_project,p_operation,p_claim) FOR UPDATE;
 IF NOT FOUND THEN RETURN '{"result":"unavailable"}'::jsonb; END IF;

 IF kind='settled' AND d.authorized_at IS NOT NULL THEN
  SELECT * INTO STRICT e FROM sophia.creative_flow_live_ask_egress WHERE (project_id,operation_id)=(p_project,p_operation) FOR SHARE;
  BEGIN
   amount:=sophia.conversation_ledger_amount(p_outcome,'usedMicros');
   input:=sophia.conversation_ledger_amount(evidence->'usage','inputTokens');
   output:=sophia.conversation_ledger_amount(evidence->'usage','outputTokens');
   cached:=sophia.conversation_ledger_amount(evidence->'usage','cachedInputTokens');
   cache_write:=sophia.conversation_ledger_amount(evidence->'usage','cacheWriteInputTokens');
   total:=sophia.conversation_ledger_amount(evidence->'usage','totalTokens');
   provider_response:=evidence->>'responseId'; answer:=evidence->>'answer'; quote:=evidence->>'evidenceQuote';
   safe_to_settle:=(jsonb_typeof(evidence->'responseId')='string' AND provider_response ~ '^resp_[a-zA-Z0-9_-]{1,128}$'
    AND jsonb_typeof(evidence->'answer')='string' AND length(btrim(answer,E' \t\r\n')) BETWEEN 1 AND 16000
    AND length(answer)<=16000 AND jsonb_typeof(evidence->'evidenceQuote')='string' AND length(btrim(quote,E' \t\r\n')) BETWEEN 1 AND 16000
    AND e.cache_write_micros_per_million IS NOT NULL
    AND input BETWEEN 1 AND e.input_tokens_limit AND output BETWEEN 1 AND 4096
    AND cached BETWEEN 0 AND input AND cache_write BETWEEN 0 AND input-cached AND total=input+output
    AND amount=sophia.conversation_ledger_amount(evidence,'usedMicros') AND amount<=o.model_micros
    AND amount=ceil(((input-cached-cache_write)::numeric*e.input_micros_per_million+cached::numeric*e.cached_micros_per_million+
     cache_write::numeric*e.cache_write_micros_per_million+output::numeric*e.output_micros_per_million)/1000000.0)) IS TRUE;
  EXCEPTION WHEN invalid_parameter_value THEN safe_to_settle:=false;
  END;
 END IF;

 IF d.result IS NOT NULL THEN
  IF d.result IN ('published','withheld') AND safe_to_settle
   AND (d.response_id,d.used_micros,d.input_tokens,d.output_tokens,d.cached_input_tokens,d.cache_write_input_tokens)
     =(provider_response,amount,input,output,cached,cache_write) THEN
   IF d.answer_id IS NOT NULL THEN
    SELECT m.body INTO body FROM sophia.conversation_messages m WHERE (m.project_id,m.id)=(p_project,d.answer_id);
    IF body IS NOT NULL AND body IS DISTINCT FROM answer THEN RETURN '{"result":"conflict"}'::jsonb; END IF;
   END IF;
   RETURN jsonb_build_object('result',CASE WHEN d.answer_id IS NOT NULL AND body IS NULL THEN 'withdrawn' ELSE d.result END,
    'replyId',o.reply_id,'answerId',CASE WHEN body IS NOT NULL THEN d.answer_id END,'usedMicros',d.used_micros);
  END IF;
  IF (d.result='uncertain' AND kind='uncertain') OR (d.result='refused' AND kind='refused' AND p_outcome->'usedMicros'='0'::jsonb)
  THEN RETURN jsonb_build_object('result',d.result,'replyId',o.reply_id,'answerId',NULL,'usedMicros',d.used_micros); END IF;
  RETURN '{"result":"conflict"}'::jsonb;
 END IF;
 IF o.state<>'claimed' THEN RETURN '{"result":"conflict"}'::jsonb; END IF;

 IF safe_to_settle THEN
  approval:=sophia.creative_flow_live_ask_current(o);
  SELECT b.body INTO body FROM sophia.source_texts b WHERE (b.project_id,b.source_id)=(p_project,e.source_id)
   AND sophia.conversation_digest(b.body)=e.source_sha256;
  PERFORM 1 FROM sophia.conversation_grants WHERE (project_id,lineage_id)=(p_project,o.grant_lineage) FOR UPDATE;
  PERFORM sophia.creative_flow_lock_budget();
  safe_to_settle:=(body IS NULL OR position(quote IN body)>0) AND NOT EXISTS(
   SELECT 1 FROM sophia.creative_flow_live_ask_dispatches x WHERE x.response_id=provider_response);
 END IF;
 IF safe_to_settle THEN
  balance_state:='settled'; disposition:='withheld'; reply_state:='blocked';
 ELSIF kind='refused' AND p_outcome->'usedMicros'='0'::jsonb AND d.authorized_at IS NULL THEN
  balance_state:='refused'; disposition:='refused'; reply_state:='blocked'; amount:=0;
 ELSE
  balance_state:='uncertain'; disposition:='uncertain'; reply_state:='outcome_unknown'; amount:=NULL;
 END IF;
 settlement:=sophia.finish_creative_flow_live(p_project,p_operation,balance_state,amount);
 IF settlement->>'state' IS DISTINCT FROM balance_state THEN RETURN '{"result":"conflict"}'::jsonb; END IF;

 SELECT conversation_id INTO STRICT conversation FROM sophia.conversation_replies WHERE (project_id,id)=(p_project,o.reply_id);
 IF safe_to_settle AND approval IS NOT NULL AND body IS NOT NULL
  AND least(d.claimed_until,(approval#>>'{binding,expiresAt}')::timestamptz)>clock_timestamp() THEN
  answer_message:=(sophia.conversation_append(p_project,conversation,'sophia',NULL,NULL,answer,o.reply_id)).id;
  disposition:='published'; reply_state:='answered';
 END IF;
 UPDATE sophia.conversation_replies SET state=reply_state,answer_id=answer_message,settled_at=clock_timestamp(),
  reason=CASE reply_state WHEN 'blocked' THEN 'grant_disabled' WHEN 'outcome_unknown' THEN 'provider_outcome_unknown' END
  WHERE (project_id,id)=(p_project,o.reply_id) AND state='running';
 IF FOUND THEN PERFORM sophia.conversation_moved(p_project,conversation,
  CASE WHEN answer_message IS NULL THEN 'conversation.reply_blocked' ELSE 'conversation.message_recorded' END,false); END IF;
 UPDATE sophia.creative_flow_live_ask_dispatches SET result=disposition,answer_id=answer_message,used_micros=amount,
  response_id=CASE WHEN safe_to_settle THEN provider_response END,
  input_tokens=CASE WHEN safe_to_settle THEN input END,output_tokens=CASE WHEN safe_to_settle THEN output END,
  cached_input_tokens=CASE WHEN safe_to_settle THEN cached END,
  cache_write_input_tokens=CASE WHEN safe_to_settle THEN cache_write END WHERE (project_id,operation_id)=(p_project,p_operation);
 RETURN jsonb_build_object('result',disposition,'replyId',o.reply_id,'answerId',answer_message,'usedMicros',amount);
END $$;

COMMIT;
