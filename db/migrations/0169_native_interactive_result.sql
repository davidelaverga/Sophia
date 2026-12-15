-- A89: a delivered A88 attempt can retain one Finch B1 in the existing Explore store.
BEGIN;

ALTER TABLE sophia.managed_explore_sessions
 ADD COLUMN native_run_id uuid,
 ALTER COLUMN member_revision DROP NOT NULL,
 ALTER COLUMN grant_id DROP NOT NULL,
 ALTER COLUMN grant_revision DROP NOT NULL,
 ALTER COLUMN route_id DROP NOT NULL,
 ALTER COLUMN credential_generation DROP NOT NULL,
 ALTER COLUMN seed_entry_id DROP NOT NULL,
 ALTER COLUMN seed_revision DROP NOT NULL,
 ALTER COLUMN seed_source_id DROP NOT NULL,
 ALTER COLUMN seed_sha256 DROP NOT NULL,
 ALTER COLUMN seed_text DROP NOT NULL,
 ALTER COLUMN reserved_micros DROP NOT NULL,
 ADD UNIQUE(project_id,native_run_id),
 ADD FOREIGN KEY(project_id,native_run_id) REFERENCES sophia.native_interactive_runs(project_id,id),
 ADD CONSTRAINT managed_explore_session_origin CHECK (
  num_nonnulls(member_revision,grant_id,grant_revision,route_id,credential_generation,seed_entry_id,
   seed_revision,seed_source_id,seed_sha256,seed_text,reserved_micros)=CASE WHEN native_run_id IS NULL THEN 11 ELSE 0 END
 );

-- The existing pilot debit applies to note-funded sessions only. The native session already has its A88 allowance.
DROP TRIGGER reserve_managed_explore_pilot_budget ON sophia.managed_explore_sessions;
CREATE TRIGGER reserve_managed_explore_pilot_budget BEFORE INSERT ON sophia.managed_explore_sessions
 FOR EACH ROW WHEN (NEW.native_run_id IS NULL) EXECUTE FUNCTION sophia.reserve_managed_explore_pilot_budget();

ALTER TABLE sophia.managed_explore_source_packages
 ADD COLUMN native_run_id uuid,
 ALTER COLUMN turn_id DROP NOT NULL,
 ADD UNIQUE(project_id,native_run_id),
 ADD FOREIGN KEY(project_id,native_run_id) REFERENCES sophia.native_interactive_runs(project_id,id),
 ADD CONSTRAINT managed_explore_package_origin CHECK (
  (native_run_id IS NULL AND turn_id IS NOT NULL AND manifest->>'format'='sophia.prototype-source.v1')
  OR (native_run_id IS NOT NULL AND turn_id IS NULL AND manifest->>'format'='sophia.prototype-source.native.v1'
   AND provider_source_artifact_id IS NULL AND provider_source_request_id IS NULL)
 );

CREATE TABLE sophia.native_interactive_results (
 project_id uuid NOT NULL,
 run_id uuid NOT NULL,
 session_id uuid NOT NULL,
 version_id uuid NOT NULL,
 fingerprint bytea NOT NULL CHECK(octet_length(fingerprint)=32),
 receipt jsonb NOT NULL,
 PRIMARY KEY(project_id,run_id),
 UNIQUE(project_id,session_id,version_id),
 FOREIGN KEY(project_id,run_id) REFERENCES sophia.native_interactive_runs(project_id,id),
 FOREIGN KEY(project_id,session_id,version_id)
  REFERENCES sophia.managed_explore_source_packages(project_id,session_id,version_id)
);
ALTER TABLE sophia.native_interactive_results ENABLE ROW LEVEL SECURITY;

-- One checked result writer. Once linked, the session's direction and the B1 records are historical facts.
CREATE FUNCTION sophia.guard_native_interactive_result() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE retained_session uuid:=coalesce(sophia.uuid_or_null(to_jsonb(OLD)->>'session_id'),sophia.uuid_or_null(to_jsonb(OLD)->>'id'));
BEGIN
 IF EXISTS(SELECT 1 FROM sophia.native_interactive_results x
   WHERE (x.project_id,x.session_id)=(OLD.project_id,retained_session)) THEN
  RAISE EXCEPTION 'A retained native prototype is immutable' USING ERRCODE='55000';
 END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER managed_explore_native_session_immutable BEFORE UPDATE OR DELETE ON sophia.managed_explore_sessions
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_result();
CREATE TRIGGER managed_explore_native_direction_immutable BEFORE UPDATE OR DELETE ON sophia.managed_explore_directions
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_result();
CREATE TRIGGER managed_explore_native_version_immutable BEFORE UPDATE OR DELETE ON sophia.managed_explore_versions
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_result();
CREATE TRIGGER managed_explore_native_package_immutable BEFORE UPDATE OR DELETE ON sophia.managed_explore_source_packages
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_result();
CREATE TRIGGER managed_explore_native_files_immutable BEFORE UPDATE OR DELETE ON sophia.managed_explore_source_package_files
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_result();
CREATE TRIGGER native_interactive_result_immutable BEFORE UPDATE OR DELETE ON sophia.native_interactive_results
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_result();

-- Frozen input access and explicit releases govern retained display. Installation expiry alone does not erase
-- a retained draft. Runtime replay still requires a current installation and the original lease.
CREATE FUNCTION sophia.native_interactive_display_allowed(p_project uuid,p_run uuid,p_actor uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.native_interactive_runs r
  JOIN sophia.native_interactive_grants q ON (q.project_id,q.id)=(r.project_id,r.grant_id)
  JOIN sophia.project_members m ON (m.project_id,m.actor_id)=(r.project_id,r.actor_id)
  JOIN sophia.projects p ON p.id=r.project_id
  WHERE (r.project_id,r.id,r.actor_id)=(p_project,p_run,p_actor) AND p.archived_at IS NULL
   AND m.active AND m.role IN ('admin','editor')
   AND q.revoked_at IS NULL AND q.egress_revoked_at IS NULL
   AND sophia.native_interactive_releases(q,r.brief)=r.source_releases
   AND sophia.native_static_design_sources_visible(r.project_id,r.brief->'sources')
 )
