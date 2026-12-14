-- CF-LIVE-01B. Signed owner selection and saved Work admission into the private 0194 queue.
-- Only these three actor-scoped entry points are exposed to the API. Enrollment and sender access stay separate.
BEGIN;

CREATE TABLE sophia.creative_flow_live_resource_selections (
 project_id uuid NOT NULL,
 owner_id uuid NOT NULL,
 resource_id uuid,
 membership_revision bigint NOT NULL CHECK (membership_revision>0),
 revision bigint NOT NULL CHECK (revision>0),
 PRIMARY KEY (project_id,owner_id),
 FOREIGN KEY (project_id,owner_id) REFERENCES sophia.project_members(project_id,actor_id),
 FOREIGN KEY (project_id,resource_id,owner_id) REFERENCES sophia.creative_flow_resources(project_id,id,owner_id)
);
ALTER TABLE sophia.creative_flow_live_resource_selections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.creative_flow_live_resource_selections FROM PUBLIC,sophia_api,sophia_worker;

ALTER TABLE sophia.creative_flow_operations ADD COLUMN live_selection_revision text CHECK (
 live_selection_revision IS NULL OR (stage='ask' AND live_work_id IS NOT NULL
 AND live_selection_revision ~ '^[1-9][0-9]{0,18}:[1-9][0-9]{0,18}$'));

-- Advisory for owner display and the server's quote. The 0194 queue independently locks and rechecks the
-- resource, account, grant, executor, exact expiry and shared exposure before admitting that quote.
CREATE FUNCTION sophia.creative_flow_live_ask_profile(r sophia.creative_flow_resources)
RETURNS TABLE(status text,funding text,expires_at timestamptz,cap_micros bigint,quote_micros bigint,
 grant_lineage uuid,grant_revision bigint)
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 WITH terms AS (
  SELECT sophia.creative_flow_funding_denial(r,statement_timestamp()) AS resource_denial,
   p.revoked_at AS payer_revoked,d.revoked_at AS stage_revoked,
   least(sophia.creative_flow_expiry(r.expiry_evidence),sophia.creative_flow_expiry(p.assurance_expiry),
     sophia.creative_flow_expiry(p.promotional_expiry),sophia.creative_flow_expiry(d.expiry),g.expires_at) AS cutoff,
   (p.resource_id IS NOT NULL AND p.revoked_at IS NULL AND p.attested_at<=statement_timestamp()
    AND p.no_cash_evidence_ref=r.no_cash_evidence_ref AND r.funding_limit_micros IS NOT NULL
    AND a.provenance='owner_declared' AND NOT EXISTS(SELECT 1 FROM sophia.api_connections WHERE account_id=r.account_id)
    AND least(sophia.creative_flow_expiry(p.assurance_expiry),sophia.creative_flow_expiry(p.promotional_expiry))>statement_timestamp()) IS TRUE
    AS assured,
   (d.resource_id IS NOT NULL AND d.revoked_at IS NULL AND e.lineage_id IS NOT NULL AND b.limit_micros>0) IS TRUE AS qualified,
   least(r.funding_limit_micros,(a.total_cap_usd*1000000)::bigint,p.external_limit_micros,d.grant_limit_micros,
     g.reply_price_cap_micros,g.total_price_cap_micros,b.limit_micros) AS cap,
   d.operation_limit_micros AS quote,g.lineage_id,g.grant_revision
  FROM sophia.api_accounts a
  LEFT JOIN sophia.creative_flow_live_payer p ON p.resource_id=r.id
  LEFT JOIN sophia.creative_flow_live_stage_grants d ON (d.resource_id,d.stage)=(r.id,'ask')
  LEFT JOIN sophia.conversation_grants g ON g.project_id=r.project_id AND g.current AND g.state='enabled' AND g.unit='usd'
   AND g.execution='service' AND g.route_id=d.route_id AND g.max_calls_per_reply=1 AND g.owner_resource_ref=r.id::text
   AND g.credential_ref='cf-vault:'||r.secret_ref::text AND g.executor_artifact_digest=d.executor_digest
  LEFT JOIN sophia.conversation_grant_subjects s ON (s.project_id,s.lineage_id,s.actor_id)=(g.project_id,g.lineage_id,r.owner_id)
  LEFT JOIN sophia.creative_flow_private_executors e ON (e.project_id,e.resource_id,e.owner_id,e.lineage_id,e.grant_revision,e.artifact_digest)=
   (s.project_id,r.id,s.actor_id,s.lineage_id,g.grant_revision,d.executor_digest)
  LEFT JOIN sophia.creative_flow_budget b ON b.singleton
  WHERE (a.id,a.owner_id)=(r.account_id,r.owner_id)
 ), display AS (
  SELECT t.*,CASE
    WHEN resource_denial='resource_revoked' OR payer_revoked IS NOT NULL OR stage_revoked IS NOT NULL THEN 'revoked'
    WHEN cutoff<=statement_timestamp() THEN 'expired'
    WHEN resource_denial IS NULL AND assured AND qualified AND quote<=cap THEN 'eligible'
    ELSE 'unknown' END AS posture
  FROM terms t
 ) SELECT posture,CASE WHEN assured AND resource_denial IS NULL THEN 'verified_no_cash' ELSE 'unknown' END,
  cutoff,CASE WHEN posture='eligible' THEN cap END,quote,lineage_id,display.grant_revision FROM display
