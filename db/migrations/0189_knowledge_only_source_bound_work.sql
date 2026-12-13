-- A105. Explicit local Knowledge-only Work uses the existing sidecar and grant,
-- with an exact passage receipt and no GitHub connection or transport.
BEGIN;

ALTER TABLE sophia.conversation_source_bound_replies
 ADD COLUMN knowledge_only boolean NOT NULL DEFAULT false;

CREATE FUNCTION sophia.prepare_knowledge_only_work(p_input uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE r sophia.conversation_replies; g sophia.conversation_grants; k record;
BEGIN
 SELECT x.* INTO r FROM sophia.conversation_source_bound_replies b JOIN sophia.conversation_replies x
  ON x.project_id=b.project_id AND x.id=b.reply_id
  WHERE b.input_id=p_input AND x.asked_by=sophia.actor_id() AND x.state='pending';
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=r.project_id FOR UPDATE;
 PERFORM sophia.conversation_writer(r.project_id);
 SELECT * INTO g FROM sophia.conversation_grants
  WHERE project_id=r.project_id AND current AND route_id='local-synthetic-knowledge-work' FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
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
 UPDATE sophia.conversation_source_bound_replies SET knowledge_only=true,binding_id=g.lineage_id,
  grant_lineage=g.lineage_id,grant_revision=g.grant_revision WHERE project_id=r.project_id AND reply_id=r.id;
 RETURN jsonb_build_object('status','ready','mode','knowledge_only','projectId',r.project_id,'markdown',k.body,
  'knowledge',jsonb_build_object('projectId',r.project_id,'artifactId',k.artifact_id,'artifactVersionId',k.version_id,
   'locator',jsonb_build_object('block',k.passage_block,'word',k.passage_word,'count',k.passage_count)));
END $$;
REVOKE ALL ON FUNCTION sophia.prepare_knowledge_only_work(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.prepare_knowledge_only_work(uuid) TO sophia_api;

-- Keep the existing provider validators intact. Knowledge-only evidence is the precise admitted reference.
CREATE OR REPLACE FUNCTION sophia.source_bound_work_receipts(b sophia.conversation_source_bound_replies,p jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT CASE WHEN b.knowledge_only THEN EXISTS(
  SELECT 1 FROM sophia.saved_conversation_input_addressing a JOIN sophia.artifact_versions v
   ON v.project_id=a.project_id AND v.id=a.artifact_version_id
  WHERE a.project_id=b.project_id AND a.input_id=b.input_id AND a.passage_version=1
    AND p=jsonb_build_object('version',1,
      'knowledge',jsonb_build_object('projectId',b.project_id,'artifactId',v.artifact_id,'artifactVersionId',v.id,
       'locator',jsonb_build_object('block',a.passage_block,'word',a.passage_word,'count',a.passage_count)))
 ) ELSE EXISTS(
   SELECT 1 FROM sophia.saved_conversation_input_addressing a JOIN sophia.artifact_versions v
     ON v.project_id=a.project_id AND v.id=a.artifact_version_id
    JOIN sophia.work_source_repository_bindings f
      ON f.project_id=a.project_id AND f.binding_id=b.binding_id AND f.provider=b.github_provider
    WHERE a.project_id=b.project_id AND a.input_id=b.input_id AND f.active AND f.mode IN ('normal','instruction')
     AND p#>>'{github,fetchedAt}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
     AND pg_input_is_valid(p#>>'{github,fetchedAt}','timestamp with time zone')
     AND p=jsonb_build_object('version',1,
      'knowledge',jsonb_build_object('projectId',b.project_id,'artifactId',v.artifact_id,'artifactVersionId',v.id,
        'locator',jsonb_build_object('block',a.passage_block,'word',a.passage_word,'count',a.passage_count)),
      'github',jsonb_build_object('repositoryId',f.repository_id,'commitSha',f.commit_sha,'path',f.path,
        'startLine',f.start_line,'endLine',f.end_line,'fetchedAt',p#>>'{github,fetchedAt}','provider',f.provider,
        'permalink','https://github.com/'||f.repository||'/blob/'||f.commit_sha||'/'||f.path||
          '#L'||f.start_line||CASE WHEN f.start_line<>f.end_line THEN '-L'||f.end_line ELSE '' END)
        || CASE WHEN f.provider<>'synthetic_github_v1' THEN
             jsonb_build_object('connectionId',f.binding_id,'blobSha',f.blob_sha,'httpStatus',200)
           ELSE '{}'::jsonb END)
  ) END
$$;
REVOKE ALL ON FUNCTION sophia.source_bound_work_receipts(sophia.conversation_source_bound_replies,jsonb) FROM PUBLIC;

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
    AND CASE WHEN b.knowledge_only THEN g.lineage_id=b.binding_id AND g.route_id='local-synthetic-knowledge-work'
      AND EXISTS(SELECT 1 FROM sophia.conversation_settings s WHERE s.project_id=r.project_id AND s.state='enabled')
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

CREATE OR REPLACE FUNCTION sophia.finish_source_bound_work(p_input uuid,p_outcome text,p_body text,p_receipts jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE r sophia.conversation_replies; b sophia.conversation_source_bound_replies; m sophia.conversation_messages;
BEGIN
 SELECT x.* INTO r FROM sophia.conversation_source_bound_replies suffix JOIN sophia.conversation_replies x
  ON x.project_id=suffix.project_id AND x.id=suffix.reply_id
  WHERE suffix.input_id=p_input AND x.asked_by=sophia.actor_id();
 IF NOT FOUND THEN RAISE EXCEPTION 'Work reply unavailable' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=r.project_id FOR UPDATE;
 PERFORM sophia.conversation_writer(r.project_id);
 SELECT * INTO r FROM sophia.conversation_replies WHERE project_id=r.project_id AND id=r.id FOR UPDATE;
 IF r.state<>'pending' THEN RETURN; END IF;
 SELECT * INTO b FROM sophia.conversation_source_bound_replies WHERE project_id=r.project_id AND reply_id=r.id;
 IF p_outcome='answered' THEN
  b.receipts:=p_receipts;
  IF p_body IS NULL OR jsonb_typeof(p_receipts) IS DISTINCT FROM 'object' THEN
   RAISE EXCEPTION 'Missing Work evidence' USING ERRCODE='22023'; END IF;
  IF b.retrieval_count<>1 OR NOT sophia.source_bound_work_eligible(r,b) THEN p_outcome:='denied';
  ELSIF NOT sophia.source_bound_work_receipts(b,p_receipts) THEN
   RAISE EXCEPTION 'Invalid Work evidence coordinates' USING ERRCODE='22023';
  END IF;
 END IF;
 IF p_outcome='answered' THEN
  m:=sophia.conversation_append(r.project_id,r.conversation_id,'sophia',NULL,NULL,'Source-bound Work reply.',r.id);
  UPDATE sophia.conversation_source_bound_replies SET body=p_body,receipts=p_receipts
   WHERE project_id=r.project_id AND reply_id=r.id;
  UPDATE sophia.conversation_replies SET state='answered',answer_id=m.id,settled_at=clock_timestamp()
   WHERE project_id=r.project_id AND id=r.id;
  PERFORM sophia.conversation_moved(r.project_id,r.conversation_id,'conversation.message_recorded',false);
 ELSIF p_outcome IN ('denied','source_unavailable','source_changed','retryable','insufficient_evidence') THEN
  UPDATE sophia.conversation_replies SET state=CASE WHEN p_outcome='retryable' THEN 'failed' ELSE 'blocked' END,
   reason=p_outcome,settled_at=clock_timestamp() WHERE project_id=r.project_id AND id=r.id;
  PERFORM sophia.conversation_moved(r.project_id,r.conversation_id,'conversation.message_recorded',false);
 ELSE RAISE EXCEPTION 'Invalid Work outcome' USING ERRCODE='22023';
 END IF;
END $$;
REVOKE ALL ON FUNCTION sophia.finish_source_bound_work(uuid,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.finish_source_bound_work(uuid,text,text,jsonb) TO sophia_api;

COMMIT;
