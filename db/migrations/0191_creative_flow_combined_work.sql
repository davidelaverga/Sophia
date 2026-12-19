-- CF-04B. An operator may qualify the current simulated Work grant for exact Knowledge retrieval too.
-- A passage and ordinary Ask remain separate commands under the same current grant and selected resource.
BEGIN;

CREATE TABLE sophia.creative_flow_knowledge_terms (
 project_id uuid NOT NULL,
 lineage_id uuid NOT NULL,
 grant_revision bigint NOT NULL CHECK (grant_revision>0),
 PRIMARY KEY (project_id,lineage_id,grant_revision),
 FOREIGN KEY (project_id,lineage_id) REFERENCES sophia.conversation_grants(project_id,lineage_id)
);
ALTER TABLE sophia.creative_flow_knowledge_terms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.creative_flow_knowledge_terms FROM PUBLIC,sophia_api,sophia_worker;

ALTER TABLE sophia.conversation_source_bound_replies
 ADD COLUMN simulation_selection text,
 ADD COLUMN simulation_resource_id uuid REFERENCES sophia.creative_flow_simulated_resources(resource_id),
 ADD CHECK ((simulation_selection IS NULL)=(simulation_resource_id IS NULL)),
 ADD CHECK (simulation_selection IS NULL OR knowledge_only);
CREATE INDEX creative_flow_knowledge_meter ON sophia.conversation_source_bound_replies(project_id,grant_lineage)
 WHERE simulation_resource_id IS NOT NULL AND retrieval_count=1;

-- An exact selected passage is a counted local retrieval with zero provider charges. Include it in the same grant's
-- call limit, across revisions, alongside the normal reply ledger. Cash exposure remains in the normal ledger.
CREATE FUNCTION sophia.creative_flow_knowledge_reads(p_project uuid,p_lineage uuid) RETURNS bigint LANGUAGE sql STABLE
SET search_path=pg_catalog,sophia AS $$
 SELECT count(*) FROM sophia.conversation_source_bound_replies
 WHERE (project_id,grant_lineage)=(p_project,p_lineage) AND simulation_resource_id IS NOT NULL AND retrieval_count=1
$$;

CREATE OR REPLACE FUNCTION sophia.creative_flow_simulation_grant(r sophia.creative_flow_resources)
RETURNS sophia.conversation_grants LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT g.* FROM sophia.conversation_grants g JOIN sophia.conversation_grant_subjects s USING (project_id,lineage_id)
 WHERE g.project_id=r.project_id AND s.actor_id=r.owner_id AND g.current AND g.state='enabled' AND g.unit='usd'
   AND g.route_id='creative-flow-simulated-ask-v1' AND g.owner_resource_ref=r.id::text
   AND g.credential_ref='cf-sim:'||r.id::text AND g.max_calls_per_reply=1 AND g.execution='service'
   AND g.executor_artifact_digest=sophia.creative_flow_simulation_artifact() AND g.expires_at>clock_timestamp()
   AND g.spent_calls+g.reserved_calls+g.uncertain_calls+sophia.creative_flow_knowledge_reads(g.project_id,g.lineage_id)<g.total_call_cap
 FOR UPDATE OF g
$$;

-- Projection and settlement recheck the same resource/member epoch and explicit grant revision pinned at admission.
-- Account and receipt details remain private to the authority rows.
CREATE FUNCTION sophia.creative_flow_knowledge_binding_current(
 q sophia.conversation_replies,b sophia.conversation_source_bound_replies,g sophia.conversation_grants
) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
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
    AND sophia.creative_flow_simulated_status(r,a,statement_timestamp())='eligible'
    AND g.unit='usd' AND g.route_id='creative-flow-simulated-ask-v1' AND g.owner_resource_ref=r.id::text
    AND g.credential_ref='cf-sim:'||r.id::text AND g.max_calls_per_reply=1 AND g.execution='service'
    AND g.executor_artifact_digest=sophia.creative_flow_simulation_artifact()
 )
$$;

REVOKE ALL ON FUNCTION sophia.creative_flow_knowledge_reads(uuid,uuid),
 sophia.creative_flow_knowledge_binding_current(sophia.conversation_replies,sophia.conversation_source_bound_replies,sophia.conversation_grants)
 FROM PUBLIC;

