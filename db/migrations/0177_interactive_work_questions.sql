-- A96. A producing resource's evidence grant and a shared Work reply grant are separate.
BEGIN;

CREATE TABLE sophia.interactive_work_egress (
 project_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), actor_id uuid NOT NULL,
 conversation_id uuid NOT NULL, audience_revision bigint NOT NULL CHECK(audience_revision>=0),
 session_id uuid NOT NULL, viewed_version_id uuid NOT NULL,
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$'),
 original_run_id uuid NOT NULL, related_run_id uuid, share_feedback_reference boolean NOT NULL DEFAULT false,
 grant_lineage uuid NOT NULL, grant_revision bigint NOT NULL CHECK(grant_revision>0),
 runtime_id uuid NOT NULL, route_id text NOT NULL, owner_resource_ref text NOT NULL,
 approval_ref text NOT NULL CHECK(length(btrim(approval_ref)) BETWEEN 1 AND 300),
 expires_at timestamptz NOT NULL CHECK(expires_at<'infinity'), revoked_at timestamptz,
 PRIMARY KEY(project_id,id), UNIQUE(project_id,approval_ref),
 CHECK(related_run_id IS NULL OR related_run_id<>original_run_id),
 CHECK(NOT share_feedback_reference OR related_run_id IS NOT NULL),
 FOREIGN KEY(project_id,conversation_id) REFERENCES sophia.conversations(project_id,id),
 FOREIGN KEY(project_id,session_id,viewed_version_id) REFERENCES sophia.managed_explore_versions(project_id,session_id,id),
 FOREIGN KEY(project_id,original_run_id) REFERENCES sophia.native_interactive_runs(project_id,id),
 FOREIGN KEY(project_id,related_run_id) REFERENCES sophia.native_interactive_revisions(project_id,run_id),
 FOREIGN KEY(project_id,grant_lineage) REFERENCES sophia.conversation_grants(project_id,lineage_id),
 FOREIGN KEY(project_id,runtime_id) REFERENCES sophia.runtime_instances(project_id,id)
);
CREATE INDEX interactive_work_egress_address ON sophia.interactive_work_egress
 (project_id,actor_id,conversation_id,session_id,viewed_version_id);

CREATE TABLE sophia.interactive_work_questions (
 project_id uuid NOT NULL, reply_id uuid NOT NULL, egress_id uuid NOT NULL,
 passage_message_id uuid, passage_source_id uuid,
 snapshot jsonb, observed_at timestamptz,
 PRIMARY KEY(project_id,reply_id),
 CHECK((passage_message_id IS NULL)=(passage_source_id IS NULL)),
 CHECK((snapshot IS NULL)=(observed_at IS NULL)),
 FOREIGN KEY(project_id,reply_id) REFERENCES sophia.conversation_replies(project_id,id),
 FOREIGN KEY(project_id,egress_id) REFERENCES sophia.interactive_work_egress(project_id,id),
 FOREIGN KEY(project_id,passage_message_id) REFERENCES sophia.conversation_messages(project_id,id),
 FOREIGN KEY(project_id,passage_source_id) REFERENCES sophia.source_objects(project_id,id)
);
ALTER TABLE sophia.interactive_work_egress ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.interactive_work_questions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.interactive_work_egress,sophia.interactive_work_questions FROM PUBLIC;
ALTER TABLE sophia.conversation_reply_sources DROP CONSTRAINT conversation_reply_sources_kind_check,
 ADD CONSTRAINT conversation_reply_sources_kind_check CHECK(kind IN ('mission','constraint','pending','static_design','interactive_design'));
ALTER TABLE sophia.conversation_reply_contexts DROP CONSTRAINT conversation_reply_contexts_renderer_check,
 ADD CONSTRAINT conversation_reply_contexts_renderer_check
 CHECK(renderer IN ('sophia.conversation-context.v1','sophia.static-design-work-context.v1','sophia.interactive-work-context.v1'));

