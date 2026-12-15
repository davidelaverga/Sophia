-- A91: bind one saved A81 comment to the current native Finch B1 lineage and Brief.
BEGIN;

CREATE FUNCTION sophia.read_native_interactive_revision_preflight(p_project uuid,p_session uuid,p_version uuid,
 p_feedback uuid,p_lineage bigint,p_mission bigint,p_decision uuid,p_decision_revision bigint,p_manifest text,p_entry text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE
 s sophia.managed_explore_sessions;
 v sophia.managed_explore_versions;
 f sophia.managed_explore_feedback;
 p sophia.managed_explore_source_packages;
 r sophia.native_interactive_runs;
 q sophia.native_interactive_grants;
 lineage bigint;
 brief jsonb;
 releases jsonb;
 binding jsonb;
BEGIN
 -- Use the existing actor, project, original source releases and retained display authority.
 s:=sophia.managed_explore_owned_session(p_project,p_session);
 IF s.native_run_id IS NULL THEN
  RAISE EXCEPTION 'Native revision target not found' USING ERRCODE='22023';
 END IF;
 SELECT v1.* INTO v FROM sophia.native_interactive_results x
 JOIN sophia.managed_explore_versions v1 ON (v1.project_id,v1.session_id,v1.id)=(x.project_id,x.session_id,x.version_id)
 WHERE (x.project_id,x.run_id,x.session_id,x.version_id)=(p_project,s.native_run_id,p_session,p_version)
  AND v1.number=1 AND v1.parent_version_id IS NULL AND v1.direction_id=s.selected_direction_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Native revision target not found' USING ERRCODE='22023'; END IF;

 SELECT * INTO f FROM sophia.managed_explore_feedback
 WHERE (project_id,session_id,version_id,actor_id,id)=(p_project,p_session,p_version,s.founder_id,p_feedback);
 IF NOT FOUND THEN RAISE EXCEPTION 'Native revision target not found' USING ERRCODE='22023'; END IF;
 SELECT * INTO p FROM sophia.managed_explore_verified_package(v,s.founder_id);
 IF p.native_run_id IS DISTINCT FROM s.native_run_id OR p.manifest->>'selection' IS DISTINCT FROM 'B' THEN
  RAISE EXCEPTION 'Native revision target not found' USING ERRCODE='22023';
 END IF;

 -- Even an unreadable successor advances the session's version sequence. The root rows are immutable.
 SELECT max(number) INTO lineage FROM sophia.managed_explore_versions
 WHERE (project_id,session_id)=(p_project,p_session);
 IF lineage<>v.number OR lineage IS DISTINCT FROM p_lineage
  OR (v.manifest_sha256,v.entry_sha256) IS DISTINCT FROM (p_manifest,p_entry)
  OR (v.manifest_sha256,v.entry_sha256) IS DISTINCT FROM (f.manifest_sha256,f.entry_sha256) THEN
  RAISE EXCEPTION 'Stale native revision parent, feedback or lineage' USING ERRCODE='40001';
 END IF;

 brief:=sophia.native_interactive_brief(p_project,p_mission,p_decision);
 IF brief IS NULL OR (brief->>'decisionRevision')::bigint IS DISTINCT FROM p_decision_revision THEN
  RAISE EXCEPTION 'Stale accepted Brief or ineligible Brief source' USING ERRCODE='40001';
 END IF;
 SELECT * INTO STRICT r FROM sophia.native_interactive_runs WHERE (project_id,id)=(p_project,s.native_run_id);
 SELECT * INTO STRICT q FROM sophia.native_interactive_grants WHERE (project_id,id)=(p_project,r.grant_id);
 releases:=sophia.native_interactive_releases(q,brief);
 IF releases IS NULL THEN
  RAISE EXCEPTION 'Stale or missing native Brief source release' USING ERRCODE='40001';
 END IF;

 binding:=jsonb_build_object(
  'projectId',p_project,'actorId',s.founder_id,'lineageRevision',lineage,'brief',brief,'briefSourceReleases',releases,
  'parent',jsonb_build_object('artifactId',s.id,'sessionId',s.id,'runId',r.id,'versionId',v.id,
   'directionId',v.direction_id,'entrySha256',v.entry_sha256,'manifestSha256',v.manifest_sha256,
   'packageSha256',p.manifest_sha256,'files',p.manifest->'files'),
  'feedback',sophia.managed_explore_feedback_receipt(f),
  'feedbackBodySha256',encode(sha256(convert_to(f.body,'UTF8')),'hex'));
 -- B1 releases establish provenance only. This fingerprint has no execution or egress authority.
 RETURN jsonb_build_object(
  'state','target_ready','binding',binding,
  'bindingSha256',encode(sha256(convert_to(sophia.managed_explore_canonical_json(
   jsonb_build_array('sophia.native-interactive-revision-preflight.v1',binding)),'UTF8')),'hex'),
  'admission',jsonb_build_object('state','unavailable','reason','child_execution_authority_unavailable'));
END $$;

REVOKE ALL ON FUNCTION sophia.read_native_interactive_revision_preflight(uuid,uuid,uuid,uuid,bigint,bigint,uuid,bigint,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_native_interactive_revision_preflight(uuid,uuid,uuid,uuid,bigint,bigint,uuid,bigint,text,text) TO sophia_api;

COMMIT;
