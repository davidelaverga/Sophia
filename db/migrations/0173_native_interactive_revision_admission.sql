-- A92: separately qualified Finch child admission on the existing native work and accounting path.
BEGIN;

CREATE FUNCTION sophia.native_interactive_revision_tool_digest() RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT 'sha256:fd19ee45d75dffee692c71a41f1e2313dd1b8312e92cea2b8e41009a5ae89371'::text
$$;

ALTER TABLE sophia.native_interactive_grants DROP CONSTRAINT native_interactive_grants_tool_digest_check;
ALTER TABLE sophia.native_interactive_grants ADD CHECK(tool_digest IN (
 'sha256:c3ea7542af1155411a5a40896d7a785204998698f368c11313ac6c24b63b4d49',
 'sha256:2f4268fde7a76fc0ddbff767d5487982f42a56760ac569b74a079bd750b412ce',
 sophia.native_interactive_revision_tool_digest()));
DROP INDEX sophia.native_interactive_one_grant;
CREATE UNIQUE INDEX native_interactive_one_grant ON sophia.native_interactive_grants
 (project_id,actor_id,(tool_digest=sophia.native_interactive_revision_tool_digest()))
 WHERE revoked_at IS NULL AND egress_revoked_at IS NULL;

-- This approval releases the exact saved feedback and names one complete A91 fingerprint.
-- Each of the Brief and parent file identities also needs the existing exact-source release.
CREATE TABLE sophia.native_interactive_revision_releases (
 project_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 grant_id uuid NOT NULL,
 binding_sha256 text NOT NULL CHECK(binding_sha256 ~ '^[0-9a-f]{64}$'),
 feedback_id uuid NOT NULL REFERENCES sophia.managed_explore_feedback(id),
 release_evidence_ref text NOT NULL UNIQUE CHECK(length(btrim(release_evidence_ref)) BETWEEN 1 AND 300),
 revoked_at timestamptz,
 PRIMARY KEY(project_id,id),
 UNIQUE(project_id,grant_id,binding_sha256),
 FOREIGN KEY(project_id,grant_id) REFERENCES sophia.native_interactive_grants(project_id,id)
);

CREATE TABLE sophia.native_interactive_revisions (
 project_id uuid NOT NULL,
 run_id uuid NOT NULL,
 session_id uuid NOT NULL,
 parent_version_id uuid NOT NULL,
 direction_id uuid NOT NULL,
 binding_sha256 text NOT NULL CHECK(binding_sha256 ~ '^[0-9a-f]{64}$'),
 binding jsonb NOT NULL,
 release_binding jsonb NOT NULL,
 PRIMARY KEY(project_id,run_id),
 FOREIGN KEY(project_id,run_id) REFERENCES sophia.native_interactive_runs(project_id,id),
 FOREIGN KEY(project_id,session_id,parent_version_id) REFERENCES sophia.managed_explore_versions(project_id,session_id,id),
 FOREIGN KEY(project_id,session_id,direction_id) REFERENCES sophia.managed_explore_directions(project_id,session_id,id)
);
CREATE INDEX native_interactive_revision_target ON sophia.native_interactive_revisions(project_id,session_id,parent_version_id,direction_id);
ALTER TABLE sophia.native_interactive_revision_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.native_interactive_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.native_interactive_revision_releases,sophia.native_interactive_revisions FROM PUBLIC,sophia_api,sophia_worker;

CREATE FUNCTION sophia.guard_native_interactive_revision_binding() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF TG_OP='UPDATE' AND TG_TABLE_NAME='native_interactive_revision_releases' AND
  (to_jsonb(OLD)-'revoked_at')=(to_jsonb(NEW)-'revoked_at') AND
  ((to_jsonb(OLD)->>'revoked_at') IS NULL OR (to_jsonb(OLD)->>'revoked_at') IS NOT DISTINCT FROM (to_jsonb(NEW)->>'revoked_at'))
 THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Native revision bindings are immutable and releases can only be revoked' USING ERRCODE='55000';
END $$;
CREATE TRIGGER native_interactive_revision_immutable BEFORE UPDATE OR DELETE ON sophia.native_interactive_revisions
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_revision_binding();
CREATE TRIGGER native_interactive_revision_release_immutable BEFORE UPDATE OR DELETE ON sophia.native_interactive_revision_releases
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_revision_binding();