$$;

CREATE FUNCTION sophia.read_creative_flow_live_resource_selection(p_project uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('mode','live','projectId',m.project_id,
  'selectionRevision',m.revision::text||':'||coalesce(s.revision::text,'0'),
  'connectedResourceId',CASE WHEN s.membership_revision=m.revision AND details.selected_available THEN s.resource_id END,
  'resources',details.resources)
 FROM sophia.project_members m JOIN sophia.projects p ON p.id=m.project_id AND p.archived_at IS NULL
 LEFT JOIN sophia.creative_flow_live_resource_selections s ON (s.project_id,s.owner_id)=(m.project_id,m.actor_id)
 CROSS JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_object('resourceId',r.id,'provider','openai','organization',r.provider_org,
    'providerProject',r.provider_project,'payer',a.label,'model','gpt-6-luna','allowedTools','[]'::jsonb,
    'status',profile.status,'fundingEvidence',profile.funding,'expiresAt',profile.expires_at,'capMicros',profile.cap_micros)
    ORDER BY r.provider_org,r.provider_project,r.id) AS resources,
   bool_or(r.id=s.resource_id AND profile.status<>'revoked') AS selected_available
  FROM sophia.creative_flow_resources r JOIN sophia.api_accounts a ON (a.id,a.owner_id)=(r.account_id,r.owner_id)
  CROSS JOIN LATERAL sophia.creative_flow_live_ask_profile(r) profile
  WHERE (r.project_id,r.owner_id)=(m.project_id,m.actor_id)
   AND NOT EXISTS(SELECT 1 FROM sophia.creative_flow_simulated_resources sim WHERE sim.resource_id=r.id)
 ) details
 WHERE (m.project_id,m.actor_id)=(p_project,sophia.actor_id()) AND m.active AND m.role IN ('admin','editor')
  AND details.resources IS NOT NULL
$$;