$$;

CREATE FUNCTION sophia.lock_native_interactive_result_inputs(r sophia.native_interactive_runs) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM 1 FROM sophia.project_members WHERE (project_id,actor_id)=(r.project_id,r.actor_id) FOR SHARE;
 PERFORM 1 FROM sophia.native_interactive_grants WHERE (project_id,id)=(r.project_id,r.grant_id) FOR SHARE;
 PERFORM sophia.lock_native_interactive_releases(r.project_id,r.grant_id,r.brief);
 PERFORM 1 FROM sophia.source_objects s
  WHERE s.project_id=r.project_id AND r.brief->'sources' @> jsonb_build_array(jsonb_build_object('sourceId',s.id))
  ORDER BY s.id FOR SHARE;
END $$;

-- Existing job completion drives goal/attempt state and invalidation. An A88 success without a result is
-- terminal for the work, but only the version transaction can make the goal completed.
CREATE FUNCTION sophia.native_interactive_project_terminal_job() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_interactive_runs; retained boolean; rev bigint;
BEGIN
 SELECT * INTO r FROM sophia.native_interactive_runs WHERE (project_id,task_id)=(NEW.project_id,NEW.id);
 IF NOT FOUND THEN RETURN NEW; END IF;
 retained:=NEW.state='succeeded' AND EXISTS(
  SELECT 1 FROM sophia.native_interactive_results WHERE (project_id,run_id)=(r.project_id,r.id)
 );
 UPDATE sophia.work_attempts SET state=CASE WHEN retained THEN 'accepted'
  WHEN NEW.state='outcome_unknown' THEN 'outcome_unknown' WHEN NEW.state='cancelled' THEN 'stopped' ELSE 'failed' END
 WHERE (project_id,id)=(r.project_id,r.attempt_id) AND state IN ('admitted','running','checking');
 UPDATE sophia.execution_bindings SET state=CASE WHEN NEW.state='outcome_unknown' THEN 'lost' ELSE 'settled' END
 WHERE (project_id,attempt_id)=(r.project_id,r.attempt_id) AND state IN ('created','launching','running','idle');
 UPDATE sophia.goals SET state_revision=state_revision+1,
  status=CASE WHEN retained THEN 'completed' WHEN NEW.state='outcome_unknown' THEN 'checking' ELSE 'stopped' END
 WHERE (project_id,id)=(r.project_id,r.goal_id) AND status IN ('ready','running','checking')
 RETURNING state_revision INTO rev;
 IF rev IS NOT NULL THEN
  PERFORM sophia.emit_service_event(r.project_id,'native_task.progress','job',r.task_id,rev,'native_task.native_interactive');
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER native_interactive_project_terminal_job AFTER UPDATE OF state ON sophia.jobs
 FOR EACH ROW WHEN (NEW.kind='native_interactive' AND OLD.state IS DISTINCT FROM NEW.state
  AND NEW.state IN ('succeeded','failed','cancelled','outcome_unknown'))
 EXECUTE FUNCTION sophia.native_interactive_project_terminal_job();

-- A finished but unverified call may accompany a checked artifact. The existing project/grant locks also
-- fence new calls and reconciliation. This guard takes the allowance lock and checks the ledger without changing it.
CREATE FUNCTION sophia.native_interactive_result_accounting(r sophia.native_interactive_runs,
 q sophia.native_interactive_grants) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE a sophia.research_allowances; held numeric; spent numeric; invalid boolean; budget_cap numeric;
BEGIN
 SELECT * INTO STRICT a FROM sophia.research_allowances
  WHERE (project_id,id,root_job_id)=(r.project_id,r.allowance_id,r.task_id) FOR UPDATE;
 SELECT cap_usd INTO STRICT budget_cap FROM sophia.native_interactive_budgets WHERE (project_id,id)=(q.project_id,q.budget_id);
 SELECT coalesce(sum(reserved_usd) FILTER (WHERE state='uncertain'),0),coalesce(sum(settled_usd),0),
  coalesce(bool_or(state='reserved' OR kind<>'model' OR purpose<>'call' OR provider<>q.provider
   OR (state='uncertain' AND usage IS DISTINCT FROM sophia.native_interactive_unverified_usage())),false)
 INTO held,spent,invalid FROM sophia.research_reservations
 WHERE (project_id,allowance_id)=(r.project_id,r.allowance_id);
 IF invalid OR a.reserved_usd<>0 OR a.uncertain_usd<>held OR a.spent_usd<>spent
  OR a.cap_usd IS DISTINCT FROM (r.receipt->'resource'->>'capUsd')::numeric OR spent+held>a.cap_usd
  OR a.overrun_usd>a.reconciled_overrun_usd OR sophia.native_interactive_budget_used(q)>budget_cap THEN
  RAISE EXCEPTION 'Native result accounting needs fully held terminal calls within the admitted cap' USING ERRCODE='40001';
 END IF;
 RETURN jsonb_build_object('state',CASE WHEN held>0 THEN 'unverified' ELSE 'no_unverified_usage' END,
  'heldUsd',a.uncertain_usd::text);
END $$;