CREATE OR REPLACE FUNCTION sophia.native_interactive_role(q sophia.native_interactive_grants) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('id','sophia-'||policy.slot,'route',policy.slot,
  'presetDigest','sha256:'||encode(sha256(convert_to(concat_ws(E'\n',
   policy.profile,q.preset_digest,q.executor_digest,q.route_digest,q.tool_digest,q.egress_digest,q.sandbox_digest,q.provider,q.model),'UTF8')),'hex'))
 FROM (SELECT CASE WHEN q.tool_digest=sophia.native_interactive_revision_tool_digest()
    THEN 'native-interactive-revision-v1' ELSE 'native-interactive-v1' END AS slot,
  CASE WHEN q.tool_digest=sophia.native_interactive_revision_tool_digest()
    THEN 'sophia.native-interactive-revision-profile.v1' ELSE 'sophia.native-interactive-profile.v1' END AS profile) policy
$$;

-- Reuse the A91 resolver and its fingerprint at the signed quote and admission boundaries.
CREATE FUNCTION sophia.native_interactive_revision_request(p_hash text,p_binding jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('bindingSha256',p_hash,'feedbackId',p_binding->'feedback'->'id',
  'expectedLineageRevision',p_binding->'lineageRevision','missionRevision',p_binding->'brief'->'missionRevision',
  'decisionId',p_binding->'brief'->'decisionId','decisionRevision',p_binding->'brief'->'decisionRevision',
  'entrySha256',p_binding->'parent'->'entrySha256','manifestSha256',p_binding->'parent'->'manifestSha256')
$$;

CREATE FUNCTION sophia.resolve_native_interactive_revision(p_project uuid,p_session uuid,p_version uuid,p_request jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE target jsonb;
BEGIN
 target:=sophia.read_native_interactive_revision_preflight(p_project,p_session,p_version,
  sophia.uuid_or_null(p_request->>'feedbackId'),(p_request->>'expectedLineageRevision')::bigint,
  (p_request->>'missionRevision')::bigint,sophia.uuid_or_null(p_request->>'decisionId'),
  (p_request->>'decisionRevision')::bigint,p_request->>'manifestSha256',p_request->>'entrySha256');
 IF (p_request-ARRAY['grantId','termsId']) IS DISTINCT FROM
  sophia.native_interactive_revision_request(target->>'bindingSha256',target->'binding') THEN
  RAISE EXCEPTION 'Stale Finch revision binding' USING ERRCODE='40001';
 END IF;
 RETURN target->'binding';
END $$;

CREATE FUNCTION sophia.native_interactive_revision_file_sources(p_binding jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('sources',jsonb_agg(jsonb_build_object('sourceId',file->'sourceId','sha256',file->'sha256')
   ORDER BY file->>'sourceId'))
 FROM jsonb_each(p_binding->'parent'->'files') AS f(role,file)
$$;

CREATE FUNCTION sophia.native_interactive_revision_released(q sophia.native_interactive_grants,p_hash text,p_binding jsonb)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('feedbackReleaseId',r.id,'parentReleases',files.released)
 FROM sophia.native_interactive_revision_releases r
 CROSS JOIN LATERAL (SELECT sophia.native_interactive_releases(q,sophia.native_interactive_revision_file_sources(p_binding)) AS released) files
 WHERE (r.project_id,r.grant_id,r.binding_sha256)=(q.project_id,q.id,p_hash)
  AND r.feedback_id=sophia.uuid_or_null(p_binding->'feedback'->>'id')
  AND r.revoked_at IS NULL AND files.released IS NOT NULL
$$;

-- Reopen the exact historical target even when it is superseded, while still respecting current
-- membership, parent display/revocation, frozen Brief visibility and immutable feedback bytes.
CREATE FUNCTION sophia.native_interactive_revision_target_visible(p_project uuid,p_actor uuid,p_binding jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.managed_explore_versions v
  JOIN sophia.managed_explore_feedback f ON (f.project_id,f.session_id,f.version_id,f.actor_id)=
   (v.project_id,v.session_id,v.id,p_actor)
  CROSS JOIN LATERAL sophia.managed_explore_verified_package(v,p_actor) p
  WHERE (v.project_id,v.session_id,v.id,v.direction_id)=(p_project,
   (p_binding->'parent'->>'sessionId')::uuid,(p_binding->'parent'->>'versionId')::uuid,(p_binding->'parent'->>'directionId')::uuid)
  AND sophia.native_interactive_display_allowed(p_project,p.native_run_id,p_actor)
  AND (p.native_run_id,v.entry_sha256,v.manifest_sha256,p.manifest_sha256)=
   ((p_binding->'parent'->>'runId')::uuid,p_binding->'parent'->>'entrySha256',p_binding->'parent'->>'manifestSha256',
    p_binding->'parent'->>'packageSha256')
  AND f.id=(p_binding->'feedback'->>'id')::uuid
  AND sophia.managed_explore_feedback_receipt(f)-'text'=p_binding->'feedback'
  AND encode(sha256(convert_to(f.body,'UTF8')),'hex')=p_binding->>'feedbackBodySha256'
  AND sophia.native_static_design_sources_visible(p_project,p_binding->'brief'->'sources'))
$$;

CREATE FUNCTION sophia.lock_native_interactive_revision_inputs(p_project uuid,p_grant uuid,p_hash text,p_binding jsonb) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE parent sophia.native_interactive_runs;
 files jsonb:=sophia.native_interactive_revision_file_sources(p_binding);
BEGIN
 IF p_binding IS NULL THEN RETURN; END IF;
 SELECT * INTO STRICT parent FROM sophia.native_interactive_runs
 WHERE (project_id,id)=(p_project,(p_binding->'parent'->>'runId')::uuid);
 PERFORM sophia.lock_native_interactive_result_inputs(parent);
 PERFORM sophia.lock_native_interactive_releases(p_project,parent.grant_id,p_binding->'brief');
 PERFORM sophia.lock_native_interactive_releases(p_project,p_grant,files);
 PERFORM sophia.lock_native_interactive_releases(p_project,p_grant,p_binding->'brief');
 PERFORM 1 FROM sophia.native_interactive_revision_releases WHERE
  (project_id,grant_id,binding_sha256)=(p_project,p_grant,p_hash) FOR SHARE;
 PERFORM 1 FROM sophia.source_objects WHERE project_id=p_project AND id IN (
  SELECT (input->>'sourceId')::uuid FROM jsonb_array_elements((p_binding->'brief'->'sources')||(files->'sources')) AS input
 ) ORDER BY id FOR SHARE;
END $$;

-- Pending, running and unresolved children commit their ceilings for fresh child quotes.
-- On terminal settlement use what the canonical allowance actually committed.
CREATE FUNCTION sophia.native_interactive_revision_commitment(p_project uuid,p_budget uuid) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT coalesce(sum(CASE WHEN child.run_id IS NOT NULL AND task.state IN ('pending','running','outcome_unknown')
  THEN greatest(a.cap_usd,a.reserved_usd+a.spent_usd+a.uncertain_usd)
  ELSE a.reserved_usd+a.spent_usd+a.uncertain_usd END),0)
 FROM sophia.research_allowances a
 LEFT JOIN sophia.native_interactive_runs run ON (run.project_id,run.allowance_id)=(a.project_id,a.id)
 LEFT JOIN sophia.native_interactive_grants q ON (q.project_id,q.id)=(run.project_id,run.grant_id)
 LEFT JOIN sophia.native_interactive_revisions child ON (child.project_id,child.run_id)=(run.project_id,run.id)
 LEFT JOIN sophia.jobs task ON (task.project_id,task.id)=(a.project_id,a.root_job_id)
 WHERE a.project_id=p_project AND (p_budget IS NULL OR q.budget_id=p_budget)
$$;

CREATE FUNCTION sophia.native_interactive_revision_in_flight(p_project uuid,p_binding jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(SELECT 1 FROM sophia.native_interactive_revisions child
 JOIN sophia.native_interactive_runs run ON (run.project_id,run.id)=(child.project_id,child.run_id)
 JOIN sophia.jobs job ON (job.project_id,job.id)=(run.project_id,run.task_id)
 WHERE (child.project_id,child.session_id,child.parent_version_id,child.direction_id)=(p_project,
  (p_binding->'parent'->>'sessionId')::uuid,(p_binding->'parent'->>'versionId')::uuid,(p_binding->'parent'->>'directionId')::uuid)
  AND job.state IN ('pending','running','outcome_unknown'))
$$;

CREATE FUNCTION sophia.native_interactive_revision_terms(q sophia.native_interactive_grants,rt sophia.runtime_instances,
 p_hash text,p_binding jsonb,p_releases jsonb,p_brief_releases jsonb) RETURNS jsonb
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia SET TimeZone='UTC' AS $$
 SELECT jsonb_build_object('bindingSha256',p_hash,'resource',resource,'termsId',encode(sha256(convert_to(
  sophia.managed_explore_canonical_json(jsonb_build_array('sophia.native-interactive-revision-terms.v1',
   p_hash,p_releases,p_brief_releases,resource,to_jsonb(q),to_jsonb(b),
   g.task_cap_usd,g.total_cap_usd,g.source_policy,rt.lease_id)),'UTF8')),'hex'))
 FROM sophia.research_grants g
 JOIN sophia.native_interactive_budgets b ON (b.project_id,b.id)=(g.project_id,q.budget_id)
 JOIN sophia.executor_resources e ON (e.project_id,e.id)=(g.project_id,q.resource_id)
 CROSS JOIN LATERAL (SELECT least(q.cap_usd,g.task_cap_usd,
  b.cap_usd-sophia.native_interactive_revision_commitment(q.project_id,b.id),
  g.total_cap_usd-sophia.native_interactive_revision_commitment(q.project_id,NULL)+sophia.contribution_project_committed(q.project_id))
  ::numeric(12,6) AS cap) capacity
 CROSS JOIN LATERAL (SELECT jsonb_build_object('grantId',q.id,'resourceId',q.resource_id,'resourceRevision',q.resource_revision,
  'runtimeUnitId',q.runtime_unit_id,'label',left(e.label,300),'roleId','sophia-native-interactive-revision-v1',
  'routeId','native-interactive-revision-v1','provider',q.provider,'model',q.model,'payerLabel',btrim(q.payer_label),
  'capUsd',cap::text,'currency','USD','egress','model-only-v1','routeDigest',q.route_digest,'toolDigest',q.tool_digest,
  'egressDigest',q.egress_digest,'sandboxDigest',q.sandbox_digest) AS resource) advertised
 WHERE g.project_id=q.project_id AND cap>0 AND p_releases IS NOT NULL AND p_brief_releases IS NOT NULL
  AND q.tool_digest=sophia.native_interactive_revision_tool_digest() AND sophia.native_interactive_qualified(q,rt)
  AND NOT sophia.native_interactive_revision_in_flight(q.project_id,p_binding)
$$;

CREATE FUNCTION sophia.quote_native_interactive_revision(p_project uuid,p_session uuid,p_version uuid,p_request jsonb,p_enabled boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE q sophia.native_interactive_grants; rt sophia.runtime_instances; target jsonb; terms jsonb;
 hash text:=p_request->>'bindingSha256';
BEGIN
 IF p_request ?| ARRAY['grantId','termsId'] THEN
  RAISE EXCEPTION 'Invalid native revision quote request' USING ERRCODE='22023'; END IF;
 target:=sophia.resolve_native_interactive_revision(p_project,p_session,p_version,p_request);
 IF p_enabled IS TRUE THEN
  SELECT * INTO q FROM sophia.native_interactive_grants WHERE (project_id,actor_id)=(p_project,sophia.actor_id())
   AND tool_digest=sophia.native_interactive_revision_tool_digest() AND revoked_at IS NULL AND egress_revoked_at IS NULL;
  IF FOUND THEN
   SELECT * INTO rt FROM sophia.runtime_instances WHERE (project_id,id)=(p_project,q.runtime_id);
   terms:=sophia.native_interactive_revision_terms(q,rt,hash,target,
    sophia.native_interactive_revision_released(q,hash,target),sophia.native_interactive_releases(q,target->'brief'));
  END IF;
 END IF;
 RETURN coalesce(terms||'{"state":"ready"}'::jsonb,'{"state":"unavailable"}'::jsonb);
END $$;

CREATE FUNCTION sophia.start_native_interactive_revision(p_project uuid,p_session uuid,p_version uuid,p_request jsonb,
 p_key text,p_enabled boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE actor uuid:=sophia.actor_id(); pr sophia.projects; q sophia.native_interactive_grants; rt sophia.runtime_instances;
 prior sophia.native_interactive_runs; child sophia.native_interactive_revisions;
 target jsonb; brief jsonb; releases jsonb; brief_releases jsonb; terms jsonb; receipt jsonb; packet sophia.source_objects;
 hash text:=p_request->>'bindingSha256'; grant_id uuid:=sophia.uuid_or_null(p_request->>'grantId');
 run uuid:=gen_random_uuid(); task uuid:=gen_random_uuid(); goal uuid:=gen_random_uuid(); attempt uuid:=gen_random_uuid();
 binding_id uuid:=gen_random_uuid(); command uuid:=gen_random_uuid(); allowance uuid:=gen_random_uuid();
BEGIN
 IF actor IS NULL OR NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 160 OR grant_id IS NULL
  OR NOT coalesce(hash ~ '^[0-9a-f]{64}$' AND p_request->>'termsId' ~ '^[0-9a-f]{64}$',false) THEN
  RAISE EXCEPTION 'Invalid native revision start' USING ERRCODE='22023'; END IF;
 SELECT * INTO pr FROM sophia.projects WHERE id=p_project FOR UPDATE;
 IF NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 SELECT * INTO prior FROM sophia.native_interactive_runs WHERE (project_id,actor_id,idempotency_key)=(p_project,actor,p_key);
 IF FOUND THEN
  SELECT * INTO child FROM sophia.native_interactive_revisions WHERE (project_id,run_id)=(p_project,prior.id);
  IF child.run_id IS NULL THEN RAISE EXCEPTION 'Idempotency key reused for another native interactive run' USING ERRCODE='23505'; END IF;
  PERFORM sophia.lock_native_interactive_revision_inputs(p_project,prior.grant_id,child.binding_sha256,child.binding);
  IF NOT sophia.native_interactive_revision_target_visible(p_project,actor,child.binding) THEN
   RAISE EXCEPTION 'Native revision target not found' USING ERRCODE='22023'; END IF;
  IF (p_session,p_version,p_request) IS DISTINCT FROM (child.session_id,child.parent_version_id,
   sophia.native_interactive_revision_request(child.binding_sha256,child.binding)
    ||jsonb_build_object('grantId',prior.grant_id,'termsId',prior.terms_id)) THEN
   RAISE EXCEPTION 'Idempotency key reused for a different native revision' USING ERRCODE='23505'; END IF;
  RETURN prior.receipt;
 END IF;

 IF p_enabled IS DISTINCT FROM true THEN RAISE EXCEPTION 'Native revision admission is unavailable' USING ERRCODE='P0D05'; END IF;
 PERFORM 1 FROM sophia.research_grants WHERE project_id=p_project FOR UPDATE;
 SELECT * INTO q FROM sophia.native_interactive_grants g WHERE (g.project_id,g.id,g.actor_id)=(p_project,grant_id,actor) FOR SHARE;
 SELECT * INTO rt FROM sophia.runtime_instances WHERE (project_id,id)=(p_project,q.runtime_id) FOR SHARE;
 PERFORM 1 FROM sophia.executor_resources WHERE (project_id,id)=(p_project,q.resource_id) FOR SHARE;
 target:=sophia.resolve_native_interactive_revision(p_project,p_session,p_version,p_request);
 PERFORM sophia.lock_native_interactive_revision_inputs(p_project,q.id,hash,target);
 target:=sophia.resolve_native_interactive_revision(p_project,p_session,p_version,p_request);
 brief:=target->'brief';
 releases:=sophia.native_interactive_revision_released(q,hash,target);
 brief_releases:=sophia.native_interactive_releases(q,brief);
 terms:=sophia.native_interactive_revision_terms(q,rt,hash,target,releases,brief_releases);
 IF terms->>'termsId' IS DISTINCT FROM p_request->>'termsId' THEN
  RAISE EXCEPTION 'Stale native revision terms, releases, qualification or lineage' USING ERRCODE='40001'; END IF;

 receipt:=terms||jsonb_build_object('id',run,'projectId',p_project,'actorId',actor,'taskId',task,'goalId',goal,
  'attemptId',attempt,'stage','admitted','sessionId',p_session,'parentVersionId',p_version,'directionId',target->'parent'->'directionId');
 packet:=sophia.put_text_source(p_project,actor,'application/json',
  jsonb_build_object('schema','sophia.native-interactive-revision-inputs.v1','runId',run,'bindingSha256',hash,'brief',brief)::text);
 INSERT INTO sophia.source_dependencies(project_id,source_id,derived_source_id)
  SELECT p_project,(f->>'sourceId')::uuid,packet.id FROM jsonb_array_elements(brief->'sources') f;
 INSERT INTO sophia.context_manifests(project_id,body_source_id,audience_revision,eligibility_revision,state)
  VALUES(p_project,packet.id,pr.audience_revision,pr.eligibility_revision,'eligible');
 INSERT INTO sophia.goals(project_id,id,title,outcome,criteria,mission_revision,status)
  VALUES(p_project,goal,'Revise the Finch Explore prototype','A Finch B2 draft of the same Explore artifact',
   '[{"id":"frozen-inputs","description":"Use the accepted Brief and exact saved Finch B1 feedback","required":true,"verification":"human_review"}]',
   (brief->>'missionRevision')::bigint,'ready');
 INSERT INTO sophia.work_attempts(project_id,id,goal_id,goal_revision,authority_epoch,context_source_id,state)
  VALUES(p_project,attempt,goal,1,1,packet.id,'admitted');
 INSERT INTO sophia.execution_bindings(project_id,id,attempt_id,resource_id,native_session_id,runtime_unit_id,continuation_owner,state)
  VALUES(p_project,binding_id,attempt,q.resource_id,'sophia-'||attempt,q.runtime_unit_id,'sophia_episode','created');
 INSERT INTO sophia.commands(project_id,id,actor_id,goal_id,goal_revision,authority_epoch,kind,idempotency_key,semantic_request,state)
  VALUES(p_project,command,actor,goal,1,1,'native_task','native-interactive:'||run,
   jsonb_build_object('kind','native_interactive','runId',run),'admitted');
 INSERT INTO sophia.jobs(project_id,id,kind,input_source_id,command_id,attempt_id,state)
  VALUES(p_project,task,'native_interactive',packet.id,command,attempt,'pending');
 INSERT INTO sophia.research_allowances(project_id,id,root_job_id,cap_usd,headroom_usd,source_policy,max_searches,max_reads)
  VALUES(p_project,allowance,task,(terms->'resource'->>'capUsd')::numeric,0,'native-interactive-inputs-v1',0,0);
 INSERT INTO sophia.native_interactive_runs VALUES(p_project,run,actor,p_key,q.id,rt.lease_id,goal,attempt,task,allowance,
  brief,brief_releases,p_request->>'termsId',receipt);
 -- Keep the receipt metadata and digest here; the runtime reads the exact text from the original A81 row.
 INSERT INTO sophia.native_interactive_revisions VALUES(p_project,run,p_session,p_version,
  (target->'parent'->>'directionId')::uuid,hash,target#-'{feedback,text}',releases);
 INSERT INTO sophia.outbox(project_id,command_id,destination,destination_key,binding_id,goal_id,authority_epoch)
  VALUES(p_project,command,'native.create','binding/'||binding_id,binding_id,goal,1);
 PERFORM sophia.emit_service_event(p_project,'native_task.admitted','job',task,1,'native_task.native_interactive');
 RETURN receipt;
END $$;

-- The signer for runtime/worker checks is the stored actor, never a request field.
CREATE FUNCTION sophia.native_interactive_revision_current(r sophia.native_interactive_runs,q sophia.native_interactive_grants)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.native_interactive_revisions c
  JOIN sophia.native_interactive_runs root ON (root.project_id,root.id)=(c.project_id,(c.binding->'parent'->>'runId')::uuid)
  JOIN sophia.native_interactive_grants parent_grant ON (parent_grant.project_id,parent_grant.id)=(root.project_id,root.grant_id)
  JOIN sophia.native_interactive_budgets b ON (b.project_id,b.id)=(q.project_id,q.budget_id)
  JOIN sophia.research_grants g ON g.project_id=q.project_id
  JOIN sophia.research_allowances a ON (a.project_id,a.id)=(r.project_id,r.allowance_id)
  WHERE (c.project_id,c.run_id)=(r.project_id,r.id)
    AND sophia.native_interactive_revision_target_visible(r.project_id,r.actor_id,c.binding)
    AND (SELECT max(number) FROM sophia.managed_explore_versions WHERE (project_id,session_id)=(c.project_id,c.session_id))
       =(c.binding->>'lineageRevision')::bigint
    AND sophia.native_interactive_releases(parent_grant,r.brief)=c.binding->'briefSourceReleases'
    AND sophia.native_interactive_revision_released(q,c.binding_sha256,c.binding)=c.release_binding
    AND a.cap_usd=(r.receipt->'resource'->>'capUsd')::numeric AND a.cap_usd<=least(q.cap_usd,g.task_cap_usd)
    AND a.headroom_usd=0 AND a.overrun_usd<=a.reconciled_overrun_usd
    AND sophia.native_interactive_revision_commitment(r.project_id,b.id)<=b.cap_usd
    AND sophia.native_interactive_revision_commitment(r.project_id,NULL)<=g.total_cap_usd+sophia.contribution_project_committed(r.project_id)
 )
$$;

CREATE FUNCTION sophia.lock_admitted_native_interactive_revision(r sophia.native_interactive_runs) RETURNS void
LANGUAGE sql SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.lock_native_interactive_revision_inputs(c.project_id,r.grant_id,c.binding_sha256,c.binding)
 FROM sophia.native_interactive_revisions c WHERE (c.project_id,c.run_id)=(r.project_id,r.id)
$$;

CREATE OR REPLACE FUNCTION sophia.native_interactive_visible(r sophia.native_interactive_runs) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT coalesce(r.id IS NOT NULL AND r.actor_id=sophia.actor_id() AND sophia.is_member(r.project_id)
  AND sophia.native_static_design_sources_visible(r.project_id,r.brief->'sources')
  AND NOT EXISTS(SELECT 1 FROM sophia.native_interactive_revisions child
   WHERE (child.project_id,child.run_id)=(r.project_id,r.id)
    AND NOT sophia.native_interactive_revision_target_visible(r.project_id,r.actor_id,child.binding)),false)
$$;

-- Extend the incumbent dispatcher, runtime poll fence, and accounting reads via their existing helpers.
-- Fail installation if the expected A88–A90 seams have changed.
DO $$
DECLARE def text; anchor text;
BEGIN
 def:=pg_get_functiondef('sophia.native_interactive_qualified(sophia.native_interactive_grants,sophia.runtime_instances)'::regprocedure);
 anchor:=$a$advertised->>'id'='sophia-native-interactive-v1'$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A88 installation role seam'; END IF;
 EXECUTE replace(def,anchor,$a$advertised->>'id'=(sophia.native_interactive_role(q)->>'id')$a$);

 def:=pg_get_functiondef('sophia.read_native_interactive_preflight(uuid,boolean)'::regprocedure);
 anchor:=$a$AND revoked_at IS NULL AND egress_revoked_at IS NULL$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A88 root grant seam'; END IF;
 EXECUTE replace(def,anchor,anchor||$a$ AND tool_digest<>sophia.native_interactive_revision_tool_digest()$a$);

 def:=pg_get_functiondef('sophia.start_native_interactive(uuid,bigint,uuid,bigint,uuid,text,text,boolean)'::regprocedure);
 anchor:=$a$OR NOT sophia.native_interactive_qualified(q,rt) THEN$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A88 root admission seam'; END IF;
 def:=replace(def,anchor,'OR q.tool_digest=sophia.native_interactive_revision_tool_digest() '||anchor);
 anchor:=$a$IF (r.brief->>'missionRevision'$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A88 root replay seam'; END IF;
 EXECUTE replace(def,anchor,$a$IF EXISTS(SELECT 1 FROM sophia.native_interactive_revisions child WHERE (child.project_id,child.run_id)=(r.project_id,r.id))
   OR (r.brief->>'missionRevision'$a$);

 def:=pg_get_functiondef('sophia.read_native_interactive(uuid,uuid)'::regprocedure);
 anchor:=$a$IF NOT sophia.native_interactive_visible(r) THEN$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A88 root receipt seam'; END IF;
 EXECUTE replace(def,anchor,$a$IF NOT sophia.native_interactive_visible(r)
  OR EXISTS(SELECT 1 FROM sophia.native_interactive_revisions child WHERE (child.project_id,child.run_id)=(r.project_id,r.id)) THEN$a$);

 def:=pg_get_functiondef('sophia.native_interactive_current(sophia.native_interactive_runs,sophia.runtime_instances)'::regprocedure);
 anchor:=$a$AND sophia.native_interactive_releases(q,r.brief)=r.source_releases$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A88 live authority seam'; END IF;
 EXECUTE replace(def,anchor,anchor||$a$
  AND (q.tool_digest<>sophia.native_interactive_revision_tool_digest() OR sophia.native_interactive_revision_current(r,q))$a$);

 def:=pg_get_functiondef('sophia.native_interactive_delivery_ineligible(sophia.outbox,sophia.execution_bindings,sophia.runtime_instances)'::regprocedure);
 anchor:=$a$ IF NOT coalesce(sophia.native_interactive_current(r,rt),false) THEN$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A88 dispatch authority seam'; END IF;
 EXECUTE replace(def,anchor,$a$ PERFORM sophia.lock_admitted_native_interactive_revision(r);
$a$||anchor);

 def:=pg_get_functiondef('sophia.guard_native_interactive_command()'::regprocedure);
 anchor:=$a$ IF tool<>sophia.native_interactive_tool_digest() THEN$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A90 create payload seam'; END IF;
 EXECUTE replace(def,anchor,$a$ IF tool=sophia.native_interactive_revision_tool_digest() THEN
  SELECT jsonb_build_object('role','sophia-native-interactive-revision-v1','route','native-interactive-revision-v1',
   'interactiveToolDigest',tool,'interactiveRevisionBindingSha256',binding_sha256) INTO STRICT payload
  FROM sophia.native_interactive_revisions WHERE (project_id,run_id)=(r.project_id,r.id);
 ELSIF tool<>sophia.native_interactive_tool_digest() THEN$a$);

 def:=pg_get_functiondef('sophia.native_interactive_runtime_scope(bytea,text,text,jsonb,boolean)'::regprocedure);
 anchor:=$a$ IF NOT coalesce(sophia.native_interactive_current(r,rt),false) OR NOT EXISTS($a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A88 runtime authority seam'; END IF;
 EXECUTE replace(def,anchor,$a$ IF q.tool_digest=sophia.native_interactive_revision_tool_digest() THEN
  PERFORM sophia.lock_admitted_native_interactive_revision(r);
  IF NOT EXISTS(SELECT 1 FROM sophia.runtime_commands cmd
   JOIN sophia.runtime_receipts rr ON (rr.project_id,rr.runtime_command_id)=(cmd.project_id,cmd.id)
   WHERE (cmd.project_id,cmd.attempt_id,cmd.runtime_id,cmd.kind)=(r.project_id,r.attempt_id,rt.id,'create')
    AND rr.stage='delivered' AND rr.native_session_id=p_request->>'nativeSessionId') THEN
   RAISE EXCEPTION 'Native revision needs its delivered create' USING ERRCODE='40001'; END IF;
 END IF;
$a$||anchor);

 def:=pg_get_functiondef('sophia.runtime_native_interactive_context(bytea,text,text,jsonb)'::regprocedure);
 anchor:=$a$ a sophia.research_allowances; source uuid:=$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A88 runtime context seam'; END IF;
 def:=replace(def,anchor,$a$ child sophia.native_interactive_revisions; feedback_body text; a sophia.research_allowances; source uuid:=$a$);
 anchor:=$a$ IF NOT p_request ? 'sourceId' THEN$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A88 context view seam'; END IF;
 def:=replace(def,anchor,$a$ SELECT * INTO child FROM sophia.native_interactive_revisions WHERE (project_id,run_id)=(r.project_id,r.id);
 IF NOT p_request ? 'sourceId' THEN
  IF child.run_id IS NOT NULL THEN
   SELECT body INTO STRICT feedback_body FROM sophia.managed_explore_feedback
   WHERE (project_id,session_id,version_id,actor_id,id)=(r.project_id,child.session_id,child.parent_version_id,r.actor_id,
    (child.binding->'feedback'->>'id')::uuid);
  END IF;$a$);
 anchor:=$a$'committedUsd',(a.reserved_usd+a.spent_usd+a.uncertain_usd)::numeric(12,6)::text));$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A88 context projection seam'; END IF;
 def:=replace(def,anchor,$a$'committedUsd',(a.reserved_usd+a.spent_usd+a.uncertain_usd)::numeric(12,6)::text))
   ||CASE WHEN child.run_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('revision',jsonb_build_object(
    'bindingSha256',child.binding_sha256,'lineageRevision',child.binding->'lineageRevision','parent',child.binding->'parent',
    'feedback',jsonb_build_object('id',child.binding->'feedback'->'id','bodySha256',child.binding->'feedbackBodySha256',
     'text',feedback_body))) END;$a$);
 anchor:=$a$ IF NOT FOUND THEN RAISE EXCEPTION 'Native interactive input not found'$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A88 context page seam'; END IF;
 EXECUTE replace(def,anchor,$a$ IF text_body IS NULL AND child.run_id IS NOT NULL THEN
  SELECT b.body INTO text_body FROM sophia.managed_explore_entry_bodies b
  JOIN sophia.source_objects s ON (s.project_id,s.id)=(b.project_id,b.source_id)
  WHERE (b.project_id,b.source_id,s.owner_id)=(r.project_id,source,r.actor_id)
   AND s.scope='private' AND s.eligible AND s.state='ready'
   AND child.release_binding->'parentReleases' @> jsonb_build_array(jsonb_build_object('sourceId',source,'sha256',s.sha256))
   AND octet_length(b.body)=s.byte_length AND encode(sha256(convert_to(b.body,'UTF8')),'hex')=s.sha256;
 END IF;
 IF text_body IS NULL THEN RAISE EXCEPTION 'Native interactive input not found'$a$);

 def:=pg_get_functiondef('sophia.runtime_native_interactive_result(bytea,text,text,jsonb,bytea,bytea)'::regprocedure);
 anchor:=$a$ -- The project and runtime lease already lead this lock order.$a$;
 IF cardinality(string_to_array(def,anchor))<>2 THEN RAISE EXCEPTION 'A92 requires the A89 B1 result seam'; END IF;
 EXECUTE replace(def,anchor,$a$ IF EXISTS(SELECT 1 FROM sophia.native_interactive_revisions child WHERE (child.project_id,child.run_id)=(r.project_id,r.id)) THEN
  RAISE EXCEPTION 'The native B1 result operation cannot retain a revision' USING ERRCODE='22023'; END IF;

$a$||anchor);
END $$;

REVOKE ALL ON FUNCTION sophia.native_interactive_revision_tool_digest(),
 sophia.guard_native_interactive_revision_binding(),
 sophia.native_interactive_revision_request(text,jsonb),
 sophia.resolve_native_interactive_revision(uuid,uuid,uuid,jsonb),
 sophia.native_interactive_revision_file_sources(jsonb),
 sophia.native_interactive_revision_released(sophia.native_interactive_grants,text,jsonb),
 sophia.native_interactive_revision_target_visible(uuid,uuid,jsonb),
 sophia.lock_native_interactive_revision_inputs(uuid,uuid,text,jsonb),
 sophia.native_interactive_revision_commitment(uuid,uuid),
 sophia.native_interactive_revision_in_flight(uuid,jsonb),
 sophia.native_interactive_revision_terms(sophia.native_interactive_grants,sophia.runtime_instances,text,jsonb,jsonb,jsonb),
 sophia.native_interactive_revision_current(sophia.native_interactive_runs,sophia.native_interactive_grants),
 sophia.lock_admitted_native_interactive_revision(sophia.native_interactive_runs),
 sophia.quote_native_interactive_revision(uuid,uuid,uuid,jsonb,boolean),
 sophia.start_native_interactive_revision(uuid,uuid,uuid,jsonb,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.quote_native_interactive_revision(uuid,uuid,uuid,jsonb,boolean),
 sophia.start_native_interactive_revision(uuid,uuid,uuid,jsonb,text,boolean) TO sophia_api;

COMMIT;