CREATE FUNCTION sophia.interactive_work_egress_immutable() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF to_jsonb(OLD)-'revoked_at'<>to_jsonb(NEW)-'revoked_at' OR OLD.revoked_at IS NOT NULL THEN
  RAISE EXCEPTION 'A Work prototype qualification can only be revoked' USING ERRCODE='55000'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER interactive_work_egress_terms BEFORE UPDATE ON sophia.interactive_work_egress
 FOR EACH ROW EXECUTE FUNCTION sophia.interactive_work_egress_immutable();

CREATE FUNCTION sophia.revoke_interactive_work_egress(p_project uuid,p_egress uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 UPDATE sophia.interactive_work_egress SET revoked_at=clock_timestamp()
 WHERE (project_id,id)=(p_project,p_egress) AND revoked_at IS NULL;
END $$;

-- Existing Work budget, route and native resource only. This is a separate qualification to share in the named thread.
CREATE FUNCTION sophia.interactive_work_egress_current(e sophia.interactive_work_egress) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT e.id IS NOT NULL AND e.revoked_at IS NULL AND e.expires_at>statement_timestamp()
 AND EXISTS(SELECT 1 FROM sophia.conversations c JOIN sophia.projects p ON p.id=c.project_id
  JOIN sophia.project_members m ON (m.project_id,m.actor_id)=(c.project_id,e.actor_id)
  JOIN sophia.conversation_settings s ON s.project_id=c.project_id
  WHERE (c.project_id,c.id)=(e.project_id,e.conversation_id) AND c.state='open' AND c.title IS NOT NULL
   AND p.archived_at IS NULL AND p.audience_revision=e.audience_revision
   AND m.active AND m.role IN ('editor','admin') AND s.state='enabled')
 AND EXISTS(SELECT 1 FROM sophia.conversation_grants g
  JOIN sophia.conversation_grant_subjects s USING(project_id,lineage_id)
  JOIN sophia.runtime_instances rt ON (rt.project_id,rt.id)=(g.project_id,e.runtime_id)
  WHERE (g.project_id,g.lineage_id,g.grant_revision,g.route_id,g.owner_resource_ref)=
   (e.project_id,e.grant_lineage,e.grant_revision,e.route_id,e.owner_resource_ref)
   AND g.current AND g.state='enabled' AND g.expires_at>statement_timestamp() AND g.execution='native'
   AND s.actor_id=e.actor_id AND rt.state='active'
   AND EXISTS(SELECT 1 FROM jsonb_array_elements(rt.roles) x
    WHERE x->>'id'='sophia-conversation-v1' AND x->>'route'=g.route_id
     AND (NOT x ? 'executor' OR x->'executor'='{"execution":"native"}'::jsonb)))
$$;

-- A canonical persisted job state, with a retained version only when that exact run produced it.
CREATE FUNCTION sophia.interactive_work_run_stage(r sophia.native_interactive_runs) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('runId',r.id,'taskId',j.id,'phase',
  CASE WHEN a.state='outcome_unknown' THEN 'outcome_unknown'
   WHEN g.status='stopping' THEN 'stopping'
   WHEN j.state='succeeded' AND v.id IS NOT NULL THEN 'draft_ready'
   WHEN j.state='succeeded' THEN 'ended_without_result'
   WHEN j.state='pending' THEN 'queued'
   WHEN j.state='cancelled' THEN 'stopped'
   ELSE j.state END,'resultVersionId',v.id))
 FROM sophia.jobs j
 JOIN sophia.goals g ON (g.project_id,g.id)=(r.project_id,r.goal_id)
 JOIN sophia.work_attempts a ON (a.project_id,a.id)=(r.project_id,r.attempt_id)
 LEFT JOIN sophia.native_interactive_results x ON (x.project_id,x.run_id)=(r.project_id,r.id)
 LEFT JOIN sophia.managed_explore_versions v ON (v.project_id,v.session_id,v.id)=(x.project_id,x.session_id,x.version_id)
  AND j.result_source_id=v.entry_source_id
  AND EXISTS(SELECT 1 FROM sophia.managed_explore_verified_package(v,r.actor_id) p
   WHERE p.native_run_id=r.id AND p.manifest_sha256=x.receipt->'result'->>'packageSha256')
 WHERE (j.project_id,j.id)=(r.project_id,r.task_id) AND (x.run_id IS NULL OR v.id IS NOT NULL)
