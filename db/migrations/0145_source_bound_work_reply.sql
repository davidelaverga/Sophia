-- Local synthetic Work answers reuse the addressed writer, reply and message identities.
-- The old message body carries a neutral marker. Legacy readers and native context never obtain the derived text.
BEGIN;

CREATE TABLE sophia.synthetic_work_repositories (
 project_id uuid PRIMARY KEY REFERENCES sophia.projects(id),
 binding_id uuid NOT NULL DEFAULT gen_random_uuid(),
 repository_id text NOT NULL CHECK(repository_id ~ '^[1-9][0-9]{0,19}$'),
 commit_sha text NOT NULL CHECK(commit_sha ~ '^[0-9a-f]{40}$'),
 active boolean NOT NULL DEFAULT true,
 mode text NOT NULL CHECK(mode IN ('normal','instruction','provider_denied','timeout','rate_limited','no_supporting_lines'))
);
ALTER TABLE sophia.synthetic_work_repositories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.synthetic_work_repositories FROM PUBLIC;

ALTER TABLE sophia.saved_conversation_input_addressing
 ADD COLUMN passage_version smallint,
 ADD COLUMN passage_block smallint,
 ADD COLUMN passage_word integer,
 ADD COLUMN passage_count smallint,
 ADD CHECK ((passage_version IS NULL AND passage_block IS NULL AND passage_word IS NULL AND passage_count IS NULL)
 OR (artifact_version_id IS NOT NULL AND passage_version IS NOT NULL AND passage_version=1
     AND passage_block IS NOT NULL AND passage_block BETWEEN 0 AND 9999
     AND passage_word IS NOT NULL AND passage_word BETWEEN 0 AND 99999
     AND passage_count IS NOT NULL AND passage_count BETWEEN 1 AND 60));

CREATE TABLE sophia.conversation_source_bound_replies (
 project_id uuid NOT NULL,
 input_id uuid NOT NULL,
 reply_id uuid NOT NULL,
 binding_id uuid,
 grant_lineage uuid,
 grant_revision bigint,
 retrieval_count smallint NOT NULL DEFAULT 0 CHECK(retrieval_count IN (0,1)),
 body text CHECK(length(body) BETWEEN 1 AND 16000),
 receipts jsonb,
 PRIMARY KEY (project_id,reply_id),
 UNIQUE (input_id),
 FOREIGN KEY (project_id,input_id) REFERENCES sophia.saved_conversation_input_addressing(project_id,input_id),
 FOREIGN KEY (project_id,reply_id) REFERENCES sophia.conversation_replies(project_id,id),
 CHECK((body IS NULL)=(receipts IS NULL)),
 CHECK(body IS NULL OR (binding_id IS NOT NULL AND grant_lineage IS NOT NULL AND grant_revision IS NOT NULL))
);
ALTER TABLE sophia.conversation_source_bound_replies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.conversation_source_bound_replies FROM PUBLIC;

