-- A88: an accepted Brief can fund exactly one native interactive attempt under its own qualification.
-- This migration creates no qualifications and contains no provider configuration.
BEGIN;

CREATE TABLE sophia.native_interactive_budgets (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL REFERENCES sophia.research_grants(project_id),
 payer_ref text NOT NULL CHECK(length(btrim(payer_ref)) BETWEEN 1 AND 300),
 provider_budget_ref text NOT NULL UNIQUE CHECK(length(btrim(provider_budget_ref)) BETWEEN 1 AND 300),
 hard_limit_evidence_ref text NOT NULL UNIQUE CHECK(length(btrim(hard_limit_evidence_ref)) BETWEEN 1 AND 300),
 cap_usd numeric(12,6) NOT NULL CHECK(cap_usd>0 AND cap_usd<>'NaN'::numeric),
 UNIQUE(project_id,id)
);

CREATE TABLE sophia.native_interactive_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL,
 budget_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 resource_id uuid NOT NULL,
 resource_revision bigint NOT NULL CHECK(resource_revision>0),
 runtime_id uuid NOT NULL,
 runtime_unit_id text NOT NULL CHECK(runtime_unit_id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$'),
 project_grant_revision integer NOT NULL CHECK(project_grant_revision>0),
 project_approval_ref text NOT NULL CHECK(length(btrim(project_approval_ref)) BETWEEN 1 AND 300),
 payer_label text NOT NULL CHECK(length(btrim(payer_label)) BETWEEN 1 AND 100),
 cap_usd numeric(12,6) NOT NULL CHECK(cap_usd>0 AND cap_usd<>'NaN'::numeric),
 provider text NOT NULL CHECK(provider ~ '^[a-z][a-z0-9-]{0,62}$'),
 model text NOT NULL CHECK(model ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$'),
 bundle text NOT NULL CHECK(length(bundle) BETWEEN 1 AND 200),
 dsh_version text NOT NULL CHECK(length(dsh_version) BETWEEN 1 AND 100),
 executor_digest text NOT NULL CHECK(executor_digest ~ '^[0-9a-f]{64}$'),
 preset_digest text NOT NULL CHECK(preset_digest ~ '^sha256:[0-9a-f]{64}$'),
 route_digest text NOT NULL CHECK(route_digest ~ '^sha256:[0-9a-f]{64}$'),
 sandbox_digest text NOT NULL CHECK(sandbox_digest ~ '^sha256:[0-9a-f]{64}$'),
 egress_digest text NOT NULL CHECK(egress_digest ~ '^sha256:[0-9a-f]{64}$'),
 install_evidence_ref text NOT NULL UNIQUE CHECK(length(btrim(install_evidence_ref)) BETWEEN 1 AND 300),
 egress_evidence_ref text NOT NULL UNIQUE CHECK(length(btrim(egress_evidence_ref)) BETWEEN 1 AND 300),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 egress_revoked_at timestamptz,
 UNIQUE(project_id,id),
 FOREIGN KEY(project_id,budget_id) REFERENCES sophia.native_interactive_budgets(project_id,id),
 FOREIGN KEY(project_id,resource_id) REFERENCES sophia.executor_resources(project_id,id),
 FOREIGN KEY(project_id,runtime_id) REFERENCES sophia.runtime_instances(project_id,id)
);
CREATE UNIQUE INDEX native_interactive_one_grant ON sophia.native_interactive_grants(project_id,actor_id)
 WHERE revoked_at IS NULL AND egress_revoked_at IS NULL;
CREATE INDEX native_interactive_grants_budget ON sophia.native_interactive_grants(project_id,budget_id);

-- A quotation or link may justify citation, but only this separately issued grant-scoped release
-- permits egress of the exact source bytes to the model. There is deliberately no citation-to-release rule.
CREATE TABLE sophia.native_interactive_source_releases (
 project_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 grant_id uuid NOT NULL,
 source_id uuid NOT NULL,
 source_sha256 text NOT NULL CHECK(source_sha256 ~ '^[0-9a-f]{64}$'),
 release_evidence_ref text NOT NULL UNIQUE CHECK(length(btrim(release_evidence_ref)) BETWEEN 1 AND 300),
 revoked_at timestamptz,
 PRIMARY KEY(project_id,id),
 UNIQUE(project_id,grant_id,source_id),
 FOREIGN KEY(project_id,grant_id) REFERENCES sophia.native_interactive_grants(project_id,id),
 FOREIGN KEY(project_id,source_id) REFERENCES sophia.source_objects(project_id,id)
);
ALTER TABLE sophia.native_interactive_source_releases ENABLE ROW LEVEL SECURITY;

-- Active work and historical receipts share this immutable provenance. Runtime access also needs current authority.
CREATE TABLE sophia.native_interactive_runs (
 project_id uuid NOT NULL,
 id uuid NOT NULL,
 actor_id uuid NOT NULL,
 idempotency_key text NOT NULL CHECK(length(idempotency_key) BETWEEN 1 AND 160),
 grant_id uuid NOT NULL,
 lease_id uuid NOT NULL,
 goal_id uuid NOT NULL,
 attempt_id uuid NOT NULL,
 task_id uuid NOT NULL,
 allowance_id uuid NOT NULL,
 brief jsonb NOT NULL,
 source_releases jsonb NOT NULL,
 terms_id text NOT NULL CHECK(terms_id ~ '^[0-9a-f]{64}$'),
 receipt jsonb NOT NULL,
 PRIMARY KEY(project_id,id),
 UNIQUE(project_id,actor_id,idempotency_key),
 UNIQUE(project_id,goal_id), UNIQUE(project_id,attempt_id), UNIQUE(project_id,task_id), UNIQUE(project_id,allowance_id),
 FOREIGN KEY(project_id,grant_id) REFERENCES sophia.native_interactive_grants(project_id,id),
 FOREIGN KEY(project_id,goal_id) REFERENCES sophia.goals(project_id,id),
 FOREIGN KEY(project_id,attempt_id) REFERENCES sophia.work_attempts(project_id,id),
 FOREIGN KEY(project_id,task_id) REFERENCES sophia.jobs(project_id,id),
 FOREIGN KEY(project_id,allowance_id) REFERENCES sophia.research_allowances(project_id,id)
);
CREATE INDEX native_interactive_runs_grant ON sophia.native_interactive_runs(project_id,grant_id);
ALTER TABLE sophia.native_interactive_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.native_interactive_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.native_interactive_runs ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION sophia.guard_native_interactive_authority() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF TG_OP='UPDATE' AND TG_TABLE_NAME='native_interactive_grants'
    AND (to_jsonb(OLD)-'revoked_at'-'egress_revoked_at')=(to_jsonb(NEW)-'revoked_at'-'egress_revoked_at')
    AND ((to_jsonb(OLD)->>'revoked_at') IS NULL OR (to_jsonb(NEW)->>'revoked_at') IS NOT DISTINCT FROM (to_jsonb(OLD)->>'revoked_at'))
    AND ((to_jsonb(OLD)->>'egress_revoked_at') IS NULL OR (to_jsonb(NEW)->>'egress_revoked_at') IS NOT DISTINCT FROM (to_jsonb(OLD)->>'egress_revoked_at')) THEN
  RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND TG_TABLE_NAME='native_interactive_source_releases'
    AND (to_jsonb(OLD)-'revoked_at')=(to_jsonb(NEW)-'revoked_at')
    AND ((to_jsonb(OLD)->>'revoked_at') IS NULL OR (to_jsonb(NEW)->>'revoked_at') IS NOT DISTINCT FROM (to_jsonb(OLD)->>'revoked_at')) THEN
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'Native interactive qualification records can only be revoked' USING ERRCODE='55000';
END $$;
CREATE TRIGGER native_interactive_immutable_grant BEFORE UPDATE OR DELETE ON sophia.native_interactive_grants
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_authority();
CREATE TRIGGER native_interactive_immutable_budget BEFORE UPDATE OR DELETE ON sophia.native_interactive_budgets
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_authority();
CREATE TRIGGER native_interactive_immutable_release BEFORE UPDATE OR DELETE ON sophia.native_interactive_source_releases
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_authority();

-- Keep the measured preset, loaded closure, exact route and tool hashes, and qualified host policies distinct.
-- The combined RuntimeRole fingerprint uses the existing hello protocol and does not change legacy role shapes.
CREATE FUNCTION sophia.native_interactive_tool_digest() RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT 'sha256:'||encode(sha256(convert_to('sophia.native-interactive-inputs.v1'||E'\n'||'interactive_read_input','UTF8')),'hex')
$$;

CREATE FUNCTION sophia.native_interactive_role(q sophia.native_interactive_grants) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('id','sophia-native-interactive-v1','route','native-interactive-v1',
   'presetDigest','sha256:'||encode(sha256(convert_to(concat_ws(E'\n',
    'sophia.native-interactive-profile.v1',q.preset_digest,q.executor_digest,q.route_digest,
    sophia.native_interactive_tool_digest(),q.egress_digest,q.sandbox_digest,q.provider,q.model),'UTF8')),'hex'))
$$;

CREATE FUNCTION sophia.native_interactive_brief(p_project uuid,p_revision bigint,p_decision uuid) RETURNS jsonb
LANGUAGE sql SET search_path=pg_catalog,sophia AS $$
 SELECT (x-'revision')||jsonb_build_object('missionRevision',p_revision,
   'sourceDigest',encode(sha256(convert_to((x->'sources')::text,'UTF8')),'hex'))
 FROM (SELECT sophia.native_static_design_current_brief(p_project,p_revision,p_decision) AS x OFFSET 0) brief
 WHERE x IS NOT NULL
$$;

CREATE FUNCTION sophia.native_interactive_qualified(q sophia.native_interactive_grants, rt sophia.runtime_instances) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT coalesce(q.id IS NOT NULL AND q.revoked_at IS NULL AND q.egress_revoked_at IS NULL AND q.expires_at>clock_timestamp()
 AND (rt.project_id,rt.id,rt.resource_id,rt.runtime_unit_id)=(q.project_id,q.runtime_id,q.resource_id,q.runtime_unit_id)
 AND rt.state='active' AND rt.protocol_version=1 AND rt.bundle=q.bundle AND rt.dsh_version=q.dsh_version
 AND rt.roles @> jsonb_build_array(sophia.native_interactive_role(q))
 AND (SELECT count(*) FROM jsonb_array_elements(rt.roles) advertised WHERE advertised->>'id'='sophia-native-interactive-v1')=1
 AND EXISTS(SELECT 1 FROM sophia.native_interactive_budgets budget WHERE (budget.project_id,budget.id)=(q.project_id,q.budget_id)
   AND NOT EXISTS(SELECT 1 FROM sophia.native_static_design_grants old WHERE old.provider_budget_ref=budget.provider_budget_ref))
 AND sophia.runtime_unavailable(rt) IS NULL
 AND NOT sophia.contribution_resource(q.project_id,q.resource_id)
 AND NOT EXISTS(SELECT 1 FROM sophia.research_funding_pins p WHERE (p.project_id,p.requester_id)=(q.project_id,q.actor_id))
 AND EXISTS(
  SELECT 1 FROM sophia.research_grants g JOIN sophia.executor_resources e ON e.project_id=g.project_id
  JOIN sophia.project_members m ON (m.project_id,m.actor_id)=(g.project_id,q.actor_id)
  WHERE (g.project_id,e.id,e.revision)=(q.project_id,q.resource_id,q.resource_revision) AND e.harness='dsh' AND e.state='active'
   AND g.state='enabled' AND g.revision=q.project_grant_revision AND g.approval_ref=q.project_approval_ref
   AND m.active AND m.role IN ('admin','editor')
 ),false)
$$;

CREATE FUNCTION sophia.native_interactive_budget_used(q sophia.native_interactive_grants) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT coalesce(sum(a.reserved_usd+a.spent_usd+a.uncertain_usd),0)
 FROM sophia.native_interactive_grants previous JOIN sophia.native_interactive_runs r
  ON (r.project_id,r.grant_id)=(previous.project_id,previous.id)
 JOIN sophia.research_allowances a ON (a.project_id,a.id)=(r.project_id,r.allowance_id)
 WHERE (previous.project_id,previous.budget_id)=(q.project_id,q.budget_id)
$$;

CREATE FUNCTION sophia.native_interactive_releases(q sophia.native_interactive_grants,b jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_agg(jsonb_build_object('releaseId',release.id,'sourceId',release.source_id,'sha256',release.source_sha256)
   ORDER BY release.source_id)
 FROM jsonb_array_elements(b->'sources') f
 JOIN sophia.native_interactive_source_releases release ON
   (release.project_id,release.grant_id,release.source_id,release.source_sha256)=
   (q.project_id,q.id,(f->>'sourceId')::uuid,f->>'sha256') AND release.revoked_at IS NULL
 HAVING count(*)=jsonb_array_length(b->'sources') AND count(*)>0
$$;

CREATE FUNCTION sophia.lock_native_interactive_releases(p_project uuid,p_grant uuid,b jsonb) RETURNS void
LANGUAGE sql SET search_path=pg_catalog,sophia AS $$
 SELECT FROM sophia.native_interactive_source_releases release
 WHERE (release.project_id,release.grant_id)=(p_project,p_grant)
  AND b->'sources' @> jsonb_build_array(jsonb_build_object('sourceId',release.source_id))
 ORDER BY release.source_id FOR SHARE
$$;

CREATE FUNCTION sophia.native_interactive_quote(q sophia.native_interactive_grants, rt sophia.runtime_instances, b jsonb, releases jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia SET TimeZone='UTC' AS $$
 SELECT jsonb_build_object('brief',b,'resource',resource,'termsId',encode(sha256(convert_to(
   jsonb_build_array('sophia.native-interactive-terms.v1',b,releases,resource,
     to_jsonb(q)-'revoked_at'-'egress_revoked_at',to_jsonb(budget),
     g.task_cap_usd,g.total_cap_usd,g.source_policy,rt.lease_id)::text,'UTF8')),'hex'))
 FROM sophia.research_grants g JOIN sophia.native_interactive_budgets budget ON (budget.project_id,budget.id)=(g.project_id,q.budget_id)
 JOIN sophia.executor_resources e ON (e.project_id,e.id)=(g.project_id,q.resource_id)
 CROSS JOIN LATERAL (SELECT least(q.cap_usd,g.task_cap_usd,budget.cap_usd-sophia.native_interactive_budget_used(q),
   g.total_cap_usd-((SELECT coalesce(sum(a.reserved_usd+a.spent_usd+a.uncertain_usd),0)
    FROM sophia.research_allowances a WHERE a.project_id=q.project_id)-sophia.contribution_project_committed(q.project_id)))
   ::numeric(12,6) AS cap) budget_view
 CROSS JOIN LATERAL (SELECT jsonb_build_object('grantId',q.id,'resourceId',q.resource_id,'resourceRevision',q.resource_revision,
   'runtimeUnitId',q.runtime_unit_id,'label',left(e.label,300),'routeId','native-interactive-v1','payerLabel',btrim(q.payer_label),
   'capUsd',cap::text,'currency','USD','egress','model-only-v1','routeDigest',q.route_digest,
   'toolDigest',sophia.native_interactive_tool_digest(),'egressDigest',q.egress_digest,'sandboxDigest',q.sandbox_digest) AS resource) terms
 WHERE g.project_id=q.project_id AND cap>0 AND b IS NOT NULL AND releases IS NOT NULL
$$;

CREATE FUNCTION sophia.read_native_interactive_preflight(p_project uuid,p_allow_new boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE q sophia.native_interactive_grants; rt sophia.runtime_instances; brief jsonb; quote jsonb;
BEGIN
 IF NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 IF p_allow_new IS TRUE THEN
  SELECT * INTO q FROM sophia.native_interactive_grants WHERE project_id=p_project AND actor_id=sophia.actor_id()
   AND revoked_at IS NULL AND egress_revoked_at IS NULL;
  IF FOUND THEN
   SELECT * INTO rt FROM sophia.runtime_instances WHERE (project_id,id)=(p_project,q.runtime_id);
   IF sophia.native_interactive_qualified(q,rt) THEN
    SELECT sophia.native_interactive_brief(p.id,r.revision,sophia.uuid_or_null(r.frame->>'decisionId')) INTO brief
    FROM sophia.projects p JOIN sophia.project_revisions r ON (r.project_id,r.revision)=(p.id,p.mission_revision)
    WHERE p.id=p_project;
    quote:=sophia.native_interactive_quote(q,rt,brief,sophia.native_interactive_releases(q,brief));
    IF quote IS NOT NULL THEN RETURN quote||'{"state":"ready"}'::jsonb; END IF;
   END IF;
  END IF;
 END IF;
 RETURN '{"state":"unavailable"}'::jsonb;
END $$;

CREATE FUNCTION sophia.native_interactive_visible(r sophia.native_interactive_runs) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT coalesce(r.id IS NOT NULL AND r.actor_id=sophia.actor_id() AND sophia.is_member(r.project_id)
  AND sophia.native_static_design_sources_visible(r.project_id,r.brief->'sources'),false)
$$;

CREATE FUNCTION sophia.read_native_interactive(p_project uuid,p_run uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_interactive_runs;
BEGIN
 SELECT * INTO r FROM sophia.native_interactive_runs WHERE (project_id,id,actor_id)=(p_project,p_run,sophia.actor_id());
 IF NOT sophia.native_interactive_visible(r) THEN RAISE EXCEPTION 'Native interactive run not found' USING ERRCODE='22023'; END IF;
 RETURN r.receipt;
END $$;

CREATE FUNCTION sophia.start_native_interactive(p_project uuid,p_mission bigint,p_decision uuid,p_revision bigint,
 p_grant uuid,p_terms text,p_key text,p_allow_new boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE actor uuid:=sophia.actor_id(); pr sophia.projects; q sophia.native_interactive_grants; rt sophia.runtime_instances;
 r sophia.native_interactive_runs; brief jsonb; releases jsonb; quote jsonb; packet sophia.source_objects;
 run uuid:=gen_random_uuid(); task uuid:=gen_random_uuid(); goal uuid:=gen_random_uuid(); attempt uuid:=gen_random_uuid();
 binding uuid:=gen_random_uuid(); command uuid:=gen_random_uuid(); allowance uuid:=gen_random_uuid(); receipt jsonb;
BEGIN
 IF actor IS NULL OR NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 160 OR p_mission IS NULL OR p_mission<1 OR p_revision IS NULL OR p_revision<1
  OR p_decision IS NULL OR p_grant IS NULL OR NOT coalesce(p_terms ~ '^[0-9a-f]{64}$',false) THEN
  RAISE EXCEPTION 'Invalid native interactive request' USING ERRCODE='22023'; END IF;
 SELECT * INTO pr FROM sophia.projects WHERE id=p_project FOR UPDATE;
 IF NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM sophia.native_interactive_runs WHERE (project_id,actor_id,idempotency_key)=(p_project,actor,p_key);
 IF FOUND THEN
  IF NOT sophia.native_interactive_visible(r) THEN RAISE EXCEPTION 'Native interactive run not found' USING ERRCODE='22023'; END IF;
  IF (r.brief->>'missionRevision',r.brief->>'decisionId',r.brief->>'decisionRevision',r.grant_id,r.terms_id)
     IS DISTINCT FROM (p_mission::text,p_decision::text,p_revision::text,p_grant,p_terms) THEN
   RAISE EXCEPTION 'Idempotency key reused for another native interactive run' USING ERRCODE='23505'; END IF;
  RETURN r.receipt;
 END IF;
 IF NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 IF p_allow_new IS DISTINCT FROM true THEN RAISE EXCEPTION 'Native interactive admission is unavailable' USING ERRCODE='P0D05'; END IF;
 PERFORM 1 FROM sophia.research_grants WHERE project_id=p_project FOR UPDATE;
 SELECT * INTO q FROM sophia.native_interactive_grants WHERE (project_id,id,actor_id)=(p_project,p_grant,actor) FOR SHARE;
 SELECT * INTO rt FROM sophia.runtime_instances WHERE (project_id,id)=(p_project,q.runtime_id) FOR SHARE;
 PERFORM 1 FROM sophia.executor_resources WHERE (project_id,id)=(p_project,q.resource_id) FOR SHARE;
 brief:=sophia.native_interactive_brief(p_project,p_mission,p_decision);
 IF (brief->>'decisionRevision')::bigint IS DISTINCT FROM p_revision OR NOT sophia.native_interactive_qualified(q,rt) THEN
  RAISE EXCEPTION 'Stale native interactive Brief or qualification' USING ERRCODE='40001'; END IF;
 PERFORM sophia.lock_native_interactive_releases(p_project,q.id,brief);
 releases:=sophia.native_interactive_releases(q,brief);
 quote:=sophia.native_interactive_quote(q,rt,brief,releases);
 IF quote->>'termsId' IS DISTINCT FROM p_terms THEN
  RAISE EXCEPTION 'Stale native interactive terms' USING ERRCODE='40001'; END IF;

 receipt:=quote||jsonb_build_object('id',run,'projectId',p_project,'actorId',actor,'taskId',task,'goalId',goal,
  'attemptId',attempt,'stage','admitted');
 packet:=sophia.put_text_source(p_project,actor,'application/json',
  jsonb_build_object('schema','sophia.native-interactive-inputs.v1','runId',run,'brief',brief)::text);
 INSERT INTO sophia.source_dependencies(project_id,source_id,derived_source_id)
  SELECT p_project,(f->>'sourceId')::uuid,packet.id FROM jsonb_array_elements(brief->'sources') f;
 INSERT INTO sophia.context_manifests(project_id,body_source_id,audience_revision,eligibility_revision,state)
  VALUES(p_project,packet.id,pr.audience_revision,pr.eligibility_revision,'eligible');
 INSERT INTO sophia.goals(project_id,id,title,outcome,criteria,mission_revision,status)
  VALUES(p_project,goal,'Author an interactive Explore prototype','An interactive prototype draft for Explore',
   '[{"id":"frozen-inputs","description":"Use the accepted Brief and its admitted supporting sources","required":true,"verification":"human_review"}]',
   p_mission,'ready');
 INSERT INTO sophia.work_attempts(project_id,id,goal_id,goal_revision,authority_epoch,context_source_id,state)
  VALUES(p_project,attempt,goal,1,1,packet.id,'admitted');
 INSERT INTO sophia.execution_bindings(project_id,id,attempt_id,resource_id,native_session_id,runtime_unit_id,continuation_owner,state)
  VALUES(p_project,binding,attempt,q.resource_id,'sophia-'||attempt,q.runtime_unit_id,'sophia_episode','created');
 -- The generic command carries only work identity. The private receipt is read through the actor-scoped run.
 INSERT INTO sophia.commands(project_id,id,actor_id,goal_id,goal_revision,authority_epoch,kind,idempotency_key,semantic_request,state)
  VALUES(p_project,command,actor,goal,1,1,'native_task','native-interactive:'||run,
   jsonb_build_object('kind','native_interactive','runId',run),'admitted');
 INSERT INTO sophia.jobs(project_id,id,kind,input_source_id,command_id,attempt_id,state)
  VALUES(p_project,task,'native_interactive',packet.id,command,attempt,'pending');
 INSERT INTO sophia.research_allowances(project_id,id,root_job_id,cap_usd,headroom_usd,source_policy,max_searches,max_reads)
  VALUES(p_project,allowance,task,(quote->'resource'->>'capUsd')::numeric,0,'native-interactive-inputs-v1',0,0);
 INSERT INTO sophia.native_interactive_runs VALUES(p_project,run,actor,p_key,q.id,rt.lease_id,goal,attempt,task,allowance,brief,releases,p_terms,receipt);
 INSERT INTO sophia.outbox(project_id,command_id,destination,destination_key,binding_id,goal_id,authority_epoch)
  VALUES(p_project,command,'native.create','binding/'||binding,binding,goal,1);
 PERFORM sophia.emit_service_event(p_project,'native_task.admitted','job',task,1,'native_task.native_interactive');
 RETURN receipt;
END $$;

CREATE FUNCTION sophia.native_interactive_current(r sophia.native_interactive_runs, rt sophia.runtime_instances) RETURNS boolean
LANGUAGE sql VOLATILE SET search_path=pg_catalog,sophia AS $$
 SELECT coalesce(rt.lease_id=r.lease_id AND sophia.native_interactive_qualified(q,rt)
  AND sophia.native_interactive_releases(q,r.brief)=r.source_releases AND
  sophia.native_interactive_brief(r.project_id,(r.brief->>'missionRevision')::bigint,(r.brief->>'decisionId')::uuid)=r.brief,false)
 FROM sophia.native_interactive_grants q WHERE (q.project_id,q.id)=(r.project_id,r.grant_id)
$$;

-- Dispatch uses the incumbent goal, project, binding and outbox locks. Lock shared funding and installations
-- before rechecking qualification. A generic continuation has no interactive operation authority.
CREATE FUNCTION sophia.native_interactive_delivery_ineligible(o sophia.outbox,b sophia.execution_bindings,rt sophia.runtime_instances)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_interactive_runs;
BEGIN
 SELECT * INTO r FROM sophia.native_interactive_runs WHERE (project_id,attempt_id)=(b.project_id,b.attempt_id);
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF o.destination<>'native.create' THEN RETURN 'interactive work requires a distinct admitted start'; END IF;
 PERFORM 1 FROM sophia.research_grants WHERE project_id=r.project_id FOR SHARE;
 PERFORM 1 FROM sophia.native_interactive_grants WHERE (project_id,id)=(r.project_id,r.grant_id) FOR SHARE;
 PERFORM sophia.lock_native_interactive_releases(r.project_id,r.grant_id,r.brief);
 PERFORM 1 FROM sophia.executor_resources WHERE (project_id,id)=(b.project_id,b.resource_id) FOR SHARE;
 IF NOT coalesce(sophia.native_interactive_current(r,rt),false) THEN
  RETURN 'the admitted interactive Brief, runtime or qualification changed'; END IF;
 RETURN NULL;
END $$;

CREATE FUNCTION sophia.native_interactive_create_payload() RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('role','sophia-native-interactive-v1','route','native-interactive-v1')
$$;

-- Keep the incumbent dispatcher definition intact. Before any worker can queue a command for
-- this purpose, replace the generic create payload and fence it against the exact admitted installation.
CREATE FUNCTION sophia.guard_native_interactive_command() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_interactive_runs; o sophia.outbox; b sophia.execution_bindings; rt sophia.runtime_instances; reason text;
BEGIN
 SELECT * INTO r FROM sophia.native_interactive_runs WHERE (project_id,attempt_id)=(NEW.project_id,NEW.attempt_id);
 IF NOT FOUND THEN RETURN NEW; END IF;
 SELECT * INTO STRICT o FROM sophia.outbox WHERE (project_id,id)=(NEW.project_id,NEW.outbox_id);
 SELECT * INTO STRICT b FROM sophia.execution_bindings WHERE (project_id,id)=(NEW.project_id,NEW.binding_id);
 SELECT * INTO rt FROM sophia.runtime_instances WHERE (project_id,id)=(NEW.project_id,NEW.runtime_id);
 reason:=sophia.native_interactive_delivery_ineligible(o,b,rt);
 IF reason IS NOT NULL THEN RAISE EXCEPTION '%',reason USING ERRCODE='P0I01'; END IF;
 IF NEW.kind<>'create' OR b.attempt_id<>r.attempt_id OR NOT EXISTS(
  SELECT 1 FROM sophia.jobs j WHERE (j.project_id,j.id,j.command_id)=(r.project_id,r.task_id,NEW.command_id)
 ) THEN RAISE EXCEPTION 'interactive work requires a distinct admitted start' USING ERRCODE='P0I01'; END IF;
 NEW.body:=jsonb_set(NEW.body,'{payload}',sophia.native_interactive_create_payload());
 RETURN NEW;
END $$;
CREATE TRIGGER native_interactive_command BEFORE INSERT ON sophia.runtime_commands
 FOR EACH ROW WHEN (NEW.kind IN ('create','resume','input','steer'))
 EXECUTE FUNCTION sophia.guard_native_interactive_command();

-- Owners of a current worker lease get a durable purpose refusal, including when a stale installation
-- would otherwise defer indefinitely. Older workers still hit the insert guard before producing any command.
CREATE FUNCTION sophia.dispatch_native_interactive_checked(p_project uuid,p_outbox uuid,p_lease uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE o sophia.outbox; c sophia.commands; b sophia.execution_bindings; rt sophia.runtime_instances; reason text;
BEGIN
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO o FROM sophia.outbox WHERE (project_id,id)=(p_project,p_outbox) FOR UPDATE;
 IF o.state='dispatching' AND o.lease_token=p_lease AND o.lease_until>=clock_timestamp()
  AND o.destination IN ('native.create','native.resume','native.input','native.steer') AND NOT o.cleanup THEN
  SELECT b0.* INTO b FROM sophia.execution_bindings b0 JOIN sophia.native_interactive_runs r
   ON (r.project_id,r.attempt_id)=(b0.project_id,b0.attempt_id) WHERE (b0.project_id,b0.id)=(o.project_id,o.binding_id);
  IF FOUND THEN
   SELECT * INTO rt FROM sophia.runtime_instances WHERE (project_id,resource_id,runtime_unit_id)=(b.project_id,b.resource_id,b.runtime_unit_id)
    AND state='active';
   reason:=sophia.native_interactive_delivery_ineligible(o,b,rt);
   IF reason IS NOT NULL AND o.lease_until>=clock_timestamp() THEN
    SELECT * INTO STRICT c FROM sophia.commands WHERE (project_id,id)=(o.project_id,o.command_id) FOR UPDATE;
    RETURN sophia.deny_native_delivery(o,c,reason);
   END IF;
  END IF;
 END IF;
 BEGIN
  RETURN sophia.dispatch_runtime_outbox_checked(p_project,p_outbox,p_lease);
 EXCEPTION WHEN SQLSTATE 'P0I01' THEN
  GET STACKED DIAGNOSTICS reason=MESSAGE_TEXT;
 END;
 SELECT * INTO STRICT c FROM sophia.commands WHERE (project_id,id)=(o.project_id,o.command_id) FOR UPDATE;
 RETURN sophia.deny_native_delivery(o,c,reason);
END $$;

-- Queue replays after revocation carry a scrubbed command. The new create envelope has no source bytes,
-- so only the checked context operation can disclose input.
DO $$ DECLARE definition text; anchor text;
BEGIN
 SELECT pg_get_functiondef('sophia.runtime_poll(bytea,text,text,bigint,integer)'::regprocedure) INTO definition;
 anchor:=$a$CASE WHEN rc.kind='create' AND EXISTS($a$;
 IF (length(definition)-length(replace(definition,anchor,'')))/length(anchor)<>1 THEN
  RAISE EXCEPTION 'native runtime poll seam changed'; END IF;
 EXECUTE replace(definition,anchor,$a$CASE
  WHEN rc.kind='create' AND EXISTS(
   SELECT 1 FROM sophia.native_interactive_runs r JOIN sophia.jobs j ON (j.project_id,j.id)=(r.project_id,r.task_id)
   JOIN sophia.goals g ON (g.project_id,g.id)=(r.project_id,r.goal_id)
   JOIN sophia.execution_bindings b ON (b.project_id,b.id)=(rc.project_id,rc.binding_id)
   WHERE (r.project_id,r.attempt_id)=(rc.project_id,rc.attempt_id)
    AND (NOT coalesce(sophia.native_interactive_current(r,rt),false) OR g.authority_epoch<>rc.authority_epoch
      OR j.state NOT IN ('pending','running') OR b.state IN ('settled','lost','stopping','retired'))
  ) THEN jsonb_set(rc.body,'{payload}','{"scrubbed":true}'::jsonb)
  WHEN rc.kind='create' AND EXISTS($a$);

 -- The reducer also reads the incoming reason. Strip free text before both storage and reduction.
 SELECT pg_get_functiondef('sophia.runtime_record_receipts(bytea,text,text,jsonb)'::regprocedure) INTO definition;
 anchor:='  -- 0067: an executor claim is checked';
 IF (length(definition)-length(replace(definition,anchor,'')))/length(anchor)<>1 THEN
  RAISE EXCEPTION 'native receipt authority seam changed'; END IF;
 EXECUTE replace(definition,anchor,$a$  IF EXISTS(SELECT 1 FROM sophia.native_interactive_runs run
   WHERE (run.project_id,run.attempt_id)=(rc.project_id,rc.attempt_id)) THEN
   r:=r-'reason'-'evidenceRefs'-'executor';
  END IF;
$a$||anchor);
END $$;

CREATE FUNCTION sophia.native_interactive_runtime_scope(p_token bytea,p_unit text,p_bridge text,p_request jsonb,p_active boolean)
RETURNS sophia.native_interactive_runs LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE rt sophia.runtime_instances:=sophia.runtime_lease(p_token,p_unit,p_bridge); r sophia.native_interactive_runs;
 q sophia.native_interactive_grants;
BEGIN
 SELECT r0.* INTO r FROM sophia.native_interactive_runs r0
 JOIN sophia.native_interactive_grants q0 ON (q0.project_id,q0.id)=(r0.project_id,r0.grant_id)
 JOIN sophia.execution_bindings b ON (b.project_id,b.attempt_id)=(r0.project_id,r0.attempt_id)
 WHERE r0.project_id=rt.project_id AND r0.attempt_id=sophia.uuid_or_null(p_request->>'attemptId')
  AND b.native_session_id=p_request->>'nativeSessionId' AND (b.resource_id,b.runtime_unit_id)=(rt.resource_id,rt.runtime_unit_id)
  AND (q0.runtime_id,r0.lease_id)=(rt.id,rt.lease_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Native interactive attempt not found' USING ERRCODE='22023'; END IF;
 IF NOT p_active THEN RETURN r; END IF;

 PERFORM 1 FROM sophia.research_grants WHERE project_id=r.project_id FOR UPDATE;
 SELECT * INTO STRICT q FROM sophia.native_interactive_grants WHERE (project_id,id)=(r.project_id,r.grant_id) FOR SHARE;
 PERFORM sophia.lock_native_interactive_releases(r.project_id,r.grant_id,r.brief);
 PERFORM 1 FROM sophia.executor_resources WHERE (project_id,id)=(r.project_id,q.resource_id) FOR SHARE;
 IF NOT coalesce(sophia.native_interactive_current(r,rt),false) OR NOT EXISTS(
  SELECT 1 FROM sophia.jobs j JOIN sophia.goals g ON (g.project_id,g.id)=(r.project_id,r.goal_id)
  JOIN sophia.execution_bindings b ON (b.project_id,b.attempt_id)=(r.project_id,r.attempt_id)
  JOIN sophia.runtime_commands cmd ON (cmd.project_id,cmd.binding_id)=(b.project_id,b.id)
  JOIN sophia.work_attempts a ON (a.project_id,a.id)=(r.project_id,r.attempt_id)
  WHERE (j.project_id,j.id)=(r.project_id,r.task_id) AND j.state IN ('pending','running')
    AND b.state IN ('launching','running','idle') AND a.state IN ('admitted','running','checking')
    AND g.status IN ('ready','running','checking') AND cmd.authority_epoch=g.authority_epoch
    AND cmd.runtime_id=rt.id AND cmd.kind='create'
    AND (cmd.answered_stage IS NULL OR cmd.answered_stage IN ('delivered','incorporation_observed','checked'))
 ) THEN RAISE EXCEPTION 'Stale native interactive attempt' USING ERRCODE='40001'; END IF;
 RETURN r;
END $$;

CREATE FUNCTION sophia.runtime_native_interactive_context(p_token bytea,p_unit text,p_bridge text,p_request jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_interactive_runs:=sophia.native_interactive_runtime_scope(p_token,p_unit,p_bridge,p_request,true);
 a sophia.research_allowances; source uuid:=sophia.uuid_or_null(p_request->>'sourceId'); text_body text;
 page_offset integer:=coalesce((p_request->>'offset')::integer,0);
 page_size integer:=coalesce((p_request->>'limit')::integer,6000); total integer;
BEGIN
 IF NOT p_request ? 'sourceId' THEN
  IF p_request ?| ARRAY['offset','limit'] THEN RAISE EXCEPTION 'An input page needs its source ID' USING ERRCODE='22023'; END IF;
  SELECT * INTO STRICT a FROM sophia.research_allowances WHERE (project_id,id)=(r.project_id,r.allowance_id);
  RETURN jsonb_build_object('runId',r.id,'brief',r.brief,'allowance',jsonb_build_object('capUsd',a.cap_usd::text,
    'committedUsd',(a.reserved_usd+a.spent_usd+a.uncertain_usd)::numeric(12,6)::text));
 END IF;
 -- The current resolver checks every ID, digest, body length and exact UTF-8 bytes. Membership here is by
 -- source identity, never just equal bytes or any text the project member could read outside this attempt.
 SELECT t.body INTO text_body FROM sophia.source_texts t
 JOIN sophia.source_objects s ON (s.project_id,s.id)=(t.project_id,t.source_id)
 WHERE (t.project_id,t.source_id)=(r.project_id,source) AND s.scope='project' AND s.eligible AND s.state='ready'
  AND r.brief->'sources' @> jsonb_build_array(jsonb_build_object('sourceId',source,'sha256',s.sha256))
  AND octet_length(t.body)=s.byte_length AND encode(sha256(convert_to(t.body,'UTF8')),'hex')=s.sha256;
 IF NOT FOUND THEN RAISE EXCEPTION 'Native interactive input not found' USING ERRCODE='22023'; END IF;
 IF page_offset NOT BETWEEN 0 AND 10000000 OR page_size NOT BETWEEN 1 AND 6000 THEN
  RAISE EXCEPTION 'Invalid input page' USING ERRCODE='22023'; END IF;
 total:=char_length(text_body); page_offset:=least(page_offset,total);
 RETURN jsonb_build_object('sourceId',source,'offset',page_offset,
  'nextOffset',CASE WHEN page_offset+page_size<total THEN page_offset+page_size END,
  'totalChars',total,'truncated',page_offset+page_size<total,'text',substr(text_body,page_offset+1,page_size));
END $$;

CREATE FUNCTION sophia.runtime_native_interactive_reserve(p_token bytea,p_unit text,p_bridge text,p_request jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_interactive_runs:=sophia.native_interactive_runtime_scope(p_token,p_unit,p_bridge,p_request,true);
 q sophia.native_interactive_grants; key text; s sophia.research_reservations;
 amount numeric:=(p_request->>'amountUsd')::numeric(12,6); budget_cap numeric;
BEGIN
 SELECT * INTO STRICT q FROM sophia.native_interactive_grants WHERE (project_id,id)=(r.project_id,r.grant_id);
 IF p_request->>'kind' IS DISTINCT FROM 'model' OR p_request->>'provider' IS DISTINCT FROM q.provider
  OR coalesce(p_request->>'purpose','call')<>'call' OR p_request ?| ARRAY['query','targetRef']
  OR NOT coalesce(p_request->>'callId' ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$',false)
  OR amount IS NULL OR amount<=0 OR amount='NaN'::numeric THEN
  RAISE EXCEPTION 'Interactive allowance is for the qualified model route only' USING ERRCODE='22023'; END IF;
 key:='sophia-'||r.attempt_id||':'||(p_request->>'callId');
 SELECT * INTO s FROM sophia.research_reservations WHERE project_id=r.project_id AND allowance_id=r.allowance_id AND reservation_key=key;
 IF NOT FOUND THEN
  SELECT cap_usd INTO STRICT budget_cap FROM sophia.native_interactive_budgets WHERE (project_id,id)=(q.project_id,q.budget_id);
  IF sophia.native_interactive_budget_used(q)+amount>budget_cap THEN
   RAISE EXCEPTION 'Research allowance exhausted' USING ERRCODE='55000'; END IF;
 END IF;
 s:=sophia.reserve_research(r.project_id,r.allowance_id,key,'model',q.provider,amount,'call');
 RETURN jsonb_build_object('reservationId',s.id,'state',s.state,'kind',s.kind,'purpose',s.purpose,'amountUsd',s.reserved_usd,'target',NULL);
END $$;

-- The installed adapter does not expose original terminal usage or field presence. A normalized zero
-- is not proof of no cost. The runtime can report uncertainty, but cannot reduce the committed hold.
CREATE FUNCTION sophia.native_interactive_unverified_usage() RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT '{"schema":"sophia.native-interactive-accounting.v1","terminalUsage":"unverified"}'::jsonb
$$;

CREATE FUNCTION sophia.runtime_native_interactive_settle(p_token bytea,p_unit text,p_bridge text,p_request jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_interactive_runs:=sophia.native_interactive_runtime_scope(p_token,p_unit,p_bridge,p_request,false);
 s sophia.research_reservations;
BEGIN
 IF p_request->>'outcome' IS DISTINCT FROM 'uncertain'
  OR (p_request-'attemptId'-'nativeSessionId'-'reservationId'-'outcome')<>'{}'::jsonb THEN
  RAISE EXCEPTION 'The runtime cannot verify terminal interactive usage' USING ERRCODE='22023'; END IF;
 SELECT * INTO s FROM sophia.research_reservations WHERE (project_id,allowance_id,id)=(r.project_id,r.allowance_id,
  sophia.uuid_or_null(p_request->>'reservationId'));
 IF NOT FOUND THEN RAISE EXCEPTION 'Native interactive reservation not found' USING ERRCODE='22023'; END IF;
 s:=sophia.end_research_reservation(r.project_id,s.id,'uncertain',NULL,sophia.native_interactive_unverified_usage(),NULL);
 RETURN jsonb_build_object('reservationId',s.id,'state',s.state,'settledUsd',s.settled_usd);
END $$;

-- The admission slice does not publish the runtime's text or arbitrary event/receipt payloads.
CREATE FUNCTION sophia.guard_native_interactive_observation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM sophia.native_interactive_runs r JOIN sophia.execution_bindings b
  ON (b.project_id,b.attempt_id)=(r.project_id,r.attempt_id)
  WHERE (b.project_id,b.id)=(NEW.project_id,NEW.binding_id)) THEN
  IF NEW.type<>'turn/end' THEN RETURN NULL; END IF;
  NEW.data:=jsonb_build_object('reason',jsonb_build_object('kind',CASE WHEN NEW.data->'reason'->>'kind'='completed'
    THEN 'completed' ELSE 'ended' END));
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER native_interactive_observation BEFORE INSERT ON sophia.native_observations
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_observation();

CREATE FUNCTION sophia.finish_native_interactive_turn() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_interactive_runs; reservation uuid; completed boolean:=NEW.data->'reason'->>'kind'='completed';
BEGIN
 SELECT r0.* INTO r FROM sophia.native_interactive_runs r0 JOIN sophia.execution_bindings b
  ON (b.project_id,b.attempt_id)=(r0.project_id,r0.attempt_id)
  JOIN sophia.goals g ON (g.project_id,g.id)=(r0.project_id,r0.goal_id)
  JOIN sophia.runtime_commands cmd ON (cmd.project_id,cmd.binding_id)=(b.project_id,b.id)
  WHERE (b.project_id,b.id)=(NEW.project_id,NEW.binding_id)
   AND cmd.kind='create' AND cmd.authority_epoch=g.authority_epoch AND g.status IN ('ready','running','checking');
 IF NOT FOUND THEN RETURN NEW; END IF;
 UPDATE sophia.jobs SET state=CASE WHEN completed THEN 'succeeded' ELSE 'failed' END,
  reason=CASE WHEN completed THEN NULL ELSE 'Native interactive turn ended without a completed draft' END
 WHERE (project_id,id)=(r.project_id,r.task_id) AND state IN ('pending','running');
 IF NOT FOUND THEN RETURN NEW; END IF;
 FOR reservation IN SELECT id FROM sophia.research_reservations WHERE (project_id,allowance_id)=(r.project_id,r.allowance_id)
  AND state='reserved' ORDER BY id LOOP
  PERFORM sophia.end_research_reservation(r.project_id,reservation,'uncertain',NULL,sophia.native_interactive_unverified_usage(),NULL);
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER native_interactive_turn_end AFTER INSERT ON sophia.native_observations
 FOR EACH ROW WHEN (NEW.type='turn/end') EXECUTE FUNCTION sophia.finish_native_interactive_turn();

REVOKE ALL ON sophia.native_interactive_budgets,sophia.native_interactive_grants,
 sophia.native_interactive_source_releases,sophia.native_interactive_runs FROM PUBLIC;
REVOKE ALL ON FUNCTION sophia.guard_native_interactive_authority(),sophia.native_interactive_tool_digest(),
 sophia.native_interactive_role(sophia.native_interactive_grants),sophia.native_interactive_brief(uuid,bigint,uuid),
 sophia.native_interactive_qualified(sophia.native_interactive_grants,sophia.runtime_instances),
 sophia.native_interactive_budget_used(sophia.native_interactive_grants),
 sophia.native_interactive_releases(sophia.native_interactive_grants,jsonb),sophia.lock_native_interactive_releases(uuid,uuid,jsonb),
 sophia.native_interactive_quote(sophia.native_interactive_grants,sophia.runtime_instances,jsonb,jsonb),
 sophia.native_interactive_visible(sophia.native_interactive_runs),sophia.read_native_interactive_preflight(uuid,boolean),
 sophia.read_native_interactive(uuid,uuid),sophia.start_native_interactive(uuid,bigint,uuid,bigint,uuid,text,text,boolean),
 sophia.native_interactive_current(sophia.native_interactive_runs,sophia.runtime_instances),
 sophia.native_interactive_delivery_ineligible(sophia.outbox,sophia.execution_bindings,sophia.runtime_instances),
 sophia.native_interactive_create_payload(),sophia.guard_native_interactive_command(),
 sophia.dispatch_native_interactive_checked(uuid,uuid,uuid),sophia.native_interactive_runtime_scope(bytea,text,text,jsonb,boolean),
 sophia.runtime_native_interactive_context(bytea,text,text,jsonb),sophia.runtime_native_interactive_reserve(bytea,text,text,jsonb),
 sophia.runtime_native_interactive_settle(bytea,text,text,jsonb),sophia.native_interactive_unverified_usage(),
 sophia.guard_native_interactive_observation(),
 sophia.finish_native_interactive_turn() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_native_interactive_preflight(uuid,boolean),sophia.read_native_interactive(uuid,uuid),
 sophia.start_native_interactive(uuid,bigint,uuid,bigint,uuid,text,text,boolean),
 sophia.runtime_native_interactive_context(bytea,text,text,jsonb),sophia.runtime_native_interactive_reserve(bytea,text,text,jsonb),
 sophia.runtime_native_interactive_settle(bytea,text,text,jsonb) TO sophia_api;
GRANT EXECUTE ON FUNCTION sophia.dispatch_native_interactive_checked(uuid,uuid,uuid) TO sophia_worker;

COMMIT;
