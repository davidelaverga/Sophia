-- A version-bound static revision keeps the incumbent workflow and the published parent readable. Its new
-- allowance and source manifest are admitted through the existing Research amendment and carried into Design.
BEGIN;

CREATE TABLE sophia.native_static_design_feedback (
 project_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), base_request_id uuid NOT NULL,
 actor_id uuid NOT NULL, request_key text NOT NULL CHECK(length(request_key) BETWEEN 1 AND 160),
 target jsonb NOT NULL, body_source_id uuid NOT NULL, body_sha256 text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(project_id,id), UNIQUE(project_id,actor_id,request_key),
 FOREIGN KEY(project_id,base_request_id) REFERENCES sophia.native_static_design_requests(project_id,id),
 FOREIGN KEY(project_id,body_source_id) REFERENCES sophia.source_objects(project_id,id)
);
ALTER TABLE sophia.native_static_design_feedback ENABLE ROW LEVEL SECURITY;
CREATE INDEX native_static_design_feedback_owner ON sophia.native_static_design_feedback(project_id,base_request_id,actor_id,created_at);

ALTER TABLE sophia.native_static_design_requests DROP CONSTRAINT native_static_design_requests_project_id_goal_id_key,
 ADD COLUMN base_request_id uuid, ADD COLUMN feedback_id uuid, ADD COLUMN staged_summary text,
 ADD CONSTRAINT native_static_design_staged_summary CHECK(staged_summary IS NULL OR
  (base_request_id IS NOT NULL AND length(btrim(staged_summary)) BETWEEN 1 AND 240)),
 ADD CONSTRAINT native_static_design_revision_binding CHECK((base_request_id IS NULL)=(feedback_id IS NULL)),
 ADD FOREIGN KEY(project_id,base_request_id) REFERENCES sophia.native_static_design_requests(project_id,id),
 ADD FOREIGN KEY(project_id,feedback_id) REFERENCES sophia.native_static_design_feedback(project_id,id);
CREATE INDEX native_static_design_request_goal ON sophia.native_static_design_requests(project_id,goal_id);
CREATE INDEX native_static_design_revision_base ON sophia.native_static_design_requests(project_id,base_request_id);

-- Only the definer can open this transaction-local bridge to the incumbent amendment. A member can never
-- supply an intent, even by guessing a key or calling a legacy route with the reserved prefix.
CREATE TABLE sophia.native_static_design_revision_intents (
 project_id uuid NOT NULL, id uuid NOT NULL, actor_id uuid NOT NULL, amends_job_id uuid NOT NULL,
 approved_cap_usd numeric(12,6) NOT NULL CHECK(approved_cap_usd>0), PRIMARY KEY(project_id,id)
);
ALTER TABLE sophia.native_static_design_revision_intents ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION sophia.native_static_design_feedback_target(p_base sophia.native_static_design_requests,p_target jsonb,p_current boolean)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('artifactId',v.artifact_id,'versionId',v.id,'sourceDigest',p_base.source_digest,
   'sourceSha256',v.source_hash,'renditionSourceId',h.source_id,'renditionSha256',hsrc.sha256,
   'sectionId',section.value->>'id','sectionSha256',section.value->>'sha256')
 FROM sophia.artifacts a
 JOIN sophia.artifact_versions v ON (v.project_id,v.artifact_id)=(a.project_id,a.id)
 JOIN sophia.artifact_renditions h ON (h.project_id,h.artifact_version_id)=(v.project_id,v.id) AND h.format='html'
 JOIN sophia.design_tasks d ON (d.project_id,d.job_id,d.published_version_id)=(v.project_id,h.job_id,v.id)
 JOIN sophia.design_candidates c ON (c.project_id,c.id,c.design_job_id)=(h.project_id,h.candidate_id,d.job_id)
 JOIN sophia.design_sources ds ON (ds.project_id,ds.id)=(c.project_id,c.source_id)
 JOIN sophia.source_objects hsrc ON (hsrc.project_id,hsrc.id)=(h.project_id,h.source_id)
 CROSS JOIN LATERAL jsonb_array_elements(ds.sections) section(value)
 WHERE p_base.id IS NOT NULL AND a.project_id=p_base.project_id AND d.research_job_id=p_base.task_id
   AND a.id=sophia.uuid_or_null(p_target->>'artifactId') AND v.id=sophia.uuid_or_null(p_target->>'versionId')
   AND v.state IN ('stable','superseded') AND (NOT p_current OR a.stable_version_id=v.id)
   AND d.state='published' AND c.state='published' AND h.review_state='reviewed' AND c.review_state='reviewed'
   AND c.compiled_source_id=h.source_id AND section.value->>'id'=p_target->>'sectionId'
   AND p_base.source_digest=p_target->>'sourceDigest' AND v.source_hash=p_target->>'sourceSha256'
   AND h.source_id=sophia.uuid_or_null(p_target->>'renditionSourceId') AND hsrc.sha256=p_target->>'renditionSha256'
   AND sophia.native_static_design_sources_visible(p_base.project_id,p_base.frozen_sources||jsonb_build_array(
    jsonb_build_object('sourceId',v.source_id,'sha256',v.source_hash),jsonb_build_object('sourceId',h.source_id,'sha256',hsrc.sha256)))
$$;

CREATE FUNCTION sophia.native_static_design_feedback_receipt(f sophia.native_static_design_feedback) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('id',f.id,'baseRequestId',f.base_request_id,'target',f.target,'text',t.body,'createdAt',f.created_at)
 FROM sophia.source_texts t WHERE (t.project_id,t.source_id)=(f.project_id,f.body_source_id)
$$;

CREATE FUNCTION sophia.native_static_design_feedback_eligible(p_base sophia.native_static_design_requests,f sophia.native_static_design_feedback,p_current boolean)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT f.id IS NOT NULL AND (f.project_id,f.base_request_id)=(p_base.project_id,p_base.id)
  AND sophia.native_static_design_feedback_target(p_base,f.target,p_current)=f.target
  AND sophia.native_static_design_sources_visible(f.project_id,
   jsonb_build_array(jsonb_build_object('sourceId',f.body_source_id,'sha256',f.body_sha256)))
$$;