CREATE FUNCTION sophia.change_creative_flow_live_resource_selection(
 p_project uuid,p_resource uuid,p_action text,p_revision text
) RETURNS TABLE(result text,view jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE
 actor uuid:=sophia.actor_id(); member_rev bigint; current_selection sophia.creative_flow_live_resource_selections;
 selected uuid; binding sophia.creative_flow_resources; posture text;
BEGIN
 IF NOT sophia.can_edit(p_project) THEN RETURN QUERY SELECT 'missing',NULL::jsonb; RETURN; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project AND archived_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN QUERY SELECT 'missing',NULL::jsonb; RETURN; END IF;
 SELECT m.revision INTO member_rev FROM sophia.project_members m
 WHERE (m.project_id,m.actor_id)=(p_project,actor) AND m.active AND m.role IN ('admin','editor') FOR SHARE;
 IF NOT FOUND THEN RETURN QUERY SELECT 'missing',NULL::jsonb; RETURN; END IF;
 SELECT * INTO binding FROM sophia.creative_flow_resources r WHERE (r.project_id,r.owner_id,r.id)=(p_project,actor,p_resource)
  AND NOT EXISTS(SELECT 1 FROM sophia.creative_flow_simulated_resources sim WHERE sim.resource_id=r.id) FOR UPDATE;
 IF NOT FOUND THEN RETURN QUERY SELECT 'missing',NULL::jsonb; RETURN; END IF;
 SELECT * INTO current_selection FROM sophia.creative_flow_live_resource_selections WHERE (project_id,owner_id)=(p_project,actor);
 IF p_revision IS DISTINCT FROM (member_rev::text||':'||coalesce(current_selection.revision::text,'0'))
 THEN RETURN QUERY SELECT 'stale',NULL::jsonb; RETURN; END IF;
 IF current_selection.membership_revision=member_rev THEN selected:=current_selection.resource_id; END IF;

 IF p_action='connect' THEN
  SELECT profile.status INTO posture FROM sophia.creative_flow_live_ask_profile(binding) profile;
  IF posture IS DISTINCT FROM 'eligible' THEN RETURN QUERY SELECT 'ineligible',NULL::jsonb; RETURN; END IF;
  IF selected=p_resource THEN RETURN QUERY SELECT 'changed',sophia.read_creative_flow_live_resource_selection(p_project); RETURN; END IF;
  selected:=p_resource;
 ELSIF p_action='revoke' AND binding.revoked_at IS NULL THEN
  PERFORM sophia.creative_flow_lock_budget();
  UPDATE sophia.creative_flow_resources SET revoked_at=clock_timestamp() WHERE id=p_resource;
  UPDATE sophia.creative_flow_operations SET state='denied',reason='resource_revoked'
   WHERE (project_id,actor_id,resource_id)=(p_project,actor,p_resource) AND live_selection_revision IS NOT NULL AND state='queued';
  IF selected=p_resource THEN selected:=NULL; END IF;
 ELSE
  RETURN QUERY SELECT 'ineligible',NULL::jsonb; RETURN;
 END IF;

 INSERT INTO sophia.creative_flow_live_resource_selections(project_id,owner_id,resource_id,membership_revision,revision)
 VALUES(p_project,actor,selected,member_rev,coalesce(current_selection.revision,0)+1)
 ON CONFLICT (project_id,owner_id) DO UPDATE SET
  resource_id=excluded.resource_id,membership_revision=excluded.membership_revision,revision=excluded.revision;
 RETURN QUERY SELECT 'changed',sophia.read_creative_flow_live_resource_selection(p_project);
END $$;

-- This runs inside the existing claim transaction. An outdated selection cannot pass the original reserve path.
-- Reflect a definite pre-send denial on the saved reply without changing a claimed or ambiguous reply.
CREATE FUNCTION sophia.creative_flow_live_work_transition() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE conversation uuid;
BEGIN
 IF NEW.state='claimed' THEN
  IF NOT EXISTS (SELECT 1 FROM sophia.creative_flow_live_resource_selections s
   JOIN sophia.project_members m ON (m.project_id,m.actor_id,m.revision)=(s.project_id,s.owner_id,s.membership_revision)
   WHERE (s.project_id,s.owner_id,s.resource_id)=(OLD.project_id,OLD.actor_id,OLD.resource_id) AND m.active
    AND m.role IN ('admin','editor') AND OLD.live_selection_revision=m.revision::text||':'||s.revision::text)
  THEN RAISE EXCEPTION 'Stale live Work selection' USING ERRCODE='42501'; END IF;
 ELSE
  UPDATE sophia.conversation_replies SET state='blocked',reason='grant_disabled',settled_at=clock_timestamp()
   WHERE (project_id,id,asked_by)=(OLD.project_id,OLD.reply_id,OLD.actor_id) AND state='running'
   RETURNING conversation_id INTO conversation;
  IF FOUND THEN PERFORM sophia.conversation_moved(OLD.project_id,conversation,'conversation.reply_blocked',false); END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER creative_flow_live_work_transition AFTER UPDATE OF state ON sophia.creative_flow_operations
 FOR EACH ROW WHEN (OLD.live_selection_revision IS NOT NULL AND OLD.state='queued' AND NEW.state IN ('claimed','denied'))
 EXECUTE FUNCTION sophia.creative_flow_live_work_transition();

CREATE FUNCTION sophia.send_creative_flow_live_ask(
 p_conversation uuid,p_key text,p_text text,p_name text,p_resource uuid,p_revision text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE
 actor uuid:=sophia.actor_id(); c sophia.conversations;
 saved_message sophia.conversation_messages; saved_reply sophia.conversation_replies;
 r sophia.creative_flow_resources; reviewed record; body text; semantic jsonb; receipt jsonb; admission jsonb;
BEGIN
 IF actor IS NULL THEN RETURN '{"state":"denied","reason":"forbidden"}'::jsonb; END IF;
 c:=sophia.conversation_locked(p_conversation);
 PERFORM sophia.conversation_writer(c.project_id);
 IF c.state<>'open' OR NOT EXISTS(SELECT 1 FROM sophia.projects WHERE id=c.project_id AND archived_at IS NULL)
 THEN RETURN '{"state":"denied","reason":"forbidden"}'::jsonb; END IF;
 body:=sophia.conversation_text(p_text,4000);
 semantic:=jsonb_build_object('operation','send','subject','creative_flow_live_ask.v1','conversationId',c.id,
  'textSha256',sophia.conversation_digest(body),'askSophia',true,'resourceId',p_resource,'selectionRevision',p_revision);
 receipt:=sophia.conversation_prior(c.project_id,p_key,'send',semantic);
 IF receipt IS NOT NULL THEN RETURN receipt; END IF;

 SELECT * INTO r FROM sophia.creative_flow_resources WHERE (project_id,owner_id,id)=(c.project_id,actor,p_resource)
  AND NOT EXISTS(SELECT 1 FROM sophia.creative_flow_simulated_resources WHERE resource_id=p_resource) FOR UPDATE;
 IF NOT FOUND THEN RETURN '{"state":"denied","reason":"forbidden"}'::jsonb; END IF;
 IF NOT EXISTS(SELECT 1 FROM sophia.creative_flow_live_resource_selections s
   JOIN sophia.project_members m ON (m.project_id,m.actor_id,m.revision)=(s.project_id,s.owner_id,s.membership_revision)
   WHERE (s.project_id,s.owner_id,s.resource_id)=(c.project_id,actor,p_resource) AND m.active AND m.role IN ('admin','editor')
    AND p_revision=m.revision::text||':'||s.revision::text)
 THEN RETURN '{"state":"denied","reason":"stale_selection"}'::jsonb; END IF;
 PERFORM sophia.conversation_open(c.project_id);
 SELECT * INTO reviewed FROM sophia.creative_flow_live_ask_profile(r);
 IF reviewed.status IS DISTINCT FROM 'eligible' THEN RETURN '{"state":"denied","reason":"funding_unavailable"}'::jsonb; END IF;

 -- No ordinary conversation_ask call here. A private reply has no ordinary Work attempt, command or outbox.
 -- Roll back all provisional writes inside SQL on any funding denial, even for a caller other than the HTTP handler.
 BEGIN
  saved_message:=sophia.conversation_append(c.project_id,c.id,'member',actor,p_name,body,NULL);
  INSERT INTO sophia.conversation_replies(project_id,conversation_id,message_id,asked_by,cutoff_seq,state)
   VALUES(c.project_id,c.id,saved_message.id,actor,saved_message.seq,'running') RETURNING * INTO saved_reply;
  admission:=sophia.queue_creative_flow_live(c.project_id,p_key,jsonb_build_object(
   'scope','project','resourceId',r.id,'payerAccountId',r.account_id,'routeId','creative-flow-openai-responses-v1',
   'stage','ask','workId',saved_reply.id,'deadline',to_char(reviewed.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'modelMicros',reviewed.quote_micros,'toolMicros',0,'replyId',saved_reply.id,'draftDigest',semantic->>'textSha256',
   'grantLineage',reviewed.grant_lineage,'grantRevision',reviewed.grant_revision));
  IF admission->>'state' IS DISTINCT FROM 'queued' OR admission->>'operationId' IS NULL
  THEN RAISE EXCEPTION 'Live Work funding admission refused' USING ERRCODE='CF002'; END IF;
  UPDATE sophia.creative_flow_operations SET live_selection_revision=p_revision
   WHERE (project_id,id,reply_id)=(c.project_id,(admission->>'operationId')::uuid,saved_reply.id);
  IF NOT FOUND THEN RAISE EXCEPTION 'Live Work funding receipt mismatch' USING ERRCODE='55000'; END IF;
  receipt:=sophia.conversation_receipt(c.id,saved_message,saved_reply);
  INSERT INTO sophia.conversation_requests(project_id,actor_id,idempotency_key,operation,semantic_request,receipt,message_id)
   VALUES(c.project_id,actor,p_key,'send',semantic,receipt,saved_message.id);
  PERFORM sophia.conversation_moved(c.project_id,c.id,'conversation.message_recorded',false);
  RETURN receipt;
 EXCEPTION WHEN SQLSTATE 'CF002' THEN
  RETURN jsonb_build_object('state','denied','reason',coalesce(admission->>'reason','funding_unavailable'));
 END;
END $$;

REVOKE ALL ON FUNCTION sophia.creative_flow_live_ask_profile(sophia.creative_flow_resources),
 sophia.creative_flow_live_work_transition(),sophia.read_creative_flow_live_resource_selection(uuid),
 sophia.change_creative_flow_live_resource_selection(uuid,uuid,text,text),
 sophia.send_creative_flow_live_ask(uuid,text,text,text,uuid,text) FROM PUBLIC,sophia_api,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.read_creative_flow_live_resource_selection(uuid),
 sophia.change_creative_flow_live_resource_selection(uuid,uuid,text,text),
 sophia.send_creative_flow_live_ask(uuid,text,text,text,uuid,text) TO sophia_api;
COMMIT;