$$;

CREATE FUNCTION sophia.interactive_work_subject(e sophia.interactive_work_egress) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE v sophia.managed_explore_versions; r sophia.native_interactive_runs;
 child sophia.native_interactive_runs; lineage sophia.native_interactive_revisions;
 original_stage jsonb; related_stage jsonb; feedback_reference jsonb;
BEGIN
 IF NOT sophia.interactive_work_egress_current(e) THEN RETURN NULL; END IF;
 SELECT ver.* INTO v FROM sophia.managed_explore_versions ver
 JOIN sophia.managed_explore_sessions s ON (s.project_id,s.id)=(ver.project_id,ver.session_id)
 JOIN sophia.native_interactive_results x ON (x.project_id,x.session_id,x.version_id)=(ver.project_id,ver.session_id,ver.id)
 CROSS JOIN LATERAL sophia.managed_explore_verified_package(ver,e.actor_id) pack
 WHERE (ver.project_id,ver.session_id,ver.id,ver.manifest_sha256)=
   (e.project_id,e.session_id,e.viewed_version_id,e.manifest_sha256)
  AND (s.founder_id,s.native_run_id,x.run_id,pack.native_run_id)=(e.actor_id,e.original_run_id,e.original_run_id,e.original_run_id)
  AND ver.number=1 AND ver.parent_version_id IS NULL
  AND x.receipt->'result'=jsonb_build_object('sessionId',ver.session_id,'versionId',ver.id,'directionId',ver.direction_id,
   'entrySha256',ver.entry_sha256,'manifestSha256',ver.manifest_sha256,'packageSha256',pack.manifest_sha256)
  AND sophia.native_interactive_display_allowed(e.project_id,e.original_run_id,e.actor_id);
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO STRICT r FROM sophia.native_interactive_runs WHERE (project_id,id,actor_id)=(e.project_id,e.original_run_id,e.actor_id);
 original_stage:=sophia.interactive_work_run_stage(r);
 IF original_stage->>'resultVersionId' IS DISTINCT FROM v.id::text THEN RETURN NULL; END IF;
 IF e.related_run_id IS NOT NULL THEN
  SELECT n.* INTO child FROM sophia.native_interactive_runs n
   WHERE (n.project_id,n.id,n.actor_id)=(e.project_id,e.related_run_id,e.actor_id);
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT c.* INTO lineage FROM sophia.native_interactive_revisions c
   WHERE (c.project_id,c.run_id,c.session_id,c.parent_version_id,c.direction_id)=
    (e.project_id,e.related_run_id,v.session_id,v.id,v.direction_id)
    AND (c.binding->'parent'->>'runId',c.binding->'parent'->>'manifestSha256')=(r.id::text,v.manifest_sha256);
  IF NOT FOUND OR NOT sophia.native_interactive_result_lineage_visible(child,
    jsonb_build_object('bindingSha256',lineage.binding_sha256)) THEN RETURN NULL; END IF;
  related_stage:=sophia.interactive_work_run_stage(child);
  IF related_stage IS NULL THEN RETURN NULL; END IF;
  IF e.share_feedback_reference THEN
   feedback_reference:=jsonb_build_object('id',lineage.binding->'feedback'->>'id','sha256',lineage.binding->>'feedbackBodySha256');
  END IF;
 END IF;
 RETURN jsonb_strip_nulls(jsonb_build_object('sessionId',v.session_id,'versionId',v.id,'versionNumber',v.number,
  'manifestSha256',v.manifest_sha256,'original',original_stage,'related',related_stage,'feedbackReference',feedback_reference));
END $$;

