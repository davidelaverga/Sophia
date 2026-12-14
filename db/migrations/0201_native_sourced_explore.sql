BEGIN;

CREATE TABLE sophia.native_sourced_explore_inputs (
 project_id uuid NOT NULL, run_id uuid NOT NULL, member_revision bigint NOT NULL,
 version_id uuid NOT NULL, source_id uuid NOT NULL, sha256 text NOT NULL CHECK(sha256 ~ '^[0-9a-f]{64}$'),
 release_id uuid NOT NULL, citation_a uuid NOT NULL, citation_b uuid NOT NULL,
 citation_a_sha256 text NOT NULL CHECK(citation_a_sha256 ~ '^[0-9a-f]{64}$'),
 citation_b_sha256 text NOT NULL CHECK(citation_b_sha256 ~ '^[0-9a-f]{64}$'),
 read_at timestamptz, completion_sha256 bytea CHECK(octet_length(completion_sha256)=32),
 CHECK(completion_sha256 IS NULL OR read_at IS NOT NULL),
 PRIMARY KEY(project_id,run_id),
 FOREIGN KEY(project_id,run_id) REFERENCES sophia.native_interactive_runs(project_id,id),
 FOREIGN KEY(project_id,version_id) REFERENCES sophia.artifact_versions(project_id,id),
 FOREIGN KEY(project_id,source_id) REFERENCES sophia.source_objects(project_id,id),
 FOREIGN KEY(project_id,release_id) REFERENCES sophia.native_interactive_source_releases(project_id,id),
 FOREIGN KEY(project_id,citation_a) REFERENCES sophia.source_objects(project_id,id),
 FOREIGN KEY(project_id,citation_b) REFERENCES sophia.source_objects(project_id,id)
);
ALTER TABLE sophia.native_sourced_explore_inputs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.native_sourced_explore_inputs FROM PUBLIC,sophia_api,sophia_worker;

ALTER TABLE sophia.managed_explore_direction_evidence ALTER COLUMN turn_id DROP NOT NULL,
 ADD COLUMN native_run_id uuid, ADD COLUMN citation_source_id uuid,
 ADD CHECK ((turn_id IS NOT NULL AND num_nonnulls(native_run_id,citation_source_id)=0)
   OR (turn_id IS NULL AND num_nonnulls(native_run_id,citation_source_id)=2)),
 ADD FOREIGN KEY(project_id,native_run_id) REFERENCES sophia.native_interactive_results(project_id,run_id),
 ADD FOREIGN KEY(project_id,citation_source_id) REFERENCES sophia.source_objects(project_id,id);

-- A is an independently retained preview. Number 1 on B remains the root of the only native revision lineage.
ALTER TABLE sophia.managed_explore_versions
 ADD COLUMN comparison_run_id uuid,
 ADD FOREIGN KEY(project_id,comparison_run_id) REFERENCES sophia.native_interactive_results(project_id,run_id),
 ADD CHECK(comparison_run_id IS NULL OR (number=1 AND parent_version_id IS NULL)),
 DROP CONSTRAINT managed_explore_versions_project_id_session_id_number_key;
CREATE UNIQUE INDEX managed_explore_session_number ON sophia.managed_explore_versions(project_id,session_id,number)
 WHERE comparison_run_id IS NULL;
CREATE UNIQUE INDEX managed_explore_one_native_alternative ON sophia.managed_explore_versions(project_id,comparison_run_id)
 WHERE comparison_run_id IS NOT NULL;