CREATE FUNCTION sophia.runtime_native_interactive_result(p_token bytea,p_unit text,p_bridge text,p jsonb,
 p_source bytea,p_entry bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE rt sophia.runtime_instances:=sophia.runtime_lease(p_token,p_unit,p_bridge);
 r sophia.native_interactive_runs; q sophia.native_interactive_grants; b sophia.execution_bindings;
 g sophia.goals; cmd sophia.runtime_commands; job sophia.jobs; a sophia.work_attempts;
 prior sophia.native_interactive_results; accounting jsonb;
 v sophia.managed_explore_versions; behavior text:=p->>'behaviorContract'; vectors text:=p->>'testVectors';
 behavior_sha text:=encode(sha256(convert_to(behavior,'UTF8')),'hex');
 vectors_sha text:=encode(sha256(convert_to(vectors,'UTF8')),'hex');
 source_text text; entry_text text; authored jsonb; marker text:='<!-- sophia:styles -->';
 submission uuid:=sophia.uuid_or_null(p->>'submissionId');
 request_sha bytea; pack jsonb; pack_sha text; files jsonb; f record; receipt jsonb;
BEGIN
 SELECT * INTO r FROM sophia.native_interactive_runs WHERE (project_id,id,attempt_id)=
  (rt.project_id,sophia.uuid_or_null(p->>'runId'),sophia.uuid_or_null(p->>'attemptId'));
 IF NOT FOUND THEN RAISE EXCEPTION 'Native interactive attempt not found' USING ERRCODE='22023'; END IF;

 -- The project and runtime lease already lead this lock order. Terminal observations, Stop and withdrawal
 -- use the same project fence; qualification, frozen inputs and allowance stay fixed through commit.
 PERFORM 1 FROM sophia.research_grants WHERE project_id=r.project_id FOR UPDATE;
 PERFORM sophia.lock_native_interactive_result_inputs(r);
 SELECT * INTO STRICT q FROM sophia.native_interactive_grants WHERE (project_id,id)=(r.project_id,r.grant_id);
 PERFORM 1 FROM sophia.executor_resources WHERE (project_id,id)=(r.project_id,q.resource_id) FOR SHARE;
 SELECT * INTO STRICT g FROM sophia.goals WHERE (project_id,id)=(r.project_id,r.goal_id) FOR UPDATE;
 SELECT * INTO STRICT a FROM sophia.work_attempts WHERE (project_id,id)=(r.project_id,r.attempt_id) FOR UPDATE;
 SELECT * INTO STRICT job FROM sophia.jobs WHERE (project_id,id)=(r.project_id,r.task_id) FOR UPDATE;
 SELECT * INTO b FROM sophia.execution_bindings WHERE (project_id,attempt_id)=(r.project_id,r.attempt_id)
  AND (resource_id,runtime_unit_id,native_session_id)=(rt.resource_id,p_unit,p->>'nativeSessionId') FOR UPDATE;
 SELECT * INTO cmd FROM sophia.runtime_commands WHERE (project_id,id,attempt_id,binding_id,runtime_id,command_id)=
  (r.project_id,sophia.uuid_or_null(p->>'commandId'),r.attempt_id,b.id,rt.id,job.command_id) AND kind='create' FOR SHARE;
 IF submission IS NULL OR cmd.id IS NULL OR rt.state<>'active'
  OR (cmd.authority_epoch,g.revision,g.authority_epoch) IS DISTINCT FROM (a.authority_epoch,a.goal_revision,a.authority_epoch)
  OR cmd.authority_epoch::text IS DISTINCT FROM p->>'authorityEpoch'
  OR NOT EXISTS(SELECT 1 FROM sophia.runtime_receipts rr WHERE (rr.project_id,rr.runtime_command_id,rr.stage,rr.native_session_id)
   =(r.project_id,cmd.id,'delivered',b.native_session_id))
  OR (q.runtime_id,r.lease_id) IS DISTINCT FROM (rt.id,rt.lease_id)
  OR NOT coalesce(sophia.native_interactive_current(r,rt),false)
  OR NOT sophia.native_interactive_display_allowed(r.project_id,r.id,r.actor_id)
  OR (r.brief->>'sha256',r.brief->>'sourceDigest') IS DISTINCT FROM (p->>'briefSha256',p->>'sourceDigest') THEN
  RAISE EXCEPTION 'Stale native interactive result authority' USING ERRCODE='40001';
 END IF;

 IF p_source IS NULL OR p_entry IS NULL OR octet_length(p_source) NOT BETWEEN 1 AND 2097152
  OR octet_length(p_entry) NOT BETWEEN 1 AND 2097152 OR octet_length(p::text)>262144
  OR p->>'sourceSha256' IS DISTINCT FROM encode(sha256(p_source),'hex')
  OR p->>'entrySha256' IS DISTINCT FROM encode(sha256(p_entry),'hex') THEN
  RAISE EXCEPTION 'Invalid native prototype bytes' USING ERRCODE='22023';
 END IF;
 request_sha:=sha256(convert_to(p::text,'UTF8'));
 SELECT * INTO prior FROM sophia.native_interactive_results WHERE (project_id,run_id)=(r.project_id,r.id);
 IF FOUND THEN
  IF prior.fingerprint=request_sha AND sophia.native_interactive_display_allowed(r.project_id,r.id,r.actor_id)
   AND EXISTS(SELECT 1 FROM sophia.managed_explore_versions stored
    CROSS JOIN LATERAL sophia.managed_explore_verified_package(stored,r.actor_id) verified
    WHERE (stored.project_id,stored.session_id,stored.id)=(r.project_id,prior.session_id,prior.version_id)) THEN
   RETURN prior.receipt;
  END IF;
  RAISE EXCEPTION 'Stale or conflicting native result replay' USING ERRCODE='40001';
 END IF;

 IF job.state<>'running' OR a.state<>'running' OR g.status<>'running' OR b.state NOT IN ('running','idle')
  OR NOT coalesce(cmd.answered_stage IN ('delivered','checked','incorporation_observed'),false) THEN
  RAISE EXCEPTION 'Native prototype needs a live delivered attempt' USING ERRCODE='40001';
 END IF;
 accounting:=sophia.native_interactive_result_accounting(r,q);

 -- The accepted, source-released Brief names B and pins both independent evidence documents by digest.
 -- The mission note limit is smaller than the fixtures. The runtime submits their exact UTF-8 bytes.
 -- The preview browser checks the actual transitions.
 IF p->>'selection' IS DISTINCT FROM 'B'
  OR behavior_sha IS DISTINCT FROM '1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506'
  OR vectors_sha IS DISTINCT FROM '2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86'
  OR NOT EXISTS(
   SELECT 1 FROM sophia.source_texts source
   CROSS JOIN LATERAL (SELECT string_to_array(source.body,E'\n') AS lines) brief
   WHERE (source.project_id,source.source_id)=(r.project_id,(r.brief->>'sourceId')::uuid)
    AND ARRAY['Finch B1 direction B '||(p->'direction'->>'id'),'Finch B1 behavior SHA-256 '||behavior_sha,
     'Finch B1 vectors SHA-256 '||vectors_sha] <@ brief.lines
    AND (SELECT count(*) FROM unnest(brief.lines) line WHERE line LIKE 'Finch B1 direction %')=1
  )
  OR NOT sophia.managed_explore_direction_output((p->'direction')-'id')
  OR NOT sophia.managed_explore_output_text(p->'changeSummary',2000)
  OR NOT sophia.managed_explore_output_texts(p->'acceptanceCriteria')
  OR NOT sophia.managed_explore_output_texts(p->'mockReplacements')
  OR NOT sophia.managed_explore_output_texts(p->'limitations') THEN
  RAISE EXCEPTION 'Invalid native Finch evidence or direction' USING ERRCODE='22023';
 END IF;

 source_text:=convert_from(p_source,'UTF8');
 entry_text:=convert_from(p_entry,'UTF8');
 CASE p->>'profile'
  WHEN 'standalone-html-v1' THEN
   IF p_source<>p_entry THEN RAISE EXCEPTION 'Native identity export differs from source' USING ERRCODE='22023'; END IF;
  WHEN 'html-css-v1' THEN
   authored:=source_text::jsonb;
   IF jsonb_typeof(authored) IS DISTINCT FROM 'object' OR authored-ARRAY['html','css']<>'{}'::jsonb
    OR jsonb_typeof(authored->'html') IS DISTINCT FROM 'string' OR jsonb_typeof(authored->'css') IS DISTINCT FROM 'string'
    OR length(authored->>'html')-length(replace(authored->>'html',marker,''))<>length(marker)
    OR strpos(lower(authored->>'css'),'</style')>0
    OR replace(authored->>'html',marker,'<style>'||(authored->>'css')||'</style>')<>entry_text THEN
    RAISE EXCEPTION 'Native export differs from source transform' USING ERRCODE='22023';
   END IF;
  ELSE RAISE EXCEPTION 'Unknown native prototype profile' USING ERRCODE='22023';
 END CASE;

 v.project_id:=r.project_id;
 v.session_id:=gen_random_uuid();
 v.id:=gen_random_uuid();
 v.number:=1;
 v.direction_id:=sophia.uuid_or_null(p->'direction'->>'id');
 v.entry_source_id:=gen_random_uuid();
 v.entry_sha256:=p->>'entrySha256';
 v.change_summary:=p->>'changeSummary';
 v.acceptance_criteria:=ARRAY(SELECT jsonb_array_elements_text(p->'acceptanceCriteria'));
 v.mock_replacements:=ARRAY(SELECT jsonb_array_elements_text(p->'mockReplacements'));
 v.limitations:=ARRAY(SELECT jsonb_array_elements_text(p->'limitations'));
 v.component_ids:=ARRAY(SELECT jsonb_array_elements_text(p->'componentIds'));
 v.manifest:=sophia.managed_explore_manifest(v,octet_length(p_entry));
 v.manifest_sha256:=sophia.managed_explore_manifest_digest(v,octet_length(p_entry));
 files:=jsonb_build_object(
  'source',sophia.managed_explore_package_file(gen_random_uuid(),
   CASE WHEN p->>'profile'='standalone-html-v1' THEN 'source.html' ELSE 'source.json' END,
   CASE WHEN p->>'profile'='standalone-html-v1' THEN 'text/html' ELSE 'application/json' END,source_text),
  'export',v.manifest->'files'->0,
  'behavior',sophia.managed_explore_package_file(gen_random_uuid(),'behavior-contract.json','application/json',behavior),
  'vectors',sophia.managed_explore_package_file(gen_random_uuid(),'test-vectors.json','application/json',vectors)
 );
 pack:=jsonb_build_object('format','sophia.prototype-source.native.v1','projectId',r.project_id,'profile',p->>'profile',
  'sessionId',v.session_id,'versionId',v.id,'directionId',v.direction_id,'parentVersionId',NULL,'selection','B',
  'previewManifestSha256',v.manifest_sha256,'files',files,'componentIds',v.component_ids,'brief',r.brief,
  'releases',r.source_releases,'releasesSha256',encode(sha256(convert_to(sophia.managed_explore_canonical_json(r.source_releases),'UTF8')),'hex'),
  'viewport',jsonb_build_object('width',1280,'height',800),'runtime','sophia.prototype-preview.sandbox.v1','assets','self-contained',
  'producer',jsonb_build_object('adapter','sophia.native-interactive.v1','runId',r.id,'goalId',r.goal_id,'taskId',r.task_id,
   'attemptId',r.attempt_id,'submissionId',submission,'commandId',cmd.id,'bindingId',b.id,'nativeSessionId',b.native_session_id,
   'authorityEpoch',cmd.authority_epoch,'runtimeId',rt.id,'runtimeLeaseId',rt.lease_id,'runtimeUnitId',rt.runtime_unit_id,
   'resourceId',q.resource_id,'resourceRevision',q.resource_revision,'grantId',q.id,'termsId',r.terms_id,
   'routeId','native-interactive-v1','provider',q.provider,'model',q.model,'bundle',rt.bundle,'dshVersion',rt.dsh_version,
   'executorDigest',q.executor_digest,'presetDigest',q.preset_digest,'routeDigest',q.route_digest,
   'toolDigest',sophia.native_interactive_tool_digest(),'sandboxDigest',q.sandbox_digest,'egressDigest',q.egress_digest)
 );
 pack_sha:=encode(sha256(convert_to(sophia.managed_explore_canonical_json(pack),'UTF8')),'hex');

 INSERT INTO sophia.managed_explore_sessions(project_id,id,founder_id,native_run_id)
 VALUES(r.project_id,v.session_id,r.actor_id,r.id);
 INSERT INTO sophia.managed_explore_directions(project_id,session_id,id,revision,position,candidate)
 VALUES(r.project_id,v.session_id,v.direction_id,1,1,(p->'direction')-'id');
 UPDATE sophia.managed_explore_sessions SET selected_direction_id=v.direction_id WHERE (project_id,id)=(r.project_id,v.session_id);

 FOR f IN SELECT attachment.role,attachment.body,descriptor.file,(descriptor.file->>'sourceId')::uuid AS id
  FROM (VALUES ('source',source_text),('export',entry_text),('behavior',behavior),('vectors',vectors)) attachment(role,body)
  CROSS JOIN LATERAL (SELECT files->attachment.role AS file) descriptor
 LOOP
  INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state)
  VALUES(r.project_id,f.id,r.actor_id,'private',f.file->>'sha256',f.file->>'mime',
   'inline/'||r.project_id||'/'||f.id,(f.file->>'bytes')::bigint,true,'ready');
  INSERT INTO sophia.managed_explore_entry_bodies VALUES(r.project_id,f.id,f.body);
  INSERT INTO sophia.source_dependencies(project_id,source_id,derived_source_id)
  SELECT r.project_id,(source->>'sourceId')::uuid,f.id FROM jsonb_array_elements(r.brief->'sources') AS source;
 END LOOP;

 INSERT INTO sophia.managed_explore_versions SELECT (v).*;
 INSERT INTO sophia.managed_explore_source_packages(project_id,session_id,version_id,native_run_id,manifest,manifest_sha256)
 VALUES(r.project_id,v.session_id,v.id,r.id,pack,pack_sha);
 INSERT INTO sophia.managed_explore_source_package_files(project_id,session_id,version_id,role,source_id)
 SELECT r.project_id,v.session_id,v.id,role,(file->>'sourceId')::uuid FROM jsonb_each(files) AS member(role,file)
 WHERE role<>'export';

 IF NOT coalesce(sophia.native_interactive_current(r,rt),false) THEN
  RAISE EXCEPTION 'Native interactive qualification expired during result commit' USING ERRCODE='40001';
 END IF;
 receipt:=jsonb_build_object('runId',r.id,'goalId',r.goal_id,'taskId',r.task_id,'attemptId',r.attempt_id,
  'submissionId',submission,'revision',g.state_revision+1,'stage','draft_ready','accounting',accounting,
  'result',jsonb_build_object('sessionId',v.session_id,'versionId',v.id,'directionId',v.direction_id,
   'entrySha256',v.entry_sha256,'manifestSha256',v.manifest_sha256,'packageSha256',pack_sha));
 INSERT INTO sophia.native_interactive_results VALUES(r.project_id,r.id,v.session_id,v.id,request_sha,receipt);
 UPDATE sophia.jobs SET state='succeeded',result_source_id=v.entry_source_id
 WHERE (project_id,id)=(r.project_id,r.task_id);
 RETURN receipt;
