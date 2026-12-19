-- A103: describe the already-qualified related revision in newly admitted interactive Work context.
BEGIN;

-- Snapshot the old format for every existing question, including an admitted question awaiting assembly.
ALTER TABLE sophia.interactive_work_questions
 ADD COLUMN projection_revision smallint NOT NULL DEFAULT 1
 CONSTRAINT interactive_work_questions_projection_revision_check CHECK(projection_revision IN (1,2));
ALTER TABLE sophia.interactive_work_questions ALTER COLUMN projection_revision SET DEFAULT 2;

CREATE OR REPLACE FUNCTION sophia.interactive_work_packet(p_project uuid,p_reply uuid)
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
    -- A96's related subject is an admitted A92 revision of this exact root B1. A92 targets a B2 draft of the same artifact.
   ||CASE WHEN q.projection_revision=2 THEN E'\nRelated revision: Revises the displayed B1, targeting a B2 draft.' ELSE '' END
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
  jsonb_build_object('kind','item','item','interactive_work_observation','observedAt',observed,'value',state)
 )||CASE WHEN q.projection_revision=2 AND state ? 'related'
    THEN jsonb_build_array(jsonb_build_object('kind','template','id','interactive.related-revision'))
    ELSE '[]'::jsonb END||jsonb_build_array(
  CASE WHEN passage_id IS NULL THEN jsonb_build_object('kind','template','id','interactive.no-passage')
  ELSE jsonb_build_object('kind','item','item','interactive_work_passage','id',passage_id,'sourceId',q.passage_source_id,'sha256',passage_sha) END,
  jsonb_build_object('kind','template','id','interactive.instructions'));
 RETURN NEXT;
END $$;

COMMIT;
