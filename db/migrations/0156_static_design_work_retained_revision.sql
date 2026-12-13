-- A80. A reply that received GO can publish against its recorded related stage while that evidence remains eligible.
BEGIN;

CREATE FUNCTION sophia.static_design_work_retained_revision(
 n sophia.native_static_design_requests,p_version uuid,p_revision uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
BEGIN
 -- A79 is optional. Plan the exact revision and feedback lookup only when its authority helpers exist.
 IF p_version IS NULL OR to_regprocedure('sophia.native_static_design_revision_current(sophia.native_static_design_requests)') IS NULL
 THEN RETURN false; END IF;
 RETURN EXISTS(
  SELECT 1 FROM sophia.native_static_design_requests r
  JOIN sophia.native_static_design_feedback f ON (f.project_id,f.id)=(r.project_id,r.feedback_id)
  WHERE (r.project_id,r.id,r.base_request_id,r.actor_id,r.goal_id)=(n.project_id,p_revision,n.id,n.actor_id,n.goal_id)
   AND f.actor_id=n.actor_id AND r.receipt->'target'=f.target AND f.target->>'versionId'=p_version::text
   AND sophia.native_static_design_feedback_eligible(n,f,false)
   AND sophia.native_static_design_sources_visible(r.project_id,r.frozen_sources));
END $$;

REVOKE ALL ON FUNCTION sophia.static_design_work_retained_revision(sophia.native_static_design_requests,uuid,uuid)
 FROM PUBLIC;

CREATE OR REPLACE FUNCTION sophia.static_design_work_question_current(q sophia.static_design_work_questions,p_fresh boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.native_static_design_requests n
  JOIN sophia.static_design_work_egress e ON (e.project_id,e.design_request_id)=(n.project_id,n.id)
  JOIN sophia.conversation_replies r ON (r.project_id,r.id)=(q.project_id,q.reply_id) AND r.asked_by=e.actor_id
  JOIN sophia.conversations c ON (c.project_id,c.id)=(r.project_id,r.conversation_id) AND c.state='open'
  WHERE (n.project_id,n.id)=(q.project_id,q.design_request_id) AND e.id=q.egress_id
  AND sophia.static_design_work_egress_current(e)
  AND e.viewed_version_id IS NOT DISTINCT FROM q.viewed_version_id
  AND sophia.native_static_design_sources_visible(n.project_id,n.frozen_sources)
  AND (q.viewed_version_id IS NULL OR (sophia.static_design_work_version(n,q.viewed_version_id)).id IS NOT NULL)
  AND CASE WHEN p_fresh THEN
    q.stage=sophia.static_design_work_scoped_stage(n,q.viewed_version_id,e.related_revision_id)
    AND EXISTS(SELECT 1 FROM sophia.conversation_reply_contexts x JOIN sophia.projects p ON p.id=x.project_id
     WHERE (x.project_id,x.reply_id)=(r.project_id,r.id) AND x.state='recorded' AND x.body IS NOT NULL
       AND x.audience_revision=p.audience_revision AND x.erasure_revision=c.erasure_revision)
   WHEN p_fresh IS FALSE AND q.stage->'relatedActiveRevision'->>'revisionId'=e.related_revision_id::text
    AND EXISTS(SELECT 1 FROM sophia.conversation_executions x WHERE (x.project_id,x.reply_id)=(r.project_id,r.id)
     AND x.went_at IS NOT NULL AND (x.outcome='running' OR r.state='answered')) THEN
    sophia.static_design_work_retained_revision(n,q.viewed_version_id,e.related_revision_id)
   WHEN p_fresh IS FALSE THEN
    sophia.static_design_work_scoped_stage(n,q.viewed_version_id,e.related_revision_id) IS NOT NULL
   ELSE false END)
$$;

COMMIT;