CREATE FUNCTION sophia.native_sourced_explore_report(r sophia.native_interactive_runs,i sophia.native_sourced_explore_inputs)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT body.body
 FROM sophia.artifact_versions v
 JOIN sophia.research_tasks t ON (t.project_id,t.job_id)=(v.project_id,v.job_id)
 JOIN sophia.jobs j ON (j.project_id,j.id,j.artifact_id)=(t.project_id,t.job_id,v.artifact_id)
 JOIN sophia.source_objects s ON (s.project_id,s.id,s.sha256)=(v.project_id,v.source_id,v.source_hash)
 JOIN sophia.source_texts body ON (body.project_id,body.source_id)=(s.project_id,s.id)
 JOIN sophia.native_interactive_source_releases release ON
  (release.project_id,release.id,release.grant_id,release.source_id,release.source_sha256)=
  (s.project_id,i.release_id,r.grant_id,s.id,s.sha256)
 JOIN sophia.project_members m ON (m.project_id,m.actor_id,m.revision)=(r.project_id,r.actor_id,i.member_revision)
 WHERE (i.project_id,i.run_id)=(r.project_id,r.id)
  AND (v.project_id,v.id,v.source_id,v.source_hash)=(i.project_id,i.version_id,i.source_id,i.sha256)
  AND j.kind='research' AND j.state='succeeded' AND v.checks_passed AND v.state IN ('stable','superseded')
  AND v.trigger->>'kind'='research' AND v.trigger->>'taskId'=j.id::text
  AND s.scope='project' AND s.eligible AND s.state='ready' AND release.revoked_at IS NULL
  AND m.active AND m.role IN ('admin','editor')
  AND s.byte_length=octet_length(body.body) AND s.byte_length BETWEEN 1 AND 262144
  AND s.sha256=encode(sha256(convert_to(body.body,'UTF8')),'hex')
  AND NOT sophia.source_withdrawn(s.project_id,s.id)
  AND NOT EXISTS(SELECT 1 FROM (VALUES (i.citation_a,i.citation_a_sha256),(i.citation_b,i.citation_b_sha256)) cite(id,sha)
   WHERE NOT EXISTS(SELECT 1 FROM sophia.source_dependencies dep
    JOIN sophia.source_objects origin ON (origin.project_id,origin.id)=(dep.project_id,dep.source_id)
    WHERE (dep.project_id,dep.derived_source_id,dep.source_id,origin.sha256)=(s.project_id,s.id,cite.id,cite.sha)))
$$;

-- Share the existing project-first lock order. A report release is separate from the frozen Brief releases.
CREATE FUNCTION sophia.lock_native_sourced_explore_report(r sophia.native_interactive_runs,i sophia.native_sourced_explore_inputs)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM 1 FROM sophia.research_grants WHERE project_id=r.project_id FOR UPDATE;
 PERFORM sophia.lock_native_interactive_result_inputs(r);
 PERFORM 1 FROM sophia.native_interactive_source_releases
  WHERE (project_id,id,grant_id)=(i.project_id,i.release_id,r.grant_id) FOR SHARE;
 PERFORM 1 FROM sophia.source_objects source
  WHERE source.project_id=r.project_id AND source.id IN (SELECT sophia.source_closure(r.project_id,ARRAY[i.source_id]))
  ORDER BY source.id FOR SHARE;
END $$;