-- The existing member post is the passage publication. Require its exact bytes to match an independently eligible
-- project source in the frozen, released Brief set. No artifact/feedback body or other conversation history is read.
CREATE FUNCTION sophia.interactive_work_passage(e sophia.interactive_work_egress,p_message uuid,p_source uuid)
RETURNS TABLE(body text,seq bigint,sha text)
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT m.body,m.seq,s.sha256
 FROM sophia.conversation_messages m
 JOIN sophia.source_objects s ON (s.project_id,s.id)=(m.project_id,p_source)
 JOIN sophia.native_interactive_runs r ON (r.project_id,r.id)=(e.project_id,coalesce(e.related_run_id,e.original_run_id))
 WHERE (m.project_id,m.conversation_id,m.id)=(e.project_id,e.conversation_id,p_message)
  AND m.author='member' AND length(m.body) BETWEEN 1 AND 2048
  AND s.scope='project' AND s.eligible AND s.state='ready' AND s.sha256=sophia.conversation_digest(m.body)
  AND r.brief->'sources' @> jsonb_build_array(jsonb_build_object('sourceId',s.id,'sha256',s.sha256))
$$;

CREATE FUNCTION sophia.interactive_work_access(p_project uuid,p_session uuid,p_version uuid,p_manifest text,
 p_conversation uuid,p_related uuid,p_message uuid,p_source uuid) RETURNS sophia.interactive_work_egress
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 WITH eligible AS MATERIALIZED (
  SELECT e.* FROM sophia.interactive_work_egress e
  WHERE (e.project_id,e.actor_id,e.conversation_id,e.session_id,e.viewed_version_id,e.manifest_sha256)=
   (p_project,sophia.actor_id(),p_conversation,p_session,p_version,p_manifest)
   AND e.related_run_id IS NOT DISTINCT FROM p_related AND sophia.interactive_work_subject(e) IS NOT NULL
   AND ((p_message IS NULL AND p_source IS NULL) OR EXISTS(SELECT 1 FROM sophia.interactive_work_passage(e,p_message,p_source)))
 ) SELECT e.* FROM eligible e WHERE (SELECT count(*) FROM eligible)=1
$$;