END $$;


CREATE FUNCTION sophia.managed_explore_session_source_allowed(s sophia.managed_explore_sessions) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT CASE WHEN s.native_run_id IS NOT NULL
 THEN sophia.native_interactive_display_allowed(s.project_id,s.native_run_id,s.founder_id)
 ELSE EXISTS(
  SELECT 1 FROM sophia.managed_explore_seed(s.project_id,s.founder_id,s.seed_entry_id) seed
  WHERE (seed.revision,seed.source_id,seed.sha256)=(s.seed_revision,s.seed_source_id,s.seed_sha256)
 ) END
$$;

CREATE FUNCTION sophia.managed_explore_lock_preview_session(p_project uuid,p_session uuid)
RETURNS sophia.managed_explore_sessions LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; r sophia.native_interactive_runs;
BEGIN
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO s FROM sophia.managed_explore_sessions WHERE (project_id,id,founder_id)=(p_project,p_session,sophia.actor_id());
 IF s.native_run_id IS NULL THEN RETURN sophia.managed_explore_lock_session(p_project,p_session); END IF;
 SELECT * INTO STRICT r FROM sophia.native_interactive_runs WHERE (project_id,id)=(p_project,s.native_run_id);
 PERFORM sophia.lock_native_interactive_result_inputs(r);
 IF NOT sophia.managed_explore_session_source_allowed(s) THEN
  RAISE EXCEPTION 'Explore session not found' USING ERRCODE='22023';
 END IF;
 RETURN s;