CREATE FUNCTION sophia.bind_native_sourced_explore(p_project uuid,p_run uuid,p_version uuid,p_source uuid,
 p_sha text,p_citation_a uuid,p_citation_b uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_interactive_runs; candidate sophia.native_sourced_explore_inputs; existing sophia.native_sourced_explore_inputs;
BEGIN
 PERFORM 1 FROM sophia.projects WHERE id=p_project AND archived_at IS NULL FOR UPDATE;
 SELECT * INTO r FROM sophia.native_interactive_runs WHERE (project_id,id,actor_id)=(p_project,p_run,sophia.actor_id());
 IF NOT FOUND OR NOT sophia.can_edit(p_project) OR sophia.native_interactive_result_lineage(p_project,p_run) IS NOT NULL
  OR NOT sophia.native_interactive_display_allowed(p_project,p_run,r.actor_id)
  OR r.brief IS DISTINCT FROM sophia.native_interactive_brief(p_project,(r.brief->>'missionRevision')::bigint,
   (r.brief->>'decisionId')::uuid)
  OR NOT EXISTS(SELECT 1 FROM sophia.jobs j WHERE (j.project_id,j.id)=(p_project,r.task_id) AND j.state IN ('pending','running'))
 THEN RAISE EXCEPTION 'Sourced Explore run not found' USING ERRCODE='22023'; END IF;
 candidate.project_id:=p_project; candidate.run_id:=p_run;
 candidate.version_id:=p_version; candidate.source_id:=p_source; candidate.sha256:=p_sha;
 candidate.citation_a:=p_citation_a; candidate.citation_b:=p_citation_b;
 SELECT sha256 INTO candidate.citation_a_sha256 FROM sophia.source_objects WHERE (project_id,id)=(p_project,p_citation_a);
 SELECT sha256 INTO candidate.citation_b_sha256 FROM sophia.source_objects WHERE (project_id,id)=(p_project,p_citation_b);
 SELECT revision INTO candidate.member_revision FROM sophia.project_members WHERE (project_id,actor_id)=(p_project,r.actor_id);
 SELECT id INTO candidate.release_id FROM sophia.native_interactive_source_releases
 WHERE (project_id,grant_id,source_id,source_sha256)=(p_project,r.grant_id,p_source,p_sha) AND revoked_at IS NULL;
 PERFORM sophia.lock_native_sourced_explore_report(r,candidate);
 IF sophia.native_sourced_explore_report(r,candidate) IS NULL THEN
  RAISE EXCEPTION 'Released Research version and citations not found' USING ERRCODE='22023'; END IF;
 SELECT * INTO existing FROM sophia.native_sourced_explore_inputs WHERE (project_id,run_id)=(p_project,p_run);
 IF FOUND THEN
  IF (to_jsonb(existing)-'read_at'-'completion_sha256') IS DISTINCT FROM (to_jsonb(candidate)-'read_at'-'completion_sha256') THEN
   RAISE EXCEPTION 'Sourced Explore inputs already bound' USING ERRCODE='40001'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM sophia.research_reservations x WHERE (x.project_id,x.allowance_id)=(p_project,r.allowance_id)) THEN
   RAISE EXCEPTION 'Sourced Explore must be bound before the first reservation' USING ERRCODE='40001'; END IF;
  INSERT INTO sophia.native_sourced_explore_inputs SELECT (candidate).*;
 END IF;
 RETURN jsonb_build_object('runId',r.id,'versionId',p_version,'sourceId',p_source,'sha256',p_sha);
END $$;

CREATE FUNCTION sophia.runtime_native_sourced_explore_context(p_token bytea,p_unit text,p_bridge text,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_interactive_runs:=sophia.native_interactive_runtime_scope(p_token,p_unit,p_bridge,p,true);
 i sophia.native_sourced_explore_inputs; body text;
BEGIN
 SELECT * INTO i FROM sophia.native_sourced_explore_inputs WHERE (project_id,run_id)=(r.project_id,r.id);
 PERFORM sophia.lock_native_sourced_explore_report(r,i);
 body:=sophia.native_sourced_explore_report(r,i);
 IF body IS NULL THEN RAISE EXCEPTION 'Released Research input not found' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM sophia.runtime_commands cmd
  JOIN sophia.runtime_receipts rr ON (rr.project_id,rr.runtime_command_id)=(cmd.project_id,cmd.id)
  WHERE (cmd.project_id,cmd.attempt_id,cmd.kind,rr.stage,rr.native_session_id)=
   (r.project_id,r.attempt_id,'create','delivered',p->>'nativeSessionId')) THEN
  RAISE EXCEPTION 'Sourced Explore requires a delivered native attempt' USING ERRCODE='40001'; END IF;
 IF i.read_at IS NULL THEN
  IF EXISTS(SELECT 1 FROM sophia.research_reservations x WHERE (x.project_id,x.allowance_id)=(r.project_id,r.allowance_id)) THEN
   RAISE EXCEPTION 'Read the sourced input before reserving work' USING ERRCODE='40001'; END IF;
  UPDATE sophia.native_sourced_explore_inputs SET read_at=clock_timestamp() WHERE (project_id,run_id)=(r.project_id,r.id);
 END IF;
 RETURN jsonb_build_object('runId',r.id,'briefSha256',r.brief->>'sha256','sourceDigest',r.brief->>'sourceDigest',
  'versionId',i.version_id,'sourceId',i.source_id,'sha256',i.sha256,'citationA',i.citation_a,'citationB',i.citation_b,'text',body);
END $$;