CREATE FUNCTION sophia.work_knowledge_locator(p jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
DECLARE l jsonb:=p->'locator'; b integer; w integer; n integer;
BEGIN
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR jsonb_typeof(l) IS DISTINCT FROM 'object' THEN
  RAISE EXCEPTION 'Invalid passage locator' USING ERRCODE='22023'; END IF;
 IF (l->>'block') ~ '^[0-9]{1,4}$' AND (l->>'word') ~ '^[0-9]{1,5}$' AND (l->>'count') ~ '^[0-9]{1,2}$' THEN
  b:=(l->>'block')::integer; w:=(l->>'word')::integer; n:=(l->>'count')::integer;
 END IF;
 IF n IS NULL OR n NOT BETWEEN 1 AND 60 OR l<>jsonb_build_object('block',b,'word',w,'count',n)
    OR p->'version' IS DISTINCT FROM '1'::jsonb
    OR (p->>'artifactId') IS NULL OR (p->>'artifactVersionId') IS NULL
    OR p<>jsonb_build_object('version',1,'artifactId',(p->>'artifactId')::uuid,
            'artifactVersionId',(p->>'artifactVersionId')::uuid,'locator',l) THEN
  RAISE EXCEPTION 'Invalid passage locator' USING ERRCODE='22023'; END IF;
 RETURN l;
END $$;
REVOKE ALL ON FUNCTION sophia.work_knowledge_locator(jsonb) FROM PUBLIC;

CREATE FUNCTION sophia.conversation_input_addressing_record(p_project uuid, p_input uuid, p_mentions uuid[],
 p_target uuid, p_target_seq bigint, p_target_author text, p_target_actor uuid, p_artifact_version uuid, p_locator jsonb) RETURNS void LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE i sophia.saved_conversation_inputs;
BEGIN
 SELECT * INTO i FROM sophia.saved_conversation_inputs
  WHERE project_id=p_project AND id=p_input AND actor_id=sophia.actor_id();
 IF NOT FOUND THEN RAISE EXCEPTION 'Input context unavailable' USING ERRCODE='55000'; END IF;
 INSERT INTO sophia.saved_conversation_input_addressing(project_id,input_id,conversation_id,addressing_version,
  structured_mentions,reply_target,reply_target_seq,reply_target_author,reply_target_actor_id,conversation_revision,erasure_revision,artifact_version_id,passage_version,passage_block,passage_word,passage_count)
 VALUES(i.project_id,i.id,i.conversation_id,1,p_mentions,p_target,p_target_seq,p_target_author,p_target_actor,
  i.conversation_revision,i.erasure_revision,p_artifact_version,CASE WHEN p_locator IS NOT NULL THEN 1 END,
  (p_locator->>'block')::smallint,(p_locator->>'word')::integer,(p_locator->>'count')::smallint);
END $$;
REVOKE ALL ON FUNCTION sophia.conversation_input_addressing_record(uuid,uuid,uuid[],uuid,bigint,text,uuid,uuid,jsonb) FROM PUBLIC;
CREATE OR REPLACE FUNCTION sophia.conversation_input_addressing_record(p_project uuid,p_input uuid,p_mentions uuid[],
 p_target uuid,p_target_seq bigint,p_target_author text,p_target_actor uuid,p_artifact_version uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT sophia.conversation_input_addressing_record(p_project,p_input,p_mentions,p_target,p_target_seq,
  p_target_author,p_target_actor,p_artifact_version,NULL::jsonb)
$$;

CREATE FUNCTION sophia.send_conversation_addressed_input(p_conversation uuid, p_key text, p_contract text, p_text text,
 p_name text, p_mentions jsonb, p_reply_target uuid, p_artifact_version uuid, p_knowledge jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE a uuid:=sophia.actor_id(); c sophia.conversations; body text; semantic jsonb; prior jsonb; recipients uuid[];
 target_seq bigint; target_author text; target_actor uuid; m sophia.conversation_messages; out jsonb; l jsonb; v uuid; r uuid;
BEGIN
 IF a IS NULL THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 c:=sophia.conversation_locked(p_conversation);
 PERFORM sophia.conversation_writer(c.project_id);
 PERFORM sophia.conversation_input_contract(p_contract);
 body:=sophia.conversation_text(p_text,4000);
 recipients:=sophia.conversation_input_addressing_mentions(p_mentions);
 semantic:=jsonb_build_object('operation','send','conversationId',c.id,'interactionContract','automatic_v1','contractVersion',1,
  'textSha256',sophia.conversation_digest(body),'addressingVersion',1,'mentions',to_jsonb(recipients),
  'replyToMessageId',p_reply_target);
 IF p_artifact_version IS NOT NULL THEN
  semantic:=semantic||jsonb_build_object('artifactVersionId',p_artifact_version);
 END IF;
 IF p_knowledge IS NOT NULL THEN
  IF p_artifact_version IS NOT NULL THEN RAISE EXCEPTION 'Conflicting artifact references' USING ERRCODE='22023'; END IF;
  l:=sophia.work_knowledge_locator(p_knowledge);
  v:=(p_knowledge->>'artifactVersionId')::uuid;
  semantic:=semantic||jsonb_build_object('knowledgePassage',p_knowledge);
 END IF;
 prior:=sophia.conversation_prior(c.project_id,p_key,'send',semantic);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 IF current_setting('sophia.addressed_input_replay',true)='on' THEN
  RAISE EXCEPTION 'Addressed input replay has no prior receipt' USING ERRCODE='55000';
 END IF;
 PERFORM sophia.conversation_open(c.project_id);
 IF c.state<>'open' THEN RAISE EXCEPTION 'Conversation not found' USING ERRCODE='22023'; END IF;
 IF p_artifact_version IS NOT NULL THEN
  PERFORM sophia.require_conversation_artifact_version(c.project_id,p_artifact_version);
 END IF;
 IF v IS NOT NULL THEN
  PERFORM sophia.require_conversation_artifact_version(c.project_id,v);
  IF NOT EXISTS(SELECT 1 FROM sophia.artifact_versions x JOIN sophia.artifacts f
    ON f.project_id=x.project_id AND f.id=x.artifact_id
    WHERE x.project_id=c.project_id AND x.id=v AND x.artifact_id=(p_knowledge->>'artifactId')::uuid AND f.format='markdown')
  THEN RAISE EXCEPTION 'Artifact version not found' USING ERRCODE='22023'; END IF;
 END IF;
 PERFORM sophia.mentions_allowed(c.project_id,'{}'::uuid[],recipients,true);
 IF p_reply_target IS NOT NULL THEN
  SELECT t.seq,t.author,t.actor_id INTO target_seq,target_author,target_actor FROM sophia.conversation_messages t
   WHERE t.project_id=c.project_id AND t.conversation_id=c.id AND t.id=p_reply_target AND t.withdrawn_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reply target not found' USING ERRCODE='22023'; END IF;
 END IF;
 m:=sophia.conversation_append(c.project_id,c.id,'member',a,p_name,body,NULL);
 out:=sophia.conversation_input_record(c.project_id,p_key,'send',semantic,m,'conversation.message_recorded');
 PERFORM sophia.conversation_input_addressing_record(c.project_id,(out->>'inputId')::uuid,recipients,
  p_reply_target,target_seq,target_author,target_actor,coalesce(v,p_artifact_version),l);
 IF l IS NOT NULL THEN
  INSERT INTO sophia.conversation_replies(project_id,conversation_id,message_id,asked_by,cutoff_seq,state)
  VALUES(c.project_id,c.id,m.id,a,m.seq,'pending') RETURNING id INTO r;
  INSERT INTO sophia.conversation_source_bound_replies(project_id,input_id,reply_id)
  VALUES(c.project_id,(out->>'inputId')::uuid,r);
 END IF;
 RETURN out;
END $$;
REVOKE ALL ON FUNCTION sophia.send_conversation_addressed_input(uuid,text,text,text,text,jsonb,uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.send_conversation_addressed_input(uuid,text,text,text,text,jsonb,uuid,uuid,jsonb) TO sophia_api;

CREATE OR REPLACE FUNCTION sophia.send_conversation_addressed_input(p_conversation uuid,p_key text,p_contract text,
 p_text text,p_name text,p_mentions jsonb,p_reply_target uuid,p_artifact_version uuid) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT sophia.send_conversation_addressed_input(p_conversation,p_key,p_contract,p_text,p_name,p_mentions,
  p_reply_target,p_artifact_version,NULL::jsonb)
$$;

-- Only the addressed sender can prepare a pending reply. The project is locked by the writer; prepare also locks the
-- binding, grant and bytes it uses until settlement. The current grant gates this unmetered path without reserving it.
CREATE FUNCTION sophia.prepare_source_bound_work(p_input uuid,p_repo text,p_sha text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE r sophia.conversation_replies; f sophia.synthetic_work_repositories; g sophia.conversation_grants; k record;
BEGIN
 SELECT x.* INTO r FROM sophia.conversation_source_bound_replies b JOIN sophia.conversation_replies x
  ON x.project_id=b.project_id AND x.id=b.reply_id
  WHERE b.input_id=p_input AND x.asked_by=sophia.actor_id() AND x.state='pending';
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=r.project_id FOR UPDATE;
 PERFORM sophia.conversation_writer(r.project_id);
 SELECT * INTO f FROM sophia.synthetic_work_repositories WHERE project_id=r.project_id FOR SHARE;
 SELECT * INTO g FROM sophia.conversation_grants WHERE project_id=r.project_id AND current FOR SHARE;
 IF (f.active AND f.repository_id=p_repo AND f.commit_sha=p_sha AND g.route_id='local-synthetic-work' AND g.state='enabled' AND g.expires_at>clock_timestamp()
  AND g.spent_calls+g.reserved_calls+g.uncertain_calls<g.total_call_cap
  AND EXISTS(SELECT 1 FROM sophia.conversation_settings s WHERE s.project_id=r.project_id AND s.state='enabled')
  AND EXISTS(SELECT 1 FROM sophia.conversation_grant_subjects s WHERE s.project_id=r.project_id
        AND s.lineage_id=g.lineage_id AND s.actor_id=r.asked_by)) IS NOT TRUE THEN
  RETURN jsonb_build_object('status','denied'); END IF;
 IF (SELECT count(*) FROM sophia.conversation_replies x WHERE x.project_id=r.project_id
  AND x.id<>r.id AND x.state IN ('pending','running','outcome_unknown'))>=2 THEN
  RETURN jsonb_build_object('status','retryable'); END IF;
 SELECT v.id AS version_id,v.artifact_id,v.source_hash,v.source_id,t.body,s.byte_length,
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
 UPDATE sophia.conversation_source_bound_replies SET binding_id=f.binding_id,grant_lineage=g.lineage_id,
  grant_revision=g.grant_revision WHERE project_id=r.project_id AND reply_id=r.id;
 RETURN jsonb_build_object('status','ready','mode',f.mode,'projectId',r.project_id,'markdown',k.body,
  'knowledge',jsonb_build_object('projectId',r.project_id,'artifactId',k.artifact_id,'artifactVersionId',k.version_id,
   'locator',jsonb_build_object('block',k.passage_block,'word',k.passage_word,'count',k.passage_count)));
END $$;
REVOKE ALL ON FUNCTION sophia.prepare_source_bound_work(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.prepare_source_bound_work(uuid,text,text) TO sophia_api;

-- Current scope for a settled source. It also checks the asking member's grant and exact bytes when another member
-- reads. An older reader sees only the neutral message and never receives the sidecar.
CREATE FUNCTION sophia.source_bound_work_eligible(r sophia.conversation_replies,
 b sophia.conversation_source_bound_replies) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.synthetic_work_repositories f JOIN sophia.conversation_grants g ON g.project_id=f.project_id
   JOIN sophia.conversations c ON c.project_id=f.project_id AND c.id=r.conversation_id
   JOIN sophia.conversation_messages m ON m.project_id=c.project_id AND m.id=r.message_id
   JOIN sophia.project_members member ON member.project_id=c.project_id AND member.actor_id=r.asked_by
   JOIN sophia.conversation_grant_subjects subject
     ON subject.project_id=g.project_id AND subject.lineage_id=g.lineage_id AND subject.actor_id=r.asked_by
  WHERE f.project_id=r.project_id AND f.active AND f.binding_id=b.binding_id
    AND g.lineage_id=b.grant_lineage AND g.grant_revision=b.grant_revision AND g.current
    AND g.state='enabled' AND g.expires_at>statement_timestamp() AND member.active AND member.role IN ('editor','admin')
    AND c.state='open' AND m.withdrawn_at IS NULL
    AND (b.receipts IS NULL OR (f.repository_id=b.receipts#>>'{github,repositoryId}'
      AND f.commit_sha=b.receipts#>>'{github,commitSha}'))
 ) AND EXISTS(
  SELECT 1 FROM sophia.saved_conversation_input_addressing a JOIN sophia.artifact_versions v
    ON v.project_id=a.project_id AND v.id=a.artifact_version_id
   JOIN sophia.source_objects s ON s.project_id=v.project_id AND s.id=v.source_id
   JOIN sophia.source_texts t ON t.project_id=s.project_id AND t.source_id=s.id
  WHERE a.project_id=r.project_id AND a.input_id=b.input_id AND v.state IN ('stable','superseded')
   AND s.scope='project' AND s.eligible AND s.state='ready' AND split_part(lower(s.mime),';',1)='text/markdown' AND s.sha256=v.source_hash
   AND octet_length(t.body)=s.byte_length AND encode(sha256(convert_to(t.body,'UTF8')),'hex')=v.source_hash
 )
$$;
REVOKE ALL ON FUNCTION sophia.source_bound_work_eligible(sophia.conversation_replies,sophia.conversation_source_bound_replies) FROM PUBLIC;

CREATE FUNCTION sophia.mark_source_bound_read(p_input uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
BEGIN
 UPDATE sophia.conversation_source_bound_replies b SET retrieval_count=1 FROM sophia.conversation_replies r
 WHERE b.input_id=p_input AND b.project_id=r.project_id AND b.reply_id=r.id AND r.asked_by=sophia.actor_id()
   AND b.retrieval_count=0 AND r.state='pending' AND sophia.source_bound_work_eligible(r,b);
 IF NOT FOUND THEN RAISE EXCEPTION 'Work source read unavailable' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION sophia.mark_source_bound_read(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.mark_source_bound_read(uuid) TO sophia_api;

-- Validate binding-specific coordinates at the same boundary that publishes the answer.
CREATE FUNCTION sophia.source_bound_work_receipts(b sophia.conversation_source_bound_replies,p jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.saved_conversation_input_addressing a JOIN sophia.artifact_versions v
    ON v.project_id=a.project_id AND v.id=a.artifact_version_id
   JOIN sophia.synthetic_work_repositories f ON f.project_id=a.project_id AND f.binding_id=b.binding_id
   CROSS JOIN LATERAL (SELECT CASE WHEN f.mode='instruction' THEN 6 ELSE 5 END AS final_line) bounds
   WHERE a.project_id=b.project_id AND a.input_id=b.input_id AND f.mode IN ('normal','instruction')
    AND p#>>'{github,fetchedAt}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
    AND pg_input_is_valid(p#>>'{github,fetchedAt}','timestamp with time zone')
    AND p=jsonb_build_object('version',1,
     'knowledge',jsonb_build_object('projectId',b.project_id,'artifactId',v.artifact_id,'artifactVersionId',v.id,
       'locator',jsonb_build_object('block',a.passage_block,'word',a.passage_word,'count',a.passage_count)),
     'github',jsonb_build_object('repositoryId',f.repository_id,'commitSha',f.commit_sha,'path','src/report-flow.ts',
       'startLine',2,'endLine',bounds.final_line,'fetchedAt',p#>>'{github,fetchedAt}','provider','synthetic_github_v1',
       'permalink','https://github.com/sophia-fixtures/render-flow/blob/'||f.commit_sha||'/src/report-flow.ts#L2-L'||bounds.final_line))
 )
$$;
REVOKE ALL ON FUNCTION sophia.source_bound_work_receipts(sophia.conversation_source_bound_replies,jsonb) FROM PUBLIC;

CREATE FUNCTION sophia.finish_source_bound_work(p_input uuid,p_outcome text,p_body text,p_receipts jsonb) RETURNS void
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
 ELSIF p_outcome IN ('denied','source_unavailable','source_changed','retryable') THEN
  UPDATE sophia.conversation_replies SET state=CASE WHEN p_outcome='retryable' THEN 'failed' ELSE 'blocked' END,
   reason=p_outcome,settled_at=clock_timestamp() WHERE project_id=r.project_id AND id=r.id;
  PERFORM sophia.conversation_moved(r.project_id,r.conversation_id,'conversation.message_recorded',false);
 ELSE RAISE EXCEPTION 'Invalid Work outcome' USING ERRCODE='22023';
 END IF;
END $$;
REVOKE ALL ON FUNCTION sophia.finish_source_bound_work(uuid,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.finish_source_bound_work(uuid,text,text,jsonb) TO sophia_api;

CREATE FUNCTION sophia.read_source_bound_work(p_project uuid,p_reply uuid)
RETURNS TABLE(body text,receipts jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT CASE WHEN e.visible THEN b.body END,CASE WHEN e.visible THEN b.receipts END
 FROM sophia.conversation_source_bound_replies b JOIN sophia.conversation_replies r
   ON r.project_id=b.project_id AND r.id=b.reply_id
 CROSS JOIN LATERAL (SELECT b.body IS NOT NULL AND sophia.can_edit(p_project)
  AND EXISTS(SELECT 1 FROM sophia.conversation_grant_subjects reader
   WHERE reader.project_id=p_project AND reader.lineage_id=b.grant_lineage AND reader.actor_id=sophia.actor_id())
  AND sophia.source_bound_work_eligible(r,b) AS visible OFFSET 0) e
 WHERE b.project_id=p_project AND b.reply_id=p_reply AND sophia.is_member(p_project)
$$;
REVOKE ALL ON FUNCTION sophia.read_source_bound_work(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_source_bound_work(uuid,uuid) TO sophia_api;

-- The existing withdrawal/erase cascade marks the message. Drop its protected content in that same transaction.
CREATE FUNCTION sophia.scrub_source_bound_work() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
BEGIN
 UPDATE sophia.conversation_source_bound_replies SET body=NULL,receipts=NULL
 WHERE project_id=NEW.project_id AND reply_id=NEW.reply_id;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION sophia.scrub_source_bound_work() FROM PUBLIC;
CREATE TRIGGER scrub_source_bound_work AFTER UPDATE OF body ON sophia.conversation_messages FOR EACH ROW
 WHEN (OLD.body IS NOT NULL AND NEW.body IS NULL AND NEW.reply_id IS NOT NULL)
 EXECUTE FUNCTION sophia.scrub_source_bound_work();

COMMIT;