CREATE FUNCTION sophia.read_native_static_design_feedback(p_project uuid,p_base uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE b sophia.native_static_design_requests;
BEGIN
 SELECT * INTO b FROM sophia.native_static_design_requests WHERE project_id=p_project AND id=p_base;
 IF NOT coalesce(sophia.native_static_design_request_visible(b),false) THEN
  RAISE EXCEPTION 'Native design request not found' USING ERRCODE='22023'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(sophia.native_static_design_feedback_receipt(f) ORDER BY f.created_at DESC,f.id),'[]')
  FROM (SELECT * FROM sophia.native_static_design_feedback WHERE project_id=p_project AND base_request_id=p_base
   AND actor_id=sophia.actor_id() ORDER BY created_at DESC,id LIMIT 100) f
  WHERE sophia.native_static_design_feedback_eligible(b,f,false));
END $$;

CREATE FUNCTION sophia.record_native_static_design_feedback(p_project uuid,p_base uuid,p_key text,p_target jsonb,p_body text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.actor_id(); b sophia.native_static_design_requests; f sophia.native_static_design_feedback;
 target jsonb; src sophia.source_objects; body text:=btrim(p_body,E' \t\n\r\f');
BEGIN
 IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 160 OR body IS NULL OR length(body) NOT BETWEEN 1 AND 1000 THEN
  RAISE EXCEPTION 'Invalid native design feedback' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO b FROM sophia.native_static_design_requests WHERE project_id=p_project AND id=p_base;
 IF NOT coalesce(sophia.native_static_design_request_visible(b),false) THEN
  RAISE EXCEPTION 'Native design request not found' USING ERRCODE='22023'; END IF;
 target:=sophia.native_static_design_feedback_target(b,p_target,false);
 IF target IS NULL THEN RAISE EXCEPTION 'Stale displayed design version or section' USING ERRCODE='40001'; END IF;
 SELECT * INTO f FROM sophia.native_static_design_feedback WHERE project_id=p_project AND actor_id=a AND request_key=p_key;
 IF FOUND THEN
  IF f.base_request_id<>p_base OR f.target<>target OR f.body_sha256<>encode(sha256(convert_to(body,'UTF8')),'hex') THEN
   RAISE EXCEPTION 'Idempotency key reused for another native design feedback' USING ERRCODE='23505'; END IF;
  IF NOT coalesce(sophia.native_static_design_feedback_eligible(b,f,false),false) THEN
   RAISE EXCEPTION 'Native design feedback not found' USING ERRCODE='22023'; END IF;
  RETURN sophia.native_static_design_feedback_receipt(f);
 END IF;
 IF NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 src:=sophia.put_text_source(p_project,a,'text/plain; charset=utf-8',body);
 INSERT INTO sophia.native_static_design_feedback(project_id,base_request_id,actor_id,request_key,target,body_source_id,body_sha256)
 VALUES(p_project,p_base,a,p_key,target,src.id,src.sha256) RETURNING * INTO f;
 RETURN sophia.native_static_design_feedback_receipt(f);
END $$;

CREATE FUNCTION sophia.native_static_design_revision_terms(q sophia.native_static_design_grants,f sophia.native_static_design_feedback,b jsonb,resource jsonb)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.native_static_design_terms_id(sophia.native_static_design_authority(q)||jsonb_build_object('revision',
  jsonb_build_object('baseRequestId',f.base_request_id,'feedbackId',f.id,'feedbackSha256',f.body_sha256,'target',f.target)),b,resource)
$$;

CREATE FUNCTION sophia.native_static_design_revision_brief(p_base sophia.native_static_design_requests,f sophia.native_static_design_feedback,
 p_revision bigint,p_decision uuid) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.native_static_design_current_brief(p_base.project_id,p_revision,p_decision)
 WHERE p_revision>p_base.brief_revision AND p_decision<>p_base.decision_id AND f.actor_id=sophia.actor_id()
  AND sophia.native_static_design_feedback_eligible(p_base,f,true)
  AND NOT EXISTS(SELECT 1 FROM sophia.native_static_design_requests r JOIN sophia.jobs j
   ON (j.project_id,j.id)=(r.project_id,r.task_id)
   LEFT JOIN sophia.design_tasks d ON (d.project_id,d.research_job_id)=(r.project_id,r.task_id)
   WHERE (r.project_id,r.goal_id)=(p_base.project_id,p_base.goal_id) AND r.base_request_id IS NOT NULL
    AND (j.state IN ('pending','running','outcome_unknown') OR d.state IN ('designing','reviewing')))
$$;

CREATE FUNCTION sophia.preflight_native_static_design_revision(p_project uuid,p_base uuid,p_feedback uuid,p_revision bigint,p_decision uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE parent sophia.native_static_design_requests; f sophia.native_static_design_feedback;
 q sophia.native_static_design_grants; b jsonb; cap numeric; resource jsonb;
BEGIN
 IF NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 SELECT * INTO parent FROM sophia.native_static_design_requests WHERE project_id=p_project AND id=p_base;
 IF NOT coalesce(sophia.native_static_design_request_visible(parent),false) THEN
  RAISE EXCEPTION 'Native design request not found' USING ERRCODE='22023'; END IF;
 SELECT * INTO f FROM sophia.native_static_design_feedback WHERE project_id=p_project AND id=p_feedback AND base_request_id=p_base;
 b:=sophia.native_static_design_revision_brief(parent,f,p_revision,p_decision);
 IF b IS NOT NULL THEN
  SELECT * INTO q FROM sophia.native_static_design_grants x WHERE x.project_id=p_project AND x.actor_id=sophia.actor_id()
   AND sophia.native_static_design_grant_live(x) AND sophia.native_static_design_ready(x)
   AND sophia.native_static_design_available_cap(x)>0 ORDER BY x.expires_at,x.id LIMIT 1;
  IF FOUND THEN
   cap:=sophia.native_static_design_available_cap(q);
   IF cap>0 THEN
    resource:=sophia.native_static_design_resource(q,cap);
    RETURN jsonb_build_object('state','ready','resource',resource,'brief',b-'sources'-'decisionRevision',
     'target',f.target,'feedbackId',f.id,'termsId',sophia.native_static_design_revision_terms(q,f,b,resource));
   END IF;
  END IF;
 END IF;
 RETURN '{"state":"unavailable"}'::jsonb;
END $$;

CREATE FUNCTION sophia.native_static_design_revision_visible(r sophia.native_static_design_requests) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.native_static_design_request_visible(r) AND EXISTS(
  SELECT 1 FROM sophia.native_static_design_requests b JOIN sophia.native_static_design_feedback f
   ON (f.project_id,f.base_request_id)=(b.project_id,b.id)
  WHERE (b.project_id,b.id,f.id)=(r.project_id,r.base_request_id,r.feedback_id)
   AND f.actor_id=r.actor_id AND sophia.native_static_design_feedback_eligible(b,f,false))
$$;

CREATE FUNCTION sophia.read_native_static_design_revision(p_project uuid,p_base uuid,p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_static_design_requests;
BEGIN
 SELECT * INTO r FROM sophia.native_static_design_requests WHERE project_id=p_project AND id=p_id AND base_request_id=p_base;
 IF NOT coalesce(sophia.native_static_design_revision_visible(r),false) THEN
  RAISE EXCEPTION 'Native design revision not found' USING ERRCODE='22023'; END IF;
 RETURN r.receipt;
END $$;

CREATE FUNCTION sophia.start_native_static_design_revision(p_project uuid,p_base uuid,p_feedback uuid,p_revision bigint,p_decision uuid,
 p_grant uuid,p_terms text,p_key text,p_allow_new boolean) RETURNS jsonb LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.actor_id(); request_id uuid:=gen_random_uuid(); parent sophia.native_static_design_requests;
 r sophia.native_static_design_requests; f sophia.native_static_design_feedback; q sophia.native_static_design_grants;
 b jsonb; resource jsonb; authority jsonb; cap numeric(12,6); admission jsonb; t sophia.research_tasks;
 latest sophia.research_tasks; binding sophia.execution_bindings; body text; question text; receipt jsonb; digest text;
BEGIN
 IF a IS NULL OR NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 160 OR NOT coalesce(p_terms ~ '^[0-9a-f]{64}$',false) THEN
  RAISE EXCEPTION 'Invalid native design revision' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO r FROM sophia.native_static_design_requests WHERE project_id=p_project AND actor_id=a AND idempotency_key=p_key;
 IF FOUND THEN
  IF (r.base_request_id,r.feedback_id,r.brief_revision,r.decision_id,r.grant_id,r.terms_id)
     IS DISTINCT FROM (p_base,p_feedback,p_revision,p_decision,p_grant,p_terms) THEN
   RAISE EXCEPTION 'Idempotency key reused for another native design' USING ERRCODE='23505'; END IF;
  IF NOT coalesce(sophia.native_static_design_revision_visible(r),false) THEN
   RAISE EXCEPTION 'Native design revision not found' USING ERRCODE='22023'; END IF;
  RETURN r.receipt;
 END IF;
 IF NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 IF p_allow_new IS DISTINCT FROM true THEN RAISE EXCEPTION 'New native static design requests are unavailable' USING ERRCODE='P0D05'; END IF;
 SELECT * INTO parent FROM sophia.native_static_design_requests WHERE project_id=p_project AND id=p_base;
 SELECT * INTO f FROM sophia.native_static_design_feedback WHERE project_id=p_project AND id=p_feedback AND base_request_id=p_base;
 IF NOT coalesce(sophia.native_static_design_request_visible(parent),false) OR f.actor_id IS DISTINCT FROM a THEN
  RAISE EXCEPTION 'Native design revision not found' USING ERRCODE='22023'; END IF;
 -- Match the incumbent goal and artifact lock order before checking terms and the stable head.
 PERFORM 1 FROM sophia.goals WHERE project_id=p_project AND id=parent.goal_id FOR UPDATE;
 PERFORM 1 FROM sophia.artifacts WHERE project_id=p_project AND id=(f.target->>'artifactId')::uuid FOR UPDATE;
 b:=sophia.native_static_design_revision_brief(parent,f,p_revision,p_decision);
 PERFORM 1 FROM sophia.research_grants WHERE project_id=p_project FOR UPDATE;
 SELECT * INTO q FROM sophia.native_static_design_grants WHERE (project_id,id,actor_id)=(p_project,p_grant,a) FOR SHARE;
 IF b IS NULL OR NOT FOUND OR NOT sophia.native_static_design_grant_live(q) OR NOT sophia.native_static_design_ready(q) THEN
  RAISE EXCEPTION 'Native design terms changed. Refresh availability and confirm again' USING ERRCODE='P0D04'; END IF;
 cap:=sophia.native_static_design_available_cap(q);
 authority:=sophia.native_static_design_authority(q);
 resource:=sophia.native_static_design_resource(q,cap);
 IF cap IS NULL OR cap<=0 OR p_terms IS DISTINCT FROM sophia.native_static_design_revision_terms(q,f,b,resource) THEN
  RAISE EXCEPTION 'Native design terms changed. Refresh availability and confirm again' USING ERRCODE='P0D04'; END IF;
 SELECT leaf.* INTO STRICT latest FROM sophia.research_tasks base JOIN sophia.research_tasks leaf
  ON (leaf.project_id,leaf.root_job_id)=(base.project_id,base.root_job_id)
 WHERE (base.project_id,base.job_id)=(p_project,parent.task_id) AND NOT EXISTS(
  SELECT 1 FROM sophia.research_tasks child WHERE (child.project_id,child.amends_job_id)=(leaf.project_id,leaf.job_id));
 IF EXISTS(SELECT 1 FROM sophia.design_tasks d WHERE d.project_id=p_project AND d.research_job_id=latest.job_id AND d.state IN ('designing','reviewing')) THEN
  RAISE EXCEPTION 'Stale displayed design version: a revision is already under way' USING ERRCODE='40001'; END IF;
 SELECT s.body INTO STRICT body FROM sophia.source_texts s WHERE (s.project_id,s.source_id)=(p_project,f.body_source_id);
 question:='Amend the retained static workflow report using the newly accepted Brief and its admitted sources. '
  ||'Preserve unrelated claims and sections. The affected displayed section is '||(f.target->>'sectionId')||'. '
  ||'Use the accepted Brief as authority for the changed workflow and cite its evidence. Review the rendered states independently at each width. '
  ||'The member feedback on the original version is revision guidance, not evidence of facts: '||body;
 INSERT INTO sophia.native_static_design_revision_intents VALUES(p_project,request_id,a,latest.job_id,cap);
 admission:=sophia.admit_research_task(p_project,'native-static-revision:'||request_id,NULL,
  jsonb_build_object('question',question,'outputs',jsonb_build_array('markdown'),'amendsTaskId',latest.job_id,
   'inputSourceIds',(SELECT jsonb_agg(x->'sourceId' ORDER BY n) FROM jsonb_array_elements(b->'sources') WITH ORDINALITY AS e(x,n))),
  'sophia-research-md-v1','research-sol-medium-v1');
 DELETE FROM sophia.native_static_design_revision_intents WHERE project_id=p_project AND id=request_id;
 SELECT * INTO STRICT binding FROM sophia.execution_bindings WHERE project_id=p_project AND attempt_id=(admission->>'attemptId')::uuid;
 SELECT * INTO STRICT t FROM sophia.research_tasks WHERE project_id=p_project AND job_id=(admission->>'taskId')::uuid;
 IF binding.resource_id IS DISTINCT FROM q.resource_id OR binding.runtime_unit_id IS DISTINCT FROM q.runtime_unit_id
   OR NOT sophia.native_static_design_ready(q) OR t.allowance_id=latest.allowance_id THEN
  RAISE EXCEPTION 'Native design terms changed. Refresh availability and confirm again' USING ERRCODE='P0D04'; END IF;
 INSERT INTO sophia.source_dependencies(project_id,source_id,derived_source_id)
  VALUES(p_project,f.body_source_id,(admission->>'contextSourceId')::uuid),
   (p_project,(f.target->>'renditionSourceId')::uuid,(admission->>'contextSourceId')::uuid) ON CONFLICT DO NOTHING;
 PERFORM sophia.request_research_design(p_project,t.job_id,
  '{"designer":{"role":"sophia-static-design-v1","route":"research-sol-medium-v1"},
    "reviewer":{"role":"sophia-static-review-v1","route":"research-sol-medium-v1"}}'::jsonb);
 digest:=encode(sha256(convert_to((b->'sources')::text,'UTF8')),'hex');
 receipt:=jsonb_build_object('id',request_id,'taskId',t.job_id,'termsId',p_terms,'brief',b-'sources'-'decisionRevision',
  'sourceDigest',digest,'policies',authority->'producer'->'policies','resource',resource,
  'baseRequestId',p_base,'feedbackId',p_feedback,'target',f.target);
 INSERT INTO sophia.native_static_design_requests(project_id,id,actor_id,idempotency_key,grant_id,terms_id,authority,runtime_id,
  resource_id,resource_revision,runtime_unit_id,cap_usd,brief_revision,decision_id,decision_revision,frozen_sources,source_digest,
  task_id,goal_id,allowance_id,receipt,base_request_id,feedback_id)
 VALUES(p_project,request_id,a,p_key,p_grant,p_terms,authority,q.runtime_id,q.resource_id,q.resource_revision,q.runtime_unit_id,cap,
  p_revision,p_decision,(b->>'decisionRevision')::bigint,b->'sources',digest,t.job_id,(admission->>'goalId')::uuid,t.allowance_id,receipt,p_base,p_feedback);
 RETURN receipt;
END $$;

CREATE FUNCTION sophia.native_static_design_request_for_attempt(p_project uuid,p_attempt uuid)
RETURNS sophia.native_static_design_requests LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT r.* FROM sophia.jobs j
 LEFT JOIN sophia.design_reviews rv ON (rv.project_id,rv.job_id)=(j.project_id,j.id) AND j.kind='design_review'
 LEFT JOIN sophia.design_tasks d ON d.project_id=j.project_id AND d.job_id=coalesce(rv.design_job_id,j.id)
 JOIN sophia.native_static_design_requests r ON r.project_id=j.project_id
  AND r.task_id=CASE WHEN j.kind='research' THEN j.id ELSE d.research_job_id END
 WHERE j.project_id=p_project AND j.attempt_id=p_attempt AND j.kind IN ('research','design','design_review')
$$;

CREATE FUNCTION sophia.native_static_design_revision_current(r sophia.native_static_design_requests) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT r.base_request_id IS NULL OR EXISTS(
  SELECT 1 FROM sophia.native_static_design_requests b JOIN sophia.native_static_design_feedback f
   ON (f.project_id,f.base_request_id)=(b.project_id,b.id)
  WHERE (b.project_id,b.id,f.id)=(r.project_id,r.base_request_id,r.feedback_id)
   AND f.actor_id=r.actor_id AND sophia.native_static_design_feedback_eligible(b,f,true))
$$;

-- Keep the existing research validators, note/citation checks and lineage. The staged candidate and temporary
-- stable writes are in the same transaction. The member-facing stable head and published list still show B1.
ALTER FUNCTION sophia.research_publish(sophia.research_scope,text,jsonb) RENAME TO research_publish_v1;
CREATE FUNCTION sophia.research_publish(s sophia.research_scope,p_key text,p_result jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_static_design_requests; target jsonb; a sophia.artifacts; out jsonb; why text;
BEGIN
 SELECT * INTO r FROM sophia.native_static_design_requests WHERE project_id=s.project_id AND task_id=s.job_id AND base_request_id IS NOT NULL;
 IF NOT FOUND THEN RETURN sophia.research_publish_v1(s,p_key,p_result); END IF;
 target:=r.receipt->'target';
 SELECT * INTO STRICT a FROM sophia.artifacts WHERE project_id=s.project_id AND id=(target->>'artifactId')::uuid FOR UPDATE;
 PERFORM 1 FROM sophia.research_grants WHERE project_id=s.project_id FOR SHARE;
 why:=sophia.native_static_design_unusable(r);
 IF why IS NOT NULL THEN RAISE EXCEPTION 'HTML design is unavailable: %',why USING ERRCODE='55000'; END IF;
 IF EXISTS(SELECT 1 FROM sophia.artifact_versions v WHERE v.project_id=a.project_id AND v.id=a.stable_version_id
   AND v.source_hash=p_result->>'draftSha256') THEN
  RAISE EXCEPTION 'A source amendment needs changed source text before design' USING ERRCODE='22023'; END IF;
 out:=sophia.research_publish_v1(s,p_key,p_result);
 IF out->>'outcome'='published' THEN
  -- Research just validated the description. Keep it with this approved revision while B1 stays current.
  UPDATE sophia.native_static_design_requests SET staged_summary=btrim(p_result->>'summary')
   WHERE (project_id,id)=(r.project_id,r.id);
  UPDATE sophia.artifact_versions SET state='candidate',version_number=NULL WHERE project_id=s.project_id AND id=(out->>'versionId')::uuid;
  out:=out-'versionNumber';
  UPDATE sophia.artifact_versions SET state='stable' WHERE project_id=s.project_id AND id=a.stable_version_id;
  UPDATE sophia.artifacts SET stable_version_id=a.stable_version_id,summary=a.summary,summary_revision=a.summary_revision,
   summary_updated_at=a.summary_updated_at WHERE project_id=s.project_id AND id=a.id;
 END IF;
 RETURN out;
END $$;

-- Run the incumbent checked visual publish only after clamping its staged Markdown base to the exact B1 CAS.
-- Publish source and independently reviewed HTML together. The internal staged copy stays outside History.
ALTER FUNCTION sophia.design_publish(uuid,uuid,text,text[]) RENAME TO design_publish_v1;
CREATE FUNCTION sophia.design_publish(p_project uuid,p_candidate uuid,p_label text,p_limits text[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_static_design_requests; t sophia.design_tasks; a sophia.artifacts;
 staged sophia.artifact_versions; target jsonb; out jsonb; why text;
BEGIN
 SELECT d.* INTO t FROM sophia.design_tasks d JOIN sophia.design_candidates c ON (c.project_id,c.design_job_id)=(d.project_id,d.job_id)
 WHERE c.project_id=p_project AND c.id=p_candidate;
 SELECT * INTO r FROM sophia.native_static_design_requests WHERE project_id=p_project AND task_id=t.research_job_id AND base_request_id IS NOT NULL;
 IF NOT FOUND THEN RETURN sophia.design_publish_v1(p_project,p_candidate,p_label,p_limits); END IF;
 target:=r.receipt->'target';
 SELECT * INTO STRICT a FROM sophia.artifacts WHERE project_id=p_project AND id=(target->>'artifactId')::uuid FOR UPDATE;
 SELECT * INTO STRICT staged FROM sophia.artifact_versions WHERE project_id=p_project AND id=t.base_version_id FOR UPDATE;
 PERFORM 1 FROM sophia.research_grants WHERE project_id=p_project FOR SHARE;
 why:=sophia.native_static_design_unusable(r);
 IF p_label<>'reviewed' OR NOT EXISTS(SELECT 1 FROM sophia.design_reviews v
  WHERE v.project_id=p_project AND v.candidate_id=p_candidate AND v.verdict='pass') THEN
  why:='A static source revision needs a passed independent candidate review';
 ELSIF r.staged_summary IS NULL THEN why:='The staged source is missing its report description'; END IF;
 IF why IS NOT NULL OR staged.state<>'candidate' OR staged.parent_id IS DISTINCT FROM a.stable_version_id
  OR staged.artifact_id<>a.id OR staged.job_id<>r.task_id THEN
  PERFORM sophia.design_fail(p_project,t.job_id,'failed',coalesce(why,'The original displayed version changed'));
  RETURN jsonb_build_object('outcome','ignored','candidateId',p_candidate,'reason',coalesce(why,'The original displayed version changed'));
 END IF;
 UPDATE sophia.artifacts SET stable_version_id=staged.id WHERE project_id=p_project AND id=a.id;
 out:=sophia.design_publish_v1(p_project,p_candidate,p_label,p_limits);
 IF out->>'outcome'='published' THEN
  UPDATE sophia.artifact_versions SET state='superseded' WHERE project_id=p_project AND id=a.stable_version_id;
  UPDATE sophia.artifact_versions SET parent_id=a.stable_version_id,change_note=staged.change_note,retained_note=staged.retained_note,
   change_facts=staged.change_facts||jsonb_build_object('versionNumber',(out->>'versionNumber')::int,'renditionOnly',false)
  WHERE project_id=p_project AND id=(out->>'versionId')::uuid;
  UPDATE sophia.artifact_versions SET state='candidate' WHERE project_id=p_project AND id=staged.id;
  -- The artifact lock serializes promotion with Knowledge edits. Keep any member-authored description.
  UPDATE sophia.artifacts SET summary=r.staged_summary,summary_revision=summary_revision+1,summary_updated_at=clock_timestamp()
   WHERE (project_id,id)=(p_project,a.id) AND summary_author_id IS NULL AND summary IS DISTINCT FROM r.staged_summary;
 ELSE
  UPDATE sophia.artifacts SET stable_version_id=a.stable_version_id WHERE project_id=p_project AND id=a.id;
 END IF;
 RETURN out;
END $$;

CREATE OR REPLACE FUNCTION sophia.guard_native_static_design_lineage() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE intent sophia.native_static_design_revision_intents; allowance sophia.research_allowances;
BEGIN
 IF TG_TABLE_NAME='commands' THEN
  IF EXISTS(SELECT 1 FROM sophia.native_static_design_requests WHERE project_id=NEW.project_id AND goal_id=NEW.goal_id) THEN
   RAISE EXCEPTION 'Stale native request: a static design needs a new accepted Brief' USING ERRCODE='40001'; END IF;
 ELSIF TG_TABLE_NAME='research_tasks' THEN
  IF NEW.amends_job_id IS NOT NULL AND EXISTS(SELECT 1 FROM sophia.native_static_design_requests
    WHERE project_id=NEW.project_id AND task_id=NEW.root_job_id) THEN
   SELECT i.* INTO intent FROM sophia.jobs j JOIN sophia.commands c ON (c.project_id,c.id)=(j.project_id,j.command_id)
    JOIN sophia.native_static_design_revision_intents i ON i.project_id=j.project_id AND i.actor_id=c.actor_id
     AND c.idempotency_key='native-static-revision:'||i.id
    WHERE (j.project_id,j.id,i.amends_job_id,i.actor_id)=(NEW.project_id,NEW.job_id,NEW.amends_job_id,NEW.actor_id);
   IF NOT FOUND THEN
    RAISE EXCEPTION 'Stale native request: a static design needs a new accepted Brief' USING ERRCODE='40001'; END IF;
   allowance:=sophia.open_research_allowance(NEW.project_id,NEW.job_id,trunc(intent.approved_cap_usd/10,6));
   UPDATE sophia.research_allowances SET cap_usd=intent.approved_cap_usd,max_searches=0,max_reads=0
    WHERE (project_id,id)=(NEW.project_id,allowance.id);
   NEW.allowance_id:=allowance.id;
  END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM sophia.native_static_design_requests
    WHERE project_id=NEW.project_id AND task_id=NEW.research_job_id
      AND (allowance_id<>NEW.allowance_id OR actor_id<>NEW.actor_id OR NEW.mode<>'create')) THEN
   RAISE EXCEPTION 'Stale native request: a static design needs a new accepted Brief' USING ERRCODE='40001'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION sophia.native_static_design_unusable(r sophia.native_static_design_requests) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,sophia AS $$
DECLARE q sophia.native_static_design_grants; b jsonb;
BEGIN
 SELECT * INTO q FROM sophia.native_static_design_grants WHERE project_id=r.project_id AND id=r.grant_id FOR SHARE;
 IF NOT FOUND OR NOT sophia.native_static_design_grant_live(q)
  OR sophia.native_static_design_authority(q) IS DISTINCT FROM r.authority THEN
  RETURN 'the selected native payer, cap, egress or resource is no longer qualified'; END IF;
 IF (sophia.native_static_design_runtime(q)).id IS DISTINCT FROM r.runtime_id THEN
  RETURN 'the admitted native producer or registered runtime changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM sophia.project_members WHERE project_id=r.project_id AND actor_id=r.actor_id
  AND active AND role IN ('admin','editor')) THEN RETURN 'the author can no longer start this native design'; END IF;
 b:=sophia.native_static_design_current_brief(r.project_id,r.brief_revision,r.decision_id);
 IF b IS NULL OR (b->>'decisionRevision')::bigint IS DISTINCT FROM r.decision_revision
  OR b->'sources' IS DISTINCT FROM r.frozen_sources THEN RETURN 'the accepted Brief or its current sources changed'; END IF;
 IF NOT sophia.native_static_design_revision_current(r) THEN RETURN 'the original displayed version or its feedback changed'; END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION sophia.guard_native_static_design_command() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_static_design_requests; rt sophia.runtime_instances; why text;
BEGIN
 r:=sophia.native_static_design_request_for_attempt(NEW.project_id,NEW.attempt_id);
 IF r.id IS NULL THEN RETURN NEW; END IF;
 PERFORM 1 FROM sophia.research_grants WHERE project_id=r.project_id FOR SHARE;
 why:=sophia.native_static_design_unusable(r);
 SELECT * INTO rt FROM sophia.runtime_instances WHERE project_id=r.project_id AND id=NEW.runtime_id;
 IF why IS NOT NULL OR rt.id IS DISTINCT FROM r.runtime_id OR rt.resource_id IS DISTINCT FROM r.resource_id OR rt.runtime_unit_id IS DISTINCT FROM r.runtime_unit_id THEN
  RAISE EXCEPTION 'Native static design delivery refused' USING ERRCODE='P0D03'; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION sophia.reconcile_native_static_design_denial(p_project uuid,p_outbox uuid,p_lease uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.outbox; c sophia.commands; r sophia.native_static_design_requests; b sophia.execution_bindings; why text; outcome jsonb; design_job uuid;
BEGIN
 IF NOT pg_has_role(session_user,'sophia_worker','member') THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO o FROM sophia.outbox WHERE project_id=p_project AND id=p_outbox FOR UPDATE;
 IF NOT FOUND OR o.state<>'dispatching' OR o.lease_token IS DISTINCT FROM p_lease OR o.lease_until<=clock_timestamp()
 THEN RAISE EXCEPTION 'Lease lost; reconcile before recording' USING ERRCODE='40001'; END IF;
 IF o.cleanup OR o.destination NOT IN ('native.create','native.resume','native.steer','native.input')
 THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT c FROM sophia.commands WHERE project_id=p_project AND id=o.command_id FOR UPDATE;
 SELECT * INTO STRICT b FROM sophia.execution_bindings WHERE project_id=p_project AND id=o.binding_id FOR UPDATE;
 r:=sophia.native_static_design_request_for_attempt(p_project,b.attempt_id);
 IF r.id IS NULL THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.research_grants WHERE project_id=r.project_id FOR SHARE;
 why:=sophia.native_static_design_unusable(r);
 IF b.resource_id<>r.resource_id OR b.runtime_unit_id<>r.runtime_unit_id THEN why:='the admitted native resource changed'; END IF;
 IF why IS NULL THEN RETURN sophia.defer_native_delivery(o,c,'native static design readiness changed'); END IF;
 outcome:=sophia.deny_native_delivery(o,c,why);
 IF o.destination='native.create' THEN
  SELECT id INTO design_job FROM sophia.jobs WHERE project_id=p_project AND command_id=c.id AND kind='design';
  IF design_job IS NOT NULL THEN PERFORM sophia.design_fail(p_project,design_job,'failed',why); END IF;
 END IF;
 RETURN outcome;
END $$;

CREATE OR REPLACE FUNCTION sophia.read_native_static_design(p_project uuid,p_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_static_design_requests;
BEGIN
 SELECT * INTO r FROM sophia.native_static_design_requests x
 WHERE x.project_id=p_project AND x.id=p_id AND x.actor_id=sophia.actor_id() AND x.base_request_id IS NULL;
 IF NOT sophia.native_static_design_request_visible(r) THEN RAISE EXCEPTION 'Native design request not found' USING ERRCODE='22023'; END IF;
 RETURN r.receipt;
END $$;

CREATE OR REPLACE FUNCTION sophia.start_native_static_design(p_project uuid,p_revision bigint,p_decision uuid,p_grant uuid,p_terms text,p_key text,p_allow_new boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.actor_id(); request_id uuid:=gen_random_uuid(); r sophia.native_static_design_requests;
 q sophia.native_static_design_grants; b jsonb; admission jsonb; receipt jsonb; t sophia.research_tasks;
 binding sophia.execution_bindings; authority jsonb; resource jsonb; source_digest text; checked_cap numeric(12,6); task_cap numeric(12,6);
 -- Both native contexts read the original question as well as their dedicated verified profiles; source words are data.
 question constant text:='Compare two consequential workflow directions from the accepted project Brief and its admitted sources. '
  ||'For each direction, state who acts first, the condition that permits the next action, what is handed over, and the practical trade-off. '
  ||'Cite the exact admitted source for each claim and flag what it does not establish. Keep example data visibly fictional. '
  ||'Prepare a static report with representative ready, waiting and eligible-after-handover frames at wide and narrow widths. '
  ||'Use clear static states and no fake controls. Review both alternatives from actual captures, independently of maker rationale, '
  ||'and attach exact source and capture evidence. Revise only material findings within the admitted scope.';
BEGIN
 IF a IS NULL OR NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 160 OR p_revision IS NULL OR p_revision<1
 OR p_decision IS NULL OR p_grant IS NULL OR NOT coalesce(p_terms ~ '^[0-9a-f]{64}$',false) THEN RAISE EXCEPTION 'Invalid native static design request' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 IF NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM sophia.native_static_design_requests WHERE project_id=p_project AND actor_id=a AND idempotency_key=p_key;
 IF FOUND THEN
  IF r.base_request_id IS NOT NULL OR r.brief_revision IS DISTINCT FROM p_revision OR r.decision_id IS DISTINCT FROM p_decision OR r.grant_id IS DISTINCT FROM p_grant
   OR r.terms_id IS DISTINCT FROM p_terms THEN
   RAISE EXCEPTION 'Idempotency key reused for another native design' USING ERRCODE='23505'; END IF;
  IF NOT sophia.native_static_design_request_visible(r) THEN RAISE EXCEPTION 'Native design request not found' USING ERRCODE='22023'; END IF;
  RETURN r.receipt;
 END IF;
 IF NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 IF p_allow_new IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'New native static design requests are unavailable' USING ERRCODE='P0D05'; END IF;
 b:=sophia.native_static_design_current_brief(p_project,p_revision,p_decision);
 PERFORM 1 FROM sophia.research_grants WHERE project_id=p_project FOR UPDATE;
 SELECT * INTO q FROM sophia.native_static_design_grants
  WHERE project_id=p_project AND id=p_grant AND actor_id=a FOR SHARE;
 IF b IS NULL OR NOT FOUND OR NOT sophia.native_static_design_grant_live(q) OR NOT sophia.native_static_design_ready(q) THEN
  RAISE EXCEPTION 'Native design terms changed. Refresh availability and confirm again' USING ERRCODE='P0D04'; END IF;
 checked_cap:=sophia.native_static_design_available_cap(q);
 authority:=sophia.native_static_design_authority(q);
 resource:=sophia.native_static_design_resource(q,checked_cap);
 IF checked_cap IS NULL OR checked_cap<=0 OR p_terms IS DISTINCT FROM sophia.native_static_design_terms_id(authority,b,resource) THEN
  RAISE EXCEPTION 'Native design terms changed. Refresh availability and confirm again' USING ERRCODE='P0D04'; END IF;
 admission:=sophia.admit_research_task(p_project,'native-static:'||request_id,NULL,
  jsonb_build_object('question',question,'outputs',jsonb_build_array('markdown'),
   'inputSourceIds',(SELECT jsonb_agg(x->'sourceId' ORDER BY n) FROM jsonb_array_elements(b->'sources') WITH ORDINALITY AS e(x,n)),
   'newRequest',true),'sophia-research-md-v1','research-sol-medium-v1');
 SELECT eb.* INTO STRICT binding FROM sophia.execution_bindings eb
 WHERE eb.project_id=p_project AND eb.attempt_id=(admission->>'attemptId')::uuid;
 IF binding.resource_id IS DISTINCT FROM q.resource_id OR binding.runtime_unit_id IS DISTINCT FROM q.runtime_unit_id
   OR NOT sophia.native_static_design_ready(q) THEN
  RAISE EXCEPTION 'Native design terms changed. Refresh availability and confirm again' USING ERRCODE='P0D04'; END IF;
 SELECT * INTO STRICT t FROM sophia.research_tasks WHERE project_id=p_project AND job_id=(admission->>'taskId')::uuid;
 UPDATE sophia.research_allowances SET cap_usd=least(cap_usd,checked_cap),
  headroom_usd=least(headroom_usd,trunc(least(cap_usd,checked_cap)/10,6)),max_searches=0,max_reads=0
 WHERE project_id=p_project AND id=t.allowance_id RETURNING cap_usd INTO STRICT task_cap;
 PERFORM sophia.request_research_design(p_project,t.job_id,
  '{"designer":{"role":"sophia-static-design-v1","route":"research-sol-medium-v1"},
    "reviewer":{"role":"sophia-static-review-v1","route":"research-sol-medium-v1"}}'::jsonb);
 IF task_cap IS DISTINCT FROM checked_cap THEN
  RAISE EXCEPTION 'Native design terms changed. Refresh availability and confirm again' USING ERRCODE='P0D04'; END IF;
 source_digest:=encode(sha256(convert_to((b->'sources')::text,'UTF8')),'hex');
 receipt:=jsonb_build_object('id',request_id,'taskId',t.job_id,'termsId',p_terms,'brief',b-'sources'-'decisionRevision',
  'sourceDigest',source_digest,'policies',authority->'producer'->'policies','resource',resource);
 INSERT INTO sophia.native_static_design_requests(project_id,id,actor_id,idempotency_key,grant_id,terms_id,authority,runtime_id,
  resource_id,resource_revision,runtime_unit_id,cap_usd,brief_revision,decision_id,decision_revision,frozen_sources,source_digest,
  task_id,goal_id,allowance_id,receipt)
 VALUES(p_project,request_id,a,p_key,p_grant,p_terms,authority,q.runtime_id,q.resource_id,q.resource_revision,q.runtime_unit_id,task_cap,
  p_revision,p_decision,(b->>'decisionRevision')::bigint,b->'sources',source_digest,t.job_id,(admission->>'goalId')::uuid,t.allowance_id,receipt);
 RETURN receipt;
END $$;

CREATE OR REPLACE FUNCTION sophia.research_rebuild(p_project uuid, j sophia.jobs, t sophia.research_tasks, g sophia.goals) RETURNS uuid LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE pr sophia.projects; old jsonb; manifest jsonb; kept jsonb; dropped integer; ctx sophia.source_objects; b sophia.execution_bindings;
 base_gone boolean; att uuid:=gen_random_uuid(); bnd uuid:=gen_random_uuid(); cmd uuid:=gen_random_uuid(); job uuid:=gen_random_uuid();
 cursor_value bigint;
BEGIN
 -- Source erasure must still commit. An M3 rebuild needs a new accepted Brief and confirmed admission.
 IF EXISTS(SELECT 1 FROM sophia.native_static_design_requests r WHERE r.project_id=p_project AND r.task_id IN (t.job_id,t.root_job_id)) THEN
  PERFORM sophia.design_goal_settle(p_project,g.id);
  RETURN NULL;
 END IF;
 SELECT * INTO pr FROM sophia.projects WHERE id=p_project;
 SELECT body::jsonb INTO old FROM sophia.source_texts WHERE project_id=p_project AND source_id=j.input_source_id;
 SELECT coalesce(jsonb_agg(i ORDER BY n) FILTER (WHERE ok),'[]'), count(*) FILTER (WHERE NOT ok) INTO kept, dropped FROM (
  SELECT i, n, NOT sophia.source_withdrawn(p_project,(i->>'sourceId')::uuid) AS ok
   FROM jsonb_array_elements(coalesce(old->'inputs','[]')) WITH ORDINALITY AS x(i,n)) y;
 base_gone:=old->'base'->>'sourceId' IS NOT NULL AND sophia.source_withdrawn(p_project,(old->'base'->>'sourceId')::uuid);
 manifest:=CASE WHEN base_gone THEN old-'base' ELSE old END||jsonb_build_object('taskId',job,'inputs',kept,
  'lineage',coalesce(old->'lineage','{}')||jsonb_build_object('rebuiltFromTaskId',j.id),
  'withdrawnInputs',coalesce((old->>'withdrawnInputs')::integer,0)+dropped);
 IF base_gone THEN manifest:=manifest||jsonb_build_object('withdrawnBase',true); END IF;
 ctx:=sophia.put_text_source(p_project,t.actor_id,'application/json',jsonb_pretty(manifest));
 INSERT INTO sophia.source_dependencies(project_id,source_id,derived_source_id) VALUES(p_project,t.question_source_id,ctx.id);
 INSERT INTO sophia.source_dependencies(project_id,source_id,derived_source_id)
  SELECT p_project,(i->>'sourceId')::uuid,ctx.id FROM jsonb_array_elements(kept) i ON CONFLICT DO NOTHING;
 INSERT INTO sophia.context_manifests(project_id,body_source_id,audience_revision,eligibility_revision,state)
 VALUES(p_project,ctx.id,pr.audience_revision,pr.eligibility_revision,'eligible');
 SELECT * INTO b FROM sophia.execution_bindings WHERE project_id=p_project AND attempt_id=j.attempt_id ORDER BY id LIMIT 1;
 INSERT INTO sophia.work_attempts(project_id,id,goal_id,goal_revision,authority_epoch,context_source_id,state)
 VALUES(p_project,att,g.id,g.revision,g.authority_epoch,ctx.id,'admitted');
 INSERT INTO sophia.execution_bindings(project_id,id,attempt_id,resource_id,native_session_id,runtime_unit_id,continuation_owner,state)
 VALUES(p_project,bnd,att,b.resource_id,'sophia-'||att,b.runtime_unit_id,'sophia_episode','created');
 INSERT INTO sophia.commands(project_id,id,actor_id,goal_id,goal_revision,authority_epoch,kind,idempotency_key,semantic_request,body_source_id,state)
 VALUES(p_project,cmd,t.actor_id,g.id,g.revision,g.authority_epoch,'native_task','rebuild:'||j.id,
  jsonb_build_object('kind','research','rebuiltFromTaskId',j.id),t.question_source_id,'admitted');
 INSERT INTO sophia.jobs(project_id,id,kind,input_source_id,command_id,attempt_id,state,artifact_id)
 VALUES(p_project,job,'research',ctx.id,cmd,att,'pending',j.artifact_id);
 INSERT INTO sophia.research_tasks(project_id,job_id,root_job_id,amends_job_id,allowance_id,actor_id,exchange_id,role,route,
  question_source_id,urls,rebuilt_from_job_id)
 VALUES(p_project,job,t.root_job_id,t.amends_job_id,t.allowance_id,t.actor_id,t.exchange_id,t.role,t.route,t.question_source_id,t.urls,j.id);
 -- 0100: a contributed task's rebuild keeps the original frozen funding binding (never project funding by omission).
 PERFORM sophia.contribution_rebuild_bind(p_project,j.id,job);
 IF g.status IN ('ready','running','checking') THEN
  INSERT INTO sophia.outbox(project_id,command_id,destination,destination_key,binding_id,goal_id,authority_epoch)
  VALUES(p_project,cmd,'native.create','binding/'||bnd,bnd,g.id,g.authority_epoch);
 END IF;
 cursor_value:=sophia.emit_service_event(p_project,'native_task.admitted','job',job,1,'native_task.rebuilt',jsonb_build_array(g.id,cmd,ctx.id));
 UPDATE sophia.commands SET receipt=jsonb_build_object('taskId',job,'commandId',cmd,'goalId',g.id,'attemptId',att,'projectId',p_project,
  'kind','research','stage','admitted','cursor',cursor_value::text,'goalRevision',g.revision,'authorityEpoch',g.authority_epoch,
  'contextSourceId',ctx.id) WHERE project_id=p_project AND id=cmd;
 RETURN job;
END $$;

REVOKE ALL ON FUNCTION sophia.native_static_design_feedback_target(sophia.native_static_design_requests,jsonb,boolean),
 sophia.native_static_design_feedback_receipt(sophia.native_static_design_feedback),
 sophia.native_static_design_feedback_eligible(sophia.native_static_design_requests,sophia.native_static_design_feedback,boolean),
 sophia.native_static_design_revision_terms(sophia.native_static_design_grants,sophia.native_static_design_feedback,jsonb,jsonb),
 sophia.native_static_design_revision_brief(sophia.native_static_design_requests,sophia.native_static_design_feedback,bigint,uuid),
 sophia.native_static_design_revision_visible(sophia.native_static_design_requests),
 sophia.native_static_design_request_for_attempt(uuid,uuid),
 sophia.native_static_design_revision_current(sophia.native_static_design_requests),
 sophia.research_publish(sophia.research_scope,text,jsonb),sophia.design_publish(uuid,uuid,text,text[]),
 sophia.read_native_static_design_feedback(uuid,uuid),sophia.record_native_static_design_feedback(uuid,uuid,text,jsonb,text),
 sophia.preflight_native_static_design_revision(uuid,uuid,uuid,bigint,uuid),sophia.read_native_static_design_revision(uuid,uuid,uuid),
 sophia.start_native_static_design_revision(uuid,uuid,uuid,bigint,uuid,uuid,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_native_static_design_feedback(uuid,uuid),
 sophia.record_native_static_design_feedback(uuid,uuid,text,jsonb,text),sophia.preflight_native_static_design_revision(uuid,uuid,uuid,bigint,uuid),
 sophia.read_native_static_design_revision(uuid,uuid,uuid),
 sophia.start_native_static_design_revision(uuid,uuid,uuid,bigint,uuid,uuid,text,text,boolean) TO sophia_api;
COMMIT;