CREATE FUNCTION sophia.prepare_knowledge_only_work(p_input uuid,p_selection text) RETURNS jsonb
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
  IF sophia.creative_flow_limit_denial(resource,pilot,1) IS NOT NULL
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
 IF p_selection IS NULL THEN
  UPDATE sophia.conversation_source_bound_replies SET knowledge_only=true,binding_id=g.lineage_id,
   grant_lineage=g.lineage_id,grant_revision=g.grant_revision WHERE project_id=r.project_id AND reply_id=r.id;
 END IF;
 RETURN jsonb_build_object('status','ready','mode','knowledge_only','projectId',r.project_id,'markdown',k.body,
  'knowledge',jsonb_build_object('projectId',r.project_id,'artifactId',k.artifact_id,'artifactVersionId',k.version_id,
   'locator',jsonb_build_object('block',k.passage_block,'word',k.passage_word,'count',k.passage_count)));
END $$;
REVOKE ALL ON FUNCTION sophia.prepare_knowledge_only_work(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.prepare_knowledge_only_work(uuid,text) TO sophia_api;

CREATE OR REPLACE FUNCTION sophia.prepare_knowledge_only_work(p_input uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT sophia.prepare_knowledge_only_work(p_input,NULL::text)
$$;

CREATE OR REPLACE FUNCTION sophia.source_bound_work_eligible(r sophia.conversation_replies,
 b sophia.conversation_source_bound_replies) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.conversation_grants g
   JOIN sophia.conversations c ON c.project_id=g.project_id AND c.id=r.conversation_id
   JOIN sophia.conversation_messages m ON m.project_id=c.project_id AND m.id=r.message_id
   JOIN sophia.project_members member ON member.project_id=c.project_id AND member.actor_id=r.asked_by
   JOIN sophia.conversation_grant_subjects subject
     ON subject.project_id=g.project_id AND subject.lineage_id=g.lineage_id AND subject.actor_id=r.asked_by
  WHERE g.project_id=r.project_id AND g.lineage_id=b.grant_lineage AND g.grant_revision=b.grant_revision AND g.current
    AND g.state='enabled' AND g.expires_at>statement_timestamp() AND member.active AND member.role IN ('editor','admin')
    AND c.state='open' AND m.withdrawn_at IS NULL
    AND CASE WHEN b.knowledge_only THEN g.lineage_id=b.binding_id
      AND EXISTS(SELECT 1 FROM sophia.conversation_settings s WHERE s.project_id=r.project_id AND s.state='enabled')
      AND CASE WHEN b.simulation_selection IS NULL THEN g.route_id='local-synthetic-knowledge-work'
        ELSE sophia.creative_flow_knowledge_binding_current(r,b,g) END
    ELSE EXISTS(
      SELECT 1 FROM sophia.work_source_repository_bindings f
       WHERE f.project_id=r.project_id AND f.active AND f.binding_id=b.binding_id
        AND f.provider=b.github_provider AND g.route_id=f.route_id
        AND (b.receipts IS NULL OR (f.repository_id=b.receipts#>>'{github,repositoryId}'
          AND f.commit_sha=b.receipts#>>'{github,commitSha}'
          AND (f.provider='synthetic_github_v1' OR sophia.source_bound_work_receipts(b,b.receipts))))
    ) END
 ) AND EXISTS(
  SELECT 1 FROM sophia.saved_conversation_input_addressing a JOIN sophia.artifact_versions v
    ON v.project_id=a.project_id AND v.id=a.artifact_version_id
   JOIN sophia.source_objects s ON s.project_id=v.project_id AND s.id=v.source_id
   JOIN sophia.source_texts t ON t.project_id=s.project_id AND t.source_id=s.id
  WHERE a.project_id=r.project_id AND a.input_id=b.input_id AND v.state IN ('stable','superseded')
   AND s.scope='project' AND s.eligible AND s.state='ready' AND split_part(lower(s.mime),';',1)='text/markdown'
   AND s.sha256=v.source_hash AND octet_length(t.body)=s.byte_length
   AND encode(sha256(convert_to(t.body,'UTF8')),'hex')=v.source_hash
 )
$$;
REVOKE ALL ON FUNCTION sophia.source_bound_work_eligible(sophia.conversation_replies,sophia.conversation_source_bound_replies) FROM PUBLIC;

COMMIT;