-- Existing A89 endpoints cannot fall back to a B-only completion for a run with a sourced input.
CREATE OR REPLACE FUNCTION sophia.runtime_native_interactive_result(p_token bytea,p_unit text,p_bridge text,p jsonb,
 p_source bytea,p_entry bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE rt sophia.runtime_instances:=sophia.runtime_lease(p_token,p_unit,p_bridge);
BEGIN
 IF EXISTS(SELECT 1 FROM sophia.native_sourced_explore_inputs
  WHERE (project_id,run_id)=(rt.project_id,sophia.uuid_or_null(p->>'runId'))) THEN
  RAISE EXCEPTION 'A sourced run requires both retained directions' USING ERRCODE='40001'; END IF;
 RETURN sophia.retain_native_interactive_result(p_token,p_unit,p_bridge,p,p_source,p_entry,false);
END $$;

CREATE FUNCTION sophia.runtime_native_sourced_explore_result(p_token bytea,p_unit text,p_bridge text,p jsonb,
 p_source bytea,p_entry bytea,p_a jsonb,p_a_entry bytea,p_inputs jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE rt sophia.runtime_instances:=sophia.runtime_lease(p_token,p_unit,p_bridge);
 r sophia.native_interactive_runs; i sophia.native_sourced_explore_inputs;
 receipt jsonb; session_id uuid; version_a sophia.managed_explore_versions;
 request_sha bytea:=sha256(convert_to(jsonb_build_array(p,p_a,p_inputs)::text,'UTF8'));
BEGIN
 SELECT * INTO r FROM sophia.native_interactive_runs WHERE (project_id,id,attempt_id)=
  (rt.project_id,sophia.uuid_or_null(p->>'runId'),sophia.uuid_or_null(p->>'attemptId'));
 SELECT * INTO i FROM sophia.native_sourced_explore_inputs WHERE (project_id,run_id)=(r.project_id,r.id);
 PERFORM sophia.lock_native_sourced_explore_report(r,i);
 IF i.read_at IS NULL OR sophia.native_sourced_explore_report(r,i) IS NULL
  OR p_inputs IS DISTINCT FROM jsonb_build_object('versionId',i.version_id,'sourceId',i.source_id,'sha256',i.sha256,
   'citationA',i.citation_a,'citationB',i.citation_b)
 THEN RAISE EXCEPTION 'Sourced Explore needs its exact read Research input' USING ERRCODE='40001'; END IF;
 IF NOT sophia.managed_explore_direction_pair(jsonb_build_array(p_a->'direction',(p->'direction')-'id'))
  OR sophia.uuid_or_null(p_a->>'id') IS NULL OR p_a->>'id'=p->'direction'->>'id'
  OR NOT sophia.managed_explore_output_text(p_a->'changeSummary',2000)
  OR p_a_entry IS NULL OR octet_length(p_a_entry) NOT BETWEEN 1 AND 2097152
  OR p_a->>'entrySha256' IS DISTINCT FROM encode(sha256(p_a_entry),'hex') OR p_a_entry=p_entry
 THEN RAISE EXCEPTION 'Invalid independent A prototype' USING ERRCODE='22023'; END IF;
 IF i.completion_sha256 IS NOT NULL AND i.completion_sha256<>request_sha THEN
  RAISE EXCEPTION 'Conflicting sourced result replay' USING ERRCODE='40001'; END IF;

 receipt:=sophia.retain_native_interactive_result(p_token,p_unit,p_bridge,p,p_source,p_entry,false);
 session_id:=(receipt->'result'->>'sessionId')::uuid;
 IF i.completion_sha256 IS NOT NULL THEN RETURN receipt; END IF;
 version_a.project_id:=r.project_id; version_a.session_id:=session_id; version_a.id:=gen_random_uuid();
 version_a.number:=1; version_a.direction_id:=(p_a->>'id')::uuid; version_a.comparison_run_id:=r.id;
 version_a.entry_source_id:=gen_random_uuid(); version_a.entry_sha256:=p_a->>'entrySha256';
 version_a.change_summary:=p_a->>'changeSummary'; version_a.acceptance_criteria:='{}';
 version_a.mock_replacements:='{}'; version_a.limitations:='{}'; version_a.component_ids:='{}';
 version_a.manifest:=sophia.managed_explore_manifest(version_a,octet_length(p_a_entry));
 version_a.manifest_sha256:=sophia.managed_explore_manifest_digest(version_a,octet_length(p_a_entry));
 INSERT INTO sophia.managed_explore_directions(project_id,session_id,id,revision,position,candidate)
 VALUES(r.project_id,session_id,version_a.direction_id,1,2,p_a->'direction');
 INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state)
 VALUES(r.project_id,version_a.entry_source_id,r.actor_id,'private',version_a.entry_sha256,'text/html',
  'inline/'||r.project_id||'/'||version_a.entry_source_id,octet_length(p_a_entry),true,'ready');
 INSERT INTO sophia.managed_explore_entry_bodies VALUES(r.project_id,version_a.entry_source_id,convert_from(p_a_entry,'UTF8'));
 INSERT INTO sophia.managed_explore_versions SELECT (version_a).*;
 INSERT INTO sophia.source_dependencies(project_id,source_id,derived_source_id)
 SELECT r.project_id,root,d.id
 FROM (SELECT i.source_id AS root UNION SELECT (b->>'sourceId')::uuid FROM jsonb_array_elements(r.brief->'sources') b) inputs
 CROSS JOIN LATERAL (SELECT version_a.entry_source_id AS id UNION
  SELECT v.entry_source_id FROM sophia.managed_explore_versions v WHERE (v.project_id,v.session_id,v.id)=
   (r.project_id,version_a.session_id,(receipt->'result'->>'versionId')::uuid) AND root=i.source_id) d
 ON CONFLICT DO NOTHING;
 INSERT INTO sophia.managed_explore_direction_evidence(project_id,session_id,direction_id,native_run_id,
  mission_revision,decision_id,decision_revision,brief_source_digest,direction_sha256,research_version_id,
  research_source_id,research_sha256,citation_source_id)
 SELECT d.project_id,d.session_id,d.id,r.id,(r.brief->>'missionRevision')::bigint,(r.brief->>'decisionId')::uuid,
  (r.brief->>'decisionRevision')::bigint,r.brief->>'sourceDigest',encode(sha256(convert_to(d.candidate::text,'UTF8')),'hex'),
  i.version_id,i.source_id,i.sha256,CASE WHEN d.id=version_a.direction_id THEN i.citation_a ELSE i.citation_b END
 FROM sophia.managed_explore_directions d WHERE (d.project_id,d.session_id)=(r.project_id,version_a.session_id);
 UPDATE sophia.native_sourced_explore_inputs SET completion_sha256=request_sha WHERE (project_id,run_id)=(r.project_id,r.id);
 RETURN receipt;
END $$;

CREATE FUNCTION sophia.native_sourced_explore_visible(p_project uuid,p_run uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.native_interactive_runs r
  JOIN sophia.native_sourced_explore_inputs i ON (i.project_id,i.run_id)=(r.project_id,r.id)
  WHERE (r.project_id,r.id)=(p_project,p_run) AND i.completion_sha256 IS NOT NULL
   AND sophia.native_sourced_explore_report(r,i) IS NOT NULL
   AND r.brief=sophia.native_interactive_brief(p_project,(r.brief->>'missionRevision')::bigint,(r.brief->>'decisionId')::uuid))
$$;

REVOKE ALL ON FUNCTION sophia.native_sourced_explore_report(sophia.native_interactive_runs,sophia.native_sourced_explore_inputs),
 sophia.lock_native_sourced_explore_report(sophia.native_interactive_runs,sophia.native_sourced_explore_inputs),
 sophia.native_sourced_explore_visible(uuid,uuid),
 sophia.bind_native_sourced_explore(uuid,uuid,uuid,uuid,text,uuid,uuid),
 sophia.runtime_native_sourced_explore_context(bytea,text,text,jsonb),
 sophia.runtime_native_sourced_explore_result(bytea,text,text,jsonb,bytea,bytea,jsonb,bytea,jsonb) FROM PUBLIC,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.bind_native_sourced_explore(uuid,uuid,uuid,uuid,text,uuid,uuid),
 sophia.runtime_native_sourced_explore_context(bytea,text,text,jsonb),
 sophia.runtime_native_sourced_explore_result(bytea,text,text,jsonb,bytea,bytea,jsonb,bytea,jsonb) TO sophia_api;

CREATE OR REPLACE FUNCTION sophia.managed_explore_session_source_allowed(s sophia.managed_explore_sessions) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT CASE WHEN s.native_run_id IS NOT NULL
 THEN sophia.native_interactive_display_allowed(s.project_id,s.native_run_id,s.founder_id)
  AND (NOT EXISTS(SELECT 1 FROM sophia.native_sourced_explore_inputs i
    WHERE (i.project_id,i.run_id)=(s.project_id,s.native_run_id))
   OR sophia.native_sourced_explore_visible(s.project_id,s.native_run_id))
 ELSE EXISTS(
  SELECT 1 FROM sophia.managed_explore_seed(s.project_id,s.founder_id,s.seed_entry_id) seed
  WHERE (seed.revision,seed.source_id,seed.sha256)=(s.seed_revision,s.seed_source_id,s.seed_sha256)
 ) END
$$;

CREATE OR REPLACE FUNCTION sophia.managed_explore_version_entry(v sophia.managed_explore_versions,p_actor uuid)
RETURNS TABLE(source_id uuid,byte_length bigint,storage_key text,body text)
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT src.id,src.byte_length,src.storage_key,entry.body
 FROM sophia.source_objects src
 LEFT JOIN sophia.source_texts legacy ON legacy.project_id=src.project_id AND legacy.source_id=src.id
 LEFT JOIN sophia.managed_explore_entry_bodies inline ON inline.project_id=src.project_id AND inline.source_id=src.id
 CROSS JOIN LATERAL (SELECT coalesce(inline.body,legacy.body) AS body) entry
 WHERE src.project_id=v.project_id AND src.id=v.entry_source_id AND src.owner_id=p_actor AND src.scope='private'
   AND src.eligible AND src.state='ready' AND src.sha256=v.entry_sha256 AND src.byte_length BETWEEN 1 AND 2097152
   AND src.mime IN ('text/html','text/html; charset=utf-8')
   AND ((src.storage_key='objects/'||src.project_id||'/'||src.id AND entry.body IS NULL)
     OR (src.storage_key='inline/'||src.project_id||'/'||src.id AND octet_length(entry.body)=src.byte_length
       AND encode(sha256(convert_to(entry.body,'UTF8')),'hex')=src.sha256))
   AND NOT EXISTS(
    SELECT 1 FROM sophia.managed_explore_sessions s
    JOIN sophia.native_sourced_explore_inputs i ON (i.project_id,i.run_id)=(s.project_id,s.native_run_id)
    WHERE (s.project_id,s.id)=(v.project_id,v.session_id)
     AND NOT sophia.native_sourced_explore_visible(s.project_id,s.native_run_id)
   )
   AND (v.comparison_run_id IS NULL OR EXISTS(
    SELECT 1 FROM sophia.managed_explore_sessions s
    JOIN sophia.native_interactive_results x ON (x.project_id,x.session_id,x.run_id)=(s.project_id,s.id,s.native_run_id)
    JOIN sophia.managed_explore_direction_evidence e ON
     (e.project_id,e.session_id,e.direction_id,e.native_run_id)=(v.project_id,v.session_id,v.direction_id,x.run_id)
    WHERE (s.project_id,s.id,s.founder_id,x.run_id)=(v.project_id,v.session_id,p_actor,v.comparison_run_id)
     AND s.selected_direction_id<>v.direction_id
   ))
   AND ((v.number=1 AND v.parent_version_id IS NULL) OR NOT EXISTS(
    SELECT 1 FROM sophia.managed_explore_sessions s
    WHERE (s.project_id,s.id)=(v.project_id,v.session_id) AND s.native_run_id IS NOT NULL
   ) OR CASE v.number WHEN 2 THEN sophia.native_interactive_child_entry_allowed(v,p_actor)
    WHEN 3 THEN sophia.managed_explore_precision_entry_allowed(v,p_actor) ELSE false END)
   AND v.manifest=sophia.managed_explore_manifest(v,src.byte_length)
   AND v.manifest_sha256=sophia.managed_explore_manifest_digest(v,src.byte_length)
$$;

CREATE OR REPLACE FUNCTION sophia.read_sourced_explore_pair(p_project uuid,p_session uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; brief jsonb; pair jsonb;
BEGIN
 s:=sophia.managed_explore_owned_session(p_project,p_session);
 IF s.id IS NULL OR (s.native_run_id IS NULL AND NOT EXISTS(
  SELECT 1 FROM sophia.project_members m WHERE (m.project_id,m.actor_id,m.revision)=(p_project,s.founder_id,s.member_revision)
   AND m.active AND m.role IN ('admin','editor')
 )) THEN RETURN NULL; END IF;

 SELECT sophia.native_interactive_brief(p.id,r.revision,sophia.uuid_or_null(r.frame->>'decisionId')) INTO brief
 FROM sophia.projects p JOIN sophia.project_revisions r ON (r.project_id,r.revision)=(p.id,p.mission_revision)
 WHERE p.id=p_project AND (s.native_run_id IS NOT NULL OR r.accepted_by=s.founder_id);
 IF brief IS NULL
  OR (s.native_run_id IS NULL AND NOT (brief->'sources' @> jsonb_build_array(jsonb_build_object('sourceId',s.seed_source_id,'sha256',s.seed_sha256))))
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(brief->'sources') f
   WHERE sophia.source_withdrawn(p_project,(f->>'sourceId')::uuid))
 THEN RETURN NULL; END IF;

 SELECT jsonb_agg(d.candidate||jsonb_build_object('id',d.id,'revision',d.revision,
  'research',jsonb_strip_nulls(jsonb_build_object('taskId',t.job_id,'artifactId',v.artifact_id,'versionId',v.id,
   'sourceId',src.id,'sha256',src.sha256,'citationSourceId',e.citation_source_id)),
  'preview',preview.subject) ORDER BY CASE WHEN s.native_run_id IS NULL THEN d.position WHEN d.id=s.selected_direction_id THEN 2 ELSE 1 END)
 INTO pair
 FROM sophia.managed_explore_directions d
 JOIN sophia.managed_explore_direction_evidence e ON (e.project_id,e.session_id,e.direction_id)=(d.project_id,d.session_id,d.id)
 LEFT JOIN sophia.managed_explore_retention_receipts r ON (r.project_id,r.session_id,r.turn_id,r.direction_revision)=
  (d.project_id,d.session_id,e.turn_id,d.revision) AND r.result->>'kind'='completed'
 LEFT JOIN sophia.managed_explore_turns turn ON (turn.project_id,turn.session_id,turn.id,turn.actor_id)=
  (r.project_id,r.session_id,r.turn_id,s.founder_id) AND turn.kind='directions' AND turn.status='completed'
 JOIN sophia.artifact_versions v ON (v.project_id,v.id,v.source_id,v.source_hash)=
  (e.project_id,e.research_version_id,e.research_source_id,e.research_sha256)
 JOIN sophia.research_tasks t ON (t.project_id,t.job_id)=(v.project_id,v.job_id)
 JOIN sophia.jobs j ON (j.project_id,j.id,j.artifact_id)=(t.project_id,t.job_id,v.artifact_id)
  AND j.kind='research' AND j.state='succeeded'
 JOIN sophia.source_objects src ON (src.project_id,src.id,src.sha256)=(v.project_id,v.source_id,v.source_hash)
  AND src.scope='project' AND src.eligible AND src.state='ready'
 JOIN sophia.source_texts body ON (body.project_id,body.source_id)=(src.project_id,src.id)
 LEFT JOIN LATERAL (
  SELECT jsonb_build_object('versionId',head.id,'number',head.number,'parentVersionId',head.parent_version_id,
   'entrySha256',head.entry_sha256,'manifestSha256',head.manifest_sha256) AS subject
  FROM (
   SELECT x FROM sophia.managed_explore_versions x
   WHERE (x.project_id,x.session_id,x.direction_id)=(d.project_id,d.session_id,d.id)
   ORDER BY x.number DESC LIMIT 1
  ) current_head
  CROSS JOIN LATERAL (SELECT (current_head.x).*) head
  CROSS JOIN LATERAL sophia.managed_explore_version_entry(current_head.x,s.founder_id) retained
  WHERE head.parent_version_id IS NULL OR EXISTS(
   SELECT 1 FROM sophia.managed_explore_versions parent
   CROSS JOIN LATERAL sophia.managed_explore_version_entry(parent,s.founder_id) parent_entry
   WHERE (parent.project_id,parent.session_id,parent.direction_id,parent.id)=
    (head.project_id,head.session_id,head.direction_id,head.parent_version_id) AND parent.number<head.number)
 ) preview ON true
 WHERE (d.project_id,d.session_id)=(p_project,p_session)
  AND d.revision=(SELECT max(x.revision) FROM sophia.managed_explore_directions x
   WHERE (x.project_id,x.session_id)=(p_project,p_session))
  AND ((s.native_run_id IS NULL AND turn.id IS NOT NULL) OR
   (s.native_run_id IS NOT NULL AND e.native_run_id=s.native_run_id AND EXISTS(
    SELECT 1 FROM sophia.native_sourced_explore_inputs i
    WHERE (i.project_id,i.run_id,i.version_id,i.source_id,i.sha256)=
     (p_project,s.native_run_id,e.research_version_id,e.research_source_id,e.research_sha256)
     AND e.citation_source_id=CASE WHEN d.id=s.selected_direction_id THEN i.citation_b ELSE i.citation_a END
   )))
  AND e.mission_revision=(brief->>'missionRevision')::bigint AND e.decision_id=(brief->>'decisionId')::uuid
  AND e.decision_revision=(brief->>'decisionRevision')::bigint AND e.brief_source_digest=brief->>'sourceDigest'
  AND e.direction_sha256=encode(sha256(convert_to(d.candidate::text,'UTF8')),'hex')
  AND v.checks_passed AND v.state IN ('stable','superseded')
  AND v.trigger->>'kind'='research' AND v.trigger->>'taskId'=t.job_id::text
  AND split_part(lower(src.mime),';',1)='text/markdown'
  AND src.byte_length=octet_length(body.body) AND src.sha256=encode(sha256(convert_to(body.body,'UTF8')),'hex')
  AND NOT sophia.source_withdrawn(p_project,src.id)
 HAVING count(*)=2 AND count(DISTINCT coalesce(r.turn_id,e.native_run_id))=1
  AND sophia.managed_explore_direction_pair(jsonb_agg(d.candidate ORDER BY d.position));

 IF pair IS NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('projectId',p_project,'sessionId',p_session,'sessionRevision',s.revision,
  'brief',brief-'sources','selectedDirectionId',s.selected_direction_id,'directions',pair);
END $$;

CREATE OR REPLACE FUNCTION sophia.read_managed_explore_session(p_project uuid,p_session uuid)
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
  'acceptanceCriteria',v.acceptance_criteria,'mockReplacements',v.mock_replacements) ORDER BY v.number,v.comparison_run_id IS NULL)
 INTO versions FROM sophia.managed_explore_versions v
 CROSS JOIN LATERAL sophia.managed_explore_version_entry(v,s.founder_id) AS retained
 WHERE v.project_id=p_project AND v.session_id=p_session;
 SELECT jsonb_agg(jsonb_build_object('id',a.id,'versionId',a.version_id,'manifestSha256',a.manifest_sha256,
  'approvedAt',to_char(a.approved_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
  'acceptanceCriteria',a.acceptance_criteria) ORDER BY a.approved_at)
 INTO approvals FROM sophia.managed_explore_approvals a WHERE a.project_id=p_project AND a.session_id=p_session
 AND (a.native_authority IS NULL OR EXISTS(
  SELECT 1 FROM sophia.managed_explore_versions v
  CROSS JOIN LATERAL sophia.managed_explore_verified_package(v,s.founder_id) p
  WHERE (v.project_id,v.session_id,v.id,v.manifest_sha256)=(a.project_id,a.session_id,a.version_id,a.manifest_sha256)
   AND p.manifest_sha256=a.native_authority->>'packageSha256'));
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

COMMIT;