END $$;

CREATE OR REPLACE FUNCTION sophia.managed_explore_owned_session(p_project uuid, p_session uuid)
RETURNS sophia.managed_explore_sessions LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT s FROM sophia.managed_explore_sessions s
 WHERE s.project_id=p_project AND s.id=p_session AND s.founder_id=sophia.actor_id() AND sophia.can_edit(p_project)
   AND sophia.managed_explore_session_source_allowed(s)
   AND EXISTS(SELECT 1 FROM sophia.projects p WHERE p.id=s.project_id AND p.archived_at IS NULL)
$$;

CREATE OR REPLACE FUNCTION sophia.read_managed_explore_session(p_project uuid, p_session uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; turns jsonb; directions jsonb; versions jsonb; approvals jsonb; origin jsonb;
BEGIN
 s:=sophia.managed_explore_owned_session(p_project,p_session);
 IF s.id IS NULL THEN RAISE EXCEPTION 'Explore session not found' USING ERRCODE='22023'; END IF;
 SELECT jsonb_agg(jsonb_build_object('id',t.id,'kind',t.kind,'status',t.status,'instruction',t.instruction,
  'reply',t.reply,'resultVersionId',t.result_version_id,'error',t.error) ORDER BY t.sequence)
 INTO turns FROM sophia.managed_explore_turns t WHERE t.project_id=p_project AND t.session_id=p_session;
 SELECT jsonb_agg(d.candidate||jsonb_build_object('id',d.id,'revision',d.revision) ORDER BY d.position)
 INTO directions FROM sophia.managed_explore_directions d WHERE d.project_id=p_project AND d.session_id=p_session
 AND d.revision=(SELECT max(revision) FROM sophia.managed_explore_directions WHERE project_id=p_project AND session_id=p_session);
 SELECT jsonb_agg(jsonb_build_object('id',v.id,'number',v.number,'parentVersionId',v.parent_version_id,
  'directionId',v.direction_id,'entrySha256',v.entry_sha256,'manifestSha256',v.manifest_sha256,'changeSummary',v.change_summary,
  'acceptanceCriteria',v.acceptance_criteria,'mockReplacements',v.mock_replacements) ORDER BY v.number)
 INTO versions FROM sophia.managed_explore_versions v
 CROSS JOIN LATERAL sophia.managed_explore_version_entry(v,s.founder_id) AS retained
 WHERE v.project_id=p_project AND v.session_id=p_session;
 SELECT jsonb_agg(jsonb_build_object('id',a.id,'versionId',a.version_id,'manifestSha256',a.manifest_sha256,
  'approvedAt',to_char(a.approved_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
  'acceptanceCriteria',a.acceptance_criteria) ORDER BY a.approved_at)
 INTO approvals FROM sophia.managed_explore_approvals a WHERE a.project_id=p_project AND a.session_id=p_session;
 IF s.native_run_id IS NOT NULL THEN
  SELECT jsonb_build_object('origin','native_interactive','runId',id,'brief',brief) INTO STRICT origin
  FROM sophia.native_interactive_runs WHERE (project_id,id)=(s.project_id,s.native_run_id);
 ELSE
  origin:=jsonb_build_object('seed',sophia.managed_explore_seed_view(s.seed_entry_id,s.seed_revision,s.seed_text,s.seed_sha256),
   'funding',sophia.managed_explore_funding_view(s.route_id));
 END IF;
 RETURN origin||jsonb_build_object('id',s.id,'revision',s.revision,'turns',coalesce(turns,'[]'::jsonb),
  'directions',coalesce(directions,'[]'::jsonb),'selectedDirectionId',s.selected_direction_id,
  'versions',coalesce(versions,'[]'::jsonb),'approvals',coalesce(approvals,'[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION sophia.issue_managed_explore_preview(p_project uuid, p_session uuid, p_version uuid, p_key text,
 p_manifest text, p_entry text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; v sophia.managed_explore_versions; result jsonb;
 issued timestamptz:=clock_timestamp(); expires timestamptz; token text;
 digest text:=encode(sha256(convert_to(jsonb_build_array('preview',p_session,p_version,p_manifest,p_entry)::text,'UTF8')),'hex');
BEGIN
 s:=sophia.managed_explore_lock_preview_session(p_project,p_session);
 SELECT * INTO v FROM sophia.managed_explore_versions WHERE project_id=p_project AND session_id=p_session AND id=p_version;
 IF NOT FOUND THEN RAISE EXCEPTION 'Prototype version not found' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.managed_explore_version_entry(v,s.founder_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Prototype version not found' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.source_objects WHERE project_id=p_project AND id=v.entry_source_id
  AND eligible AND state='ready' AND scope='private' AND sha256=v.entry_sha256 FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Prototype version not found' USING ERRCODE='22023'; END IF;
 result:=sophia.managed_explore_prior(p_project,s.founder_id,p_key,digest);
 IF result IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM sophia.managed_explore_preview_permits
    WHERE token_sha256=encode(sha256(convert_to(result->>'token','UTF8')),'hex') AND expires_at>clock_timestamp()) THEN
   RAISE EXCEPTION 'Expired Explore preview permit requires a new key' USING ERRCODE='40001'; END IF;
  RETURN result;
 END IF;
 IF v.manifest_sha256 IS DISTINCT FROM p_manifest OR v.entry_sha256 IS DISTINCT FROM p_entry THEN
  RAISE EXCEPTION 'Stale prototype entry or manifest digest' USING ERRCODE='40001'; END IF;
 token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 expires:=issued+interval '10 minutes';
 INSERT INTO sophia.managed_explore_preview_permits(token_sha256,project_id,session_id,version_id,actor_id,
  manifest_sha256,entry_sha256,issued_at,expires_at) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),
  p_project,p_session,p_version,s.founder_id,p_manifest,p_entry,issued,expires);
 result:=jsonb_build_object('token',token,'expiresAt',to_char(expires AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
  'versionId',v.id,'entrySha256',v.entry_sha256,'manifestSha256',v.manifest_sha256);
 INSERT INTO sophia.managed_explore_requests VALUES(p_project,s.founder_id,p_key,digest,result);
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION sophia.resolve_managed_explore_preview(p_token text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('expiresAt',to_char(p.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'entrySha256',p.entry_sha256,'byteLength',r.byte_length,'projectId',p.project_id,
    'sourceId',r.source_id,'storageKey',r.storage_key,'text',r.body)
 FROM sophia.managed_explore_preview_permits p
 JOIN sophia.managed_explore_sessions s ON s.project_id=p.project_id AND s.id=p.session_id AND s.founder_id=p.actor_id
 JOIN sophia.projects proj ON proj.id=s.project_id AND proj.archived_at IS NULL
 JOIN sophia.project_members m ON m.project_id=p.project_id AND m.actor_id=p.actor_id AND m.active AND m.role IN ('admin','editor')
 JOIN sophia.managed_explore_versions v ON v.project_id=p.project_id AND v.session_id=p.session_id
   AND v.id=p.version_id AND v.entry_sha256=p.entry_sha256 AND v.manifest_sha256=p.manifest_sha256
 CROSS JOIN LATERAL sophia.managed_explore_version_entry(v,p.actor_id) r
 WHERE sophia.managed_explore_session_source_allowed(s) AND sophia.actor_id() IS NULL AND p_token ~ '^[a-f0-9]{64}$'
   AND p.token_sha256=encode(sha256(convert_to(p_token,'UTF8')),'hex') AND p.expires_at>statement_timestamp()
$$;

CREATE OR REPLACE FUNCTION sophia.mark_managed_explore_preview_served(p_token text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE token_digest text; permit sophia.managed_explore_preview_permits; viewed_at timestamptz; s sophia.managed_explore_sessions; r sophia.native_interactive_runs;
BEGIN
 IF sophia.actor_id() IS NOT NULL OR p_token IS NULL OR p_token !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
 token_digest:=encode(sha256(convert_to(p_token,'UTF8')),'hex');
 SELECT * INTO permit FROM sophia.managed_explore_preview_permits WHERE token_sha256=token_digest;
 IF NOT FOUND OR permit.expires_at<=clock_timestamp() THEN RETURN false; END IF;
 -- The project leads the same lock order as approval and withdrawal.
 PERFORM 1 FROM sophia.projects WHERE id=permit.project_id AND archived_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM sophia.project_members WHERE project_id=permit.project_id AND actor_id=permit.actor_id
   AND active AND role IN ('admin','editor') FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM sophia.source_objects source
 JOIN sophia.managed_explore_versions v ON v.project_id=source.project_id AND v.entry_source_id=source.id
 WHERE v.project_id=permit.project_id AND v.session_id=permit.session_id AND v.id=permit.version_id FOR SHARE OF source;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO s FROM sophia.managed_explore_sessions WHERE (project_id,id)=(permit.project_id,permit.session_id);
 IF s.native_run_id IS NULL THEN
  PERFORM 1 FROM sophia.source_objects WHERE (project_id,id)=(s.project_id,s.seed_source_id) FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
 ELSE
  SELECT * INTO STRICT r FROM sophia.native_interactive_runs WHERE (project_id,id)=(s.project_id,s.native_run_id);
  PERFORM sophia.lock_native_interactive_result_inputs(r);
 END IF;
 IF sophia.resolve_managed_explore_preview(p_token) IS NULL THEN RETURN false; END IF;
 viewed_at:=clock_timestamp();
 UPDATE sophia.managed_explore_preview_permits SET served_at=coalesce(served_at,viewed_at)
 WHERE token_sha256=token_digest AND expires_at>viewed_at;
 RETURN FOUND;
END $$;

CREATE OR REPLACE FUNCTION sophia.managed_explore_verified_package(v sophia.managed_explore_versions,p_actor uuid)
RETURNS SETOF sophia.managed_explore_source_packages LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT p.* FROM sophia.managed_explore_source_packages p
 WHERE (p.project_id,p.session_id,p.version_id)=(v.project_id,v.session_id,v.id)
  AND (
   (p.turn_id IS NOT NULL AND p.manifest->>'format'='sophia.prototype-source.v1'
    AND p.manifest->'producer'->'runId'=to_jsonb(p.turn_id))
   OR (p.native_run_id IS NOT NULL AND p.manifest->>'format'='sophia.prototype-source.native.v1'
    AND p.manifest->'producer'->'runId'=to_jsonb(p.native_run_id)
    AND EXISTS(SELECT 1 FROM sophia.managed_explore_sessions s
     JOIN sophia.native_interactive_results x ON (x.project_id,x.run_id,x.session_id)=(s.project_id,s.native_run_id,s.id)
     WHERE (x.project_id,x.session_id,x.version_id,x.run_id)=(p.project_id,p.session_id,p.version_id,p.native_run_id)
      AND s.founder_id=p_actor AND s.selected_direction_id=v.direction_id))
  )
  AND p.manifest->'projectId'=to_jsonb(v.project_id) AND p.manifest->'sessionId'=to_jsonb(v.session_id)
  AND p.manifest->'versionId'=to_jsonb(v.id) AND p.manifest->'directionId'=to_jsonb(v.direction_id)
  AND p.manifest->'parentVersionId'=coalesce(to_jsonb(v.parent_version_id),'null'::jsonb)
  AND p.manifest->>'previewManifestSha256'=v.manifest_sha256
  AND p.manifest->'files'->'export'=v.manifest->'files'->0
  AND p.manifest->'componentIds'=to_jsonb(v.component_ids)
  AND p.manifest_sha256=encode(sha256(convert_to(sophia.managed_explore_canonical_json(p.manifest),'UTF8')),'hex')
  AND EXISTS(SELECT 1 FROM sophia.managed_explore_version_entry(v,p_actor) e WHERE e.body IS NOT NULL)
  AND (SELECT count(*) FROM sophia.managed_explore_verified_package_files(p,p_actor))=3
$$;

-- Keep the admission receipt closed. All current progress readers use this projection.
CREATE FUNCTION sophia.native_interactive_progress(r sophia.native_interactive_runs)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE g sophia.goals; j sophia.jobs; a sophia.work_attempts; x sophia.native_interactive_results;
 q sophia.native_interactive_grants; rt sophia.runtime_instances;
 stage text; reason text; result jsonb;
BEGIN
 IF NOT sophia.native_interactive_visible(r) THEN RETURN NULL; END IF;
 SELECT * INTO STRICT g FROM sophia.goals WHERE (project_id,id)=(r.project_id,r.goal_id);
 SELECT * INTO STRICT j FROM sophia.jobs WHERE (project_id,id)=(r.project_id,r.task_id);
 SELECT * INTO STRICT a FROM sophia.work_attempts WHERE (project_id,id)=(r.project_id,r.attempt_id);
 SELECT * INTO x FROM sophia.native_interactive_results WHERE (project_id,run_id)=(r.project_id,r.id);
 IF FOUND THEN
  IF NOT sophia.native_interactive_display_allowed(r.project_id,r.id,r.actor_id) THEN RETURN NULL; END IF;
  SELECT x.receipt->'result' INTO result FROM sophia.managed_explore_versions v
  CROSS JOIN LATERAL sophia.managed_explore_verified_package(v,r.actor_id) p
  WHERE (v.project_id,v.session_id,v.id)=(x.project_id,x.session_id,x.version_id)
   AND j.result_source_id=v.entry_source_id AND g.status='completed' AND a.state='accepted'
   AND x.receipt->'result'=jsonb_build_object('sessionId',v.session_id,'versionId',v.id,'directionId',v.direction_id,
    'entrySha256',v.entry_sha256,'manifestSha256',v.manifest_sha256,'packageSha256',p.manifest_sha256);
  IF result IS NOT NULL THEN stage:='draft_ready'; ELSE reason:='result_unavailable'; END IF;
 ELSIF a.state='outcome_unknown' OR j.state='outcome_unknown' THEN stage:='outcome_unknown';
 ELSIF g.status='stopping' THEN stage:='stopping';
 ELSIF a.state='stopped' OR j.state='cancelled' THEN stage:='stopped';
 ELSIF j.state='succeeded' THEN reason:='completed_without_result';
 ELSIF j.state='failed' OR a.state IN ('failed','revoked') THEN reason:='runtime_ended';
 ELSIF g.status='completed' THEN reason:='completed_without_result';
 ELSE
  SELECT * INTO STRICT q FROM sophia.native_interactive_grants WHERE (project_id,id)=(r.project_id,r.grant_id);
  SELECT * INTO rt FROM sophia.runtime_instances WHERE (project_id,id)=(r.project_id,q.runtime_id);
  IF NOT coalesce(sophia.native_interactive_current(r,rt),false) THEN
   IF j.state='running' AND (rt.state IS DISTINCT FROM 'active' OR rt.lease_id IS DISTINCT FROM r.lease_id) THEN
    stage:='outcome_unknown';
   ELSE reason:='authority_lost'; END IF;
  ELSIF g.status='stopped' THEN stage:='stopped';
  ELSIF j.state='running' THEN stage:='running';
  ELSE stage:='queued'; END IF;
 END IF;
 RETURN jsonb_strip_nulls(jsonb_build_object('runId',r.id,'goalId',r.goal_id,'taskId',r.task_id,'attemptId',r.attempt_id,
  'revision',g.state_revision,'stage',coalesce(stage,'ended_without_result'),'reason',reason,'result',result,
  'accounting',CASE WHEN stage='draft_ready' THEN x.receipt->'accounting' END));
END $$;

CREATE FUNCTION sophia.read_native_interactive_progress(p_project uuid,p_run uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE progress jsonb;
BEGIN
 SELECT sophia.native_interactive_progress(r) INTO progress FROM sophia.native_interactive_runs r
 WHERE (r.project_id,r.id,r.actor_id)=(p_project,p_run,sophia.actor_id());
 IF progress IS NULL THEN RAISE EXCEPTION 'Native interactive run not found' USING ERRCODE='22023'; END IF;
 RETURN progress;
END $$;

CREATE FUNCTION sophia.read_native_interactive_snapshot(p_project uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object(
  'goalIds',coalesce(jsonb_agg(r.goal_id ORDER BY r.goal_id),'[]'::jsonb),
  'runs',coalesce(jsonb_agg(p.view ORDER BY r.id) FILTER (WHERE p.view IS NOT NULL),'[]'::jsonb))
 FROM sophia.native_interactive_runs r
 CROSS JOIN LATERAL (SELECT sophia.native_interactive_progress(r) AS view OFFSET 0) p
 WHERE r.project_id=p_project AND sophia.is_member(p_project)
$$;

REVOKE ALL ON sophia.native_interactive_results FROM PUBLIC;
REVOKE ALL ON FUNCTION sophia.guard_native_interactive_result(),sophia.native_interactive_display_allowed(uuid,uuid,uuid),
 sophia.lock_native_interactive_result_inputs(sophia.native_interactive_runs),sophia.native_interactive_project_terminal_job(),
 sophia.native_interactive_result_accounting(sophia.native_interactive_runs,sophia.native_interactive_grants),
 sophia.runtime_native_interactive_result(bytea,text,text,jsonb,bytea,bytea),
 sophia.managed_explore_session_source_allowed(sophia.managed_explore_sessions),sophia.managed_explore_lock_preview_session(uuid,uuid),
 sophia.native_interactive_progress(sophia.native_interactive_runs),sophia.read_native_interactive_progress(uuid,uuid),
 sophia.read_native_interactive_snapshot(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.runtime_native_interactive_result(bytea,text,text,jsonb,bytea,bytea),
 sophia.read_native_interactive_progress(uuid,uuid),sophia.read_native_interactive_snapshot(uuid) TO sophia_api;

COMMIT;