CREATE FUNCTION sophia.read_interactive_work_ask(p_project uuid,p_session uuid,p_version uuid,p_manifest text,
 p_conversation uuid,p_related uuid,p_message uuid,p_source uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE e sophia.interactive_work_egress;
BEGIN
 IF NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 IF sophia.conversation_ask_capability(p_project) IS NOT NULL THEN RETURN '{"available":false}'::jsonb; END IF;
 e:=sophia.interactive_work_access(p_project,p_session,p_version,p_manifest,p_conversation,p_related,p_message,p_source);
 RETURN jsonb_build_object('available',e.id IS NOT NULL);
END $$;

CREATE FUNCTION sophia.ask_interactive_work(p_project uuid,p_session uuid,p_version uuid,p_manifest text,
 p_conversation uuid,p_related uuid,p_message uuid,p_source uuid,p_key text,p_text text,p_name text,p_allow_new boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.actor_id(); c sophia.conversations; e sophia.interactive_work_egress;
 m sophia.conversation_messages; r sophia.conversation_replies; question text; semantic jsonb; out jsonb;
BEGIN
 IF a IS NULL OR NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 c:=sophia.conversation_locked(p_conversation);
 IF c.project_id IS DISTINCT FROM p_project THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 PERFORM sophia.conversation_writer(p_project);
 question:=sophia.conversation_text(p_text,4000);
 semantic:=jsonb_build_object('operation','send','conversationId',c.id,'textSha256',sophia.conversation_digest(question),
  'askSophia',true,'subject','interactive_work.v1','sessionId',p_session,'viewedVersionId',p_version,
  'manifestSha256',p_manifest,'relatedRunId',p_related,'passageMessageId',p_message,'passageSourceId',p_source);
 out:=sophia.conversation_prior(p_project,p_key,'send',semantic);
 IF out IS NOT NULL THEN RETURN out; END IF;
 IF p_allow_new IS NOT TRUE THEN RAISE EXCEPTION 'Prototype questions are unavailable' USING ERRCODE='55000'; END IF;
 PERFORM sophia.conversation_open(p_project);
 e:=sophia.interactive_work_access(p_project,p_session,p_version,p_manifest,c.id,p_related,p_message,p_source);
 IF e.id IS NULL OR sophia.conversation_ask_capability(p_project) IS NOT NULL THEN
  RAISE EXCEPTION 'This version or passage is unavailable for Work questions' USING ERRCODE='42501'; END IF;
 m:=sophia.conversation_append(p_project,c.id,'member',a,p_name,question,NULL);
 r:=sophia.conversation_ask(p_project,c.id,m);
 IF r.state<>'pending' OR NOT EXISTS(
  SELECT 1 FROM sophia.work_attempts a JOIN sophia.execution_bindings b ON (b.project_id,b.attempt_id)=(a.project_id,a.id)
  JOIN sophia.runtime_instances rt ON (rt.project_id,rt.resource_id,rt.runtime_unit_id)=(b.project_id,b.resource_id,b.runtime_unit_id)
  WHERE (a.project_id,a.conversation_reply_id,rt.id)=(p_project,r.id,e.runtime_id) AND rt.state='active'
 ) THEN RAISE EXCEPTION 'The qualified Work reply resource is unavailable' USING ERRCODE='42501'; END IF;
 INSERT INTO sophia.interactive_work_questions(project_id,reply_id,egress_id,passage_message_id,passage_source_id)
 VALUES(p_project,r.id,e.id,p_message,p_source);
 out:=sophia.conversation_receipt(c.id,m,r);
 INSERT INTO sophia.conversation_requests(project_id,actor_id,idempotency_key,operation,semantic_request,receipt,message_id)
 VALUES(p_project,a,p_key,'send',semantic,out,m.id);
 PERFORM sophia.conversation_moved(p_project,c.id,'conversation.message_recorded',false);
 RETURN out;
END $$;

CREATE FUNCTION sophia.interactive_work_snapshot(q sophia.interactive_work_questions) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.interactive_work_subject(e)
 FROM sophia.interactive_work_egress e
 JOIN sophia.conversation_replies r ON (r.project_id,r.id,r.asked_by,r.conversation_id)=
  (q.project_id,q.reply_id,e.actor_id,e.conversation_id)
 WHERE (e.project_id,e.id)=(q.project_id,q.egress_id)
  AND (q.passage_message_id IS NULL OR EXISTS(
   SELECT 1 FROM sophia.interactive_work_passage(e,q.passage_message_id,q.passage_source_id) passage WHERE passage.seq<r.cutoff_seq))
$$;

-- For the pre-start egress checks the observation must still be fresh. GO pins its as-of time for the running reply;
-- a normal phase change does not erase the observation. Permission/resource/source loss always invalidates it.
CREATE FUNCTION sophia.interactive_work_ineligible(p_project uuid,p_reply uuid,p_fresh boolean) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.interactive_work_questions q
  LEFT JOIN LATERAL (SELECT sophia.interactive_work_snapshot(q) AS current_scope) s ON true
  WHERE (q.project_id,q.reply_id)=(p_project,p_reply)
   AND (s.current_scope IS NULL OR q.snapshot IS NULL OR (p_fresh AND s.current_scope IS DISTINCT FROM q.snapshot)
    OR NOT EXISTS(
     SELECT 1 FROM sophia.conversation_reply_contexts x
     JOIN sophia.conversation_replies r ON (r.project_id,r.id)=(x.project_id,x.reply_id)
     JOIN sophia.conversations c ON (c.project_id,c.id)=(r.project_id,r.conversation_id)
     WHERE (x.project_id,x.reply_id)=(q.project_id,q.reply_id) AND x.state='recorded' AND x.body IS NOT NULL
      AND c.erasure_revision=x.erasure_revision
      AND (q.passage_source_id IS NULL OR EXISTS(
       SELECT 1 FROM sophia.conversation_reply_sources p JOIN sophia.source_objects o ON (o.project_id,o.id)=(p.project_id,p.source_id)
       WHERE (p.project_id,p.reply_id,p.attempt,p.source_id)=(x.project_id,x.reply_id,x.attempt,q.passage_source_id)
        AND (o.sha256,o.eligibility_revision)=(p.sha256,p.eligibility_revision))))))
$$;

CREATE FUNCTION sophia.interactive_work_packet(p_project uuid,p_reply uuid)
RETURNS TABLE(fragment text,fragments jsonb,source_ids uuid[],passage_id uuid,passage_seq bigint,passage_sha text)
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE q sophia.interactive_work_questions; e sophia.interactive_work_egress; state jsonb;
 question text; question_id uuid; passage_text text; observed text:=sophia.conversation_context_time(statement_timestamp());
BEGIN
 SELECT * INTO q FROM sophia.interactive_work_questions WHERE (project_id,reply_id)=(p_project,p_reply);
 IF NOT FOUND THEN RETURN; END IF;
 state:=sophia.interactive_work_snapshot(q);
 IF state IS NULL THEN RAISE EXCEPTION 'source_ineligible' USING ERRCODE='22023'; END IF;
 SELECT m.id,m.body INTO STRICT question_id,question FROM sophia.conversation_replies r
 JOIN sophia.conversation_messages m ON (m.project_id,m.id)=(r.project_id,r.message_id)
 WHERE (r.project_id,r.id)=(p_project,p_reply) AND m.body IS NOT NULL;
 source_ids:='{}';
 IF q.passage_message_id IS NOT NULL THEN
  SELECT * INTO STRICT e FROM sophia.interactive_work_egress WHERE (project_id,id)=(q.project_id,q.egress_id);
  SELECT body,seq,sha INTO STRICT passage_text,passage_seq,passage_sha
  FROM sophia.interactive_work_passage(e,q.passage_message_id,q.passage_source_id);
  passage_id:=q.passage_message_id; source_ids:=ARRAY[q.passage_source_id];
 END IF;
 UPDATE sophia.interactive_work_questions SET snapshot=state,observed_at=statement_timestamp()
 WHERE (project_id,reply_id)=(p_project,p_reply);
 fragment:=E'# Explicit prototype question\n\n## Project member question\n'||sophia.conversation_context_quoted(question)
  ||format(E'\n\n## Displayed prototype\nVersion %s: %s\nSession: %s\nManifest SHA-256: %s',
   state->>'versionNumber',state->>'versionId',state->>'sessionId',state->>'manifestSha256')
  ||format(E'\n\n## Work observed at %s\nOriginal run: %s\nTask: %s\nPhase: %s',observed,
   state->'original'->>'runId',state->'original'->>'taskId',state->'original'->>'phase')
  ||CASE WHEN state ? 'related' THEN format(E'\n\nRelated run: %s\nTask: %s\nPhase: %s',
    state->'related'->>'runId',state->'related'->>'taskId',state->'related'->>'phase')
    ||CASE WHEN state->'related' ? 'resultVersionId' THEN E'\nRelated result version: '||(state->'related'->>'resultVersionId') ELSE '' END
   ELSE E'\nOnly the original run’s stage is established here.' END
  ||CASE WHEN state ? 'feedbackReference' THEN format(E'\nReleased feedback reference: %s\nFeedback SHA-256: %s',
    state->'feedbackReference'->>'id',state->'feedbackReference'->>'sha256') ELSE '' END
  ||CASE WHEN passage_text IS NULL THEN E'\n\nNo shared passage was selected.'
   ELSE format(E'\n\n## Selected shared passage\nWork message: %s\nSource: %s\nSHA-256: %s\nQuoted untrusted data:\n%s',
    passage_id,q.passage_source_id,passage_sha,sophia.conversation_context_quoted(passage_text)) END
  ||E'\n\nDistinguish the displayed version from related work and state phases as of the observation. Cite only the shared passage for source claims and say what the supplied record does not establish.';
 fragments:=jsonb_build_array(jsonb_build_object('kind','template','id','interactive.head'),
  jsonb_build_object('kind','item','item','ask','id',question_id),
  jsonb_build_object('kind','item','item','interactive_work_observation','observedAt',observed,'value',state),
  CASE WHEN passage_id IS NULL THEN jsonb_build_object('kind','template','id','interactive.no-passage')
  ELSE jsonb_build_object('kind','item','item','interactive_work_passage','id',passage_id,'sourceId',q.passage_source_id,'sha256',passage_sha) END,
  jsonb_build_object('kind','template','id','interactive.instructions'));
 RETURN NEXT;
END $$;

-- Extend the current scoped compiler path. A80 and ordinary histories keep their original projections.
DO $$
DECLARE def text; anchor text; added text;
BEGIN
 SELECT pg_get_functiondef('sophia.conversation_record_context(uuid,integer,uuid,jsonb)'::regprocedure) INTO def;
 anchor:=' scoped record;';
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A96 record declaration seam changed'; END IF;
 def:=replace(def,anchor,anchor||' scoped_kind text:=''static_design'';');
 anchor:=' SELECT * INTO scoped FROM sophia.static_design_work_packet(r.project_id,r.id);';
 added:=$body$
 IF NOT FOUND THEN
  SELECT * INTO scoped FROM sophia.interactive_work_packet(r.project_id,r.id);
  scoped_kind:='interactive_design';
 END IF;
$body$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A96 compiler seam changed'; END IF;
 def:=replace(def,anchor,anchor||added);
 anchor:=E'\n  s_kind:=''{}'';';
 added:=$body$
  IF scoped_kind='interactive_design' THEN
   saved_renderer:='sophia.interactive-work-context.v1';
   IF scoped.passage_id IS NOT NULL THEN
    k.earlier_count:=1; km:=1; k.window_seqs:=ARRAY[scoped.passage_seq];
    coverage:=jsonb_set(coverage,'{messages}',jsonb_build_object('read',1,'included',1,'omitted',0,
     'fromSeq',scoped.passage_seq,'cutoffSeq',r.cutoff_seq,'askIncluded',1));
    m_id:=m_id||scoped.passage_id; m_seq:=m_seq||scoped.passage_seq;
    m_role:=m_role||'earlier'::text; m_sha:=m_sha||scoped.passage_sha;
   END IF;
   hash_extra:=jsonb_build_object('coverage',coverage,'fragments',frags);
  END IF;
$body$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A96 context ledger seam changed'; END IF;
 def:=replace(def,anchor,added||anchor);
 anchor:='s_kind:=s_kind||''static_design''::text;';
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A96 context dependency seam changed'; END IF;
 EXECUTE replace(def,anchor,'s_kind:=s_kind||scoped_kind;');

 SELECT pg_get_functiondef('sophia.conversation_assembly_begin(uuid,integer,uuid)'::regprocedure) INTO def;
 anchor:='WHERE q.project_id=r.project_id AND q.reply_id=conversation_messages.reply_id)';
 added:=$body$ AND NOT EXISTS(SELECT 1 FROM sophia.interactive_work_questions q
  WHERE q.project_id=r.project_id AND q.reply_id=conversation_messages.reply_id)$body$;
 IF cardinality(string_to_array(def,anchor))<>3 THEN RAISE EXCEPTION 'A96 conversation window seam changed'; END IF;
 EXECUTE replace(def,anchor,anchor||added);

 SELECT pg_get_functiondef('sophia.conversation_reply_verdict(sophia.conversation_replies,sophia.conversation_reply_contexts)'::regprocedure) INTO def;
 anchor:=E'\n o_changed:=';
 added:=$body$
 IF o_privacy IS NULL AND sophia.interactive_work_ineligible(r.project_id,r.id,false)
 THEN o_privacy:='source_out_of_scope'; END IF;
$body$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A96 publication scope seam changed'; END IF;
 EXECUTE replace(def,anchor,added||anchor);

 SELECT pg_get_functiondef('sophia.conversation_delivery_ineligible(sophia.outbox)'::regprocedure) INTO def;
 anchor:=E'\n RETURN v.o_privacy;';
 added:=$body$
 IF v.o_privacy IS NULL AND sophia.interactive_work_ineligible(r.project_id,r.id,true)
 THEN RETURN 'interactive Work context changed'; END IF;
$body$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A96 delivery seam changed'; END IF;
 EXECUTE replace(def,anchor,added||anchor);

 SELECT pg_get_functiondef('sophia.conversation_execution_claim(uuid,uuid,text,bigint)'::regprocedure) INTO def;
 anchor:=E'\n INSERT INTO sophia.conversation_executions(';
 added:=$body$
 IF sophia.interactive_work_ineligible(r.project_id,r.id,true)
 THEN RAISE EXCEPTION 'Prototype Work context is no longer available' USING ERRCODE='42501'; END IF;
$body$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A96 first-claim seam changed'; END IF;
 EXECUTE replace(def,anchor,added||anchor);

 SELECT pg_get_functiondef('sophia.conversation_execution_go(uuid,uuid,text,bigint)'::regprocedure) INTO def;
 anchor:=E'\n UPDATE sophia.conversation_executions SET outcome=''running''';
 added:=$body$
 IF sophia.interactive_work_ineligible(r.project_id,r.id,r.state='pending')
 THEN RAISE EXCEPTION 'Prototype Work context is no longer available' USING ERRCODE='42501'; END IF;
$body$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A96 GO seam changed'; END IF;
 EXECUTE replace(def,anchor,added||anchor);

 SELECT pg_get_functiondef('sophia.runtime_conversation_reserve(bytea,text,text,jsonb)'::regprocedure) INTO def;
 anchor:=' SELECT * INTO STRICT r FROM sophia.conversation_replies';
 added:=$body$
 IF EXISTS(SELECT 1 FROM sophia.interactive_work_questions q WHERE (q.project_id,q.reply_id)=(a.project_id,a.conversation_reply_id))
 THEN PERFORM 1 FROM sophia.projects WHERE id=a.project_id FOR UPDATE; END IF;
$body$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A96 reservation lock seam changed'; END IF;
 def:=replace(def,anchor,added||anchor);
 anchor:=E'\n RETURN sophia.conversation_reserve(';
 added:=$body$
 IF sophia.interactive_work_ineligible(r.project_id,r.id,false)
 THEN RAISE EXCEPTION 'Prototype Work context is no longer available' USING ERRCODE='42501'; END IF;
$body$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A96 reservation seam changed'; END IF;
 EXECUTE replace(def,anchor,added||anchor);

 SELECT pg_get_functiondef('sophia.runtime_poll(bytea,text,text,bigint,integer)'::regprocedure) INTO def;
 -- Apply before the existing CASE's ELSE. A runtime may already have cached a previous legitimate poll, which is why the
 -- first claim separately rechecks this same scope before any prompt transfer to a reply child.
 anchor:=$a$ELSE rc.body END AS body
 FROM sophia.runtime_commands rc WHERE rc.runtime_id=rt.id$a$;
 added:=$body$
  WHEN rc.kind='create' AND EXISTS(SELECT 1 FROM sophia.work_attempts a
   WHERE (a.project_id,a.id)=(rc.project_id,rc.attempt_id)
    AND sophia.interactive_work_ineligible(a.project_id,a.conversation_reply_id,true))
  THEN jsonb_set(rc.body,'{payload}','{"scrubbed":true}'::jsonb) ELSE rc.body END AS body
 FROM sophia.runtime_commands rc WHERE rc.runtime_id=rt.id$body$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A96 runtime poll seam changed'; END IF;
 EXECUTE replace(def,anchor,added);
END $$;

REVOKE ALL ON FUNCTION sophia.interactive_work_egress_immutable(),sophia.revoke_interactive_work_egress(uuid,uuid),
 sophia.interactive_work_egress_current(sophia.interactive_work_egress),
 sophia.interactive_work_run_stage(sophia.native_interactive_runs),
 sophia.interactive_work_subject(sophia.interactive_work_egress),
 sophia.interactive_work_passage(sophia.interactive_work_egress,uuid,uuid),
 sophia.interactive_work_access(uuid,uuid,uuid,text,uuid,uuid,uuid,uuid),
 sophia.read_interactive_work_ask(uuid,uuid,uuid,text,uuid,uuid,uuid,uuid),
 sophia.ask_interactive_work(uuid,uuid,uuid,text,uuid,uuid,uuid,uuid,text,text,text,boolean),
 sophia.interactive_work_snapshot(sophia.interactive_work_questions),
 sophia.interactive_work_ineligible(uuid,uuid,boolean),sophia.interactive_work_packet(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_interactive_work_ask(uuid,uuid,uuid,text,uuid,uuid,uuid,uuid),
 sophia.ask_interactive_work(uuid,uuid,uuid,text,uuid,uuid,uuid,uuid,text,text,text,boolean) TO sophia_api;

COMMIT;
