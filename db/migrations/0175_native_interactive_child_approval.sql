-- A94: approve an explicitly served native child through the incumbent receipt path.
BEGIN;

ALTER TABLE sophia.managed_explore_approvals ADD COLUMN native_authority jsonb
 CHECK (jsonb_typeof(native_authority)='object');
CREATE TRIGGER managed_explore_native_approval_immutable
 BEFORE UPDATE OR DELETE ON sophia.managed_explore_approvals
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_result();

-- The seven-argument note-origin writer and its idempotency digest remain in use.
CREATE FUNCTION sophia.approve_managed_explore_version(p_project uuid,p_session uuid,p_key text,p_version uuid,
 p_manifest text,p_revision bigint,p_criteria text[],p_view text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; v sophia.managed_explore_versions;
 pack sophia.managed_explore_source_packages; permit sophia.managed_explore_preview_permits;
 a sophia.managed_explore_approvals; result jsonb; authority jsonb; approved_at timestamptz;
 digest text:=encode(sha256(convert_to(jsonb_build_array(
  'native-child-approval',p_session,p_version,p_manifest,p_revision,p_criteria,p_view)::text,'UTF8')),'hex');
BEGIN
 IF NOT coalesce(p_view ~ '^[a-f0-9]{64}$',false) THEN
  RAISE EXCEPTION 'Invalid Explore approval view' USING ERRCODE='22023'; END IF;
 -- The preview lock takes the project fence also used by native publication and withdrawal.
 s:=sophia.managed_explore_lock_preview_session(p_project,p_session);
 IF s.native_run_id IS NULL THEN RAISE EXCEPTION 'Native Explore session not found' USING ERRCODE='22023'; END IF;
 SELECT * INTO v FROM sophia.managed_explore_versions
  WHERE (project_id,session_id,id)=(p_project,p_session,p_version) AND parent_version_id IS NOT NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Native child prototype not found' USING ERRCODE='22023'; END IF;
 PERFORM sophia.lock_native_interactive_child_entry(p_project,p_session,p_version);
 -- Fence the package's output sources as well as the producing runs' released inputs.
 PERFORM 1 FROM sophia.source_objects src WHERE src.project_id=p_project AND (
  src.id=v.entry_source_id OR src.id IN (
   SELECT f.source_id FROM sophia.managed_explore_source_package_files f
   WHERE (f.project_id,f.session_id,f.version_id)=(p_project,p_session,p_version)
  )) ORDER BY src.id FOR SHARE;
 SELECT * INTO pack FROM sophia.managed_explore_verified_package(v,s.founder_id)
 WHERE native_run_id IS NOT NULL AND manifest->>'format'='sophia.prototype-source.native.v2';
 IF NOT FOUND THEN RAISE EXCEPTION 'Native child prototype not found' USING ERRCODE='22023'; END IF;

 -- Recover a committed choice under current package visibility, even after the view or head changes.
 result:=sophia.managed_explore_prior(p_project,s.founder_id,p_key,digest);
 IF result IS NOT NULL THEN RETURN result; END IF;
 IF v.manifest_sha256 IS DISTINCT FROM p_manifest OR s.revision IS DISTINCT FROM p_revision THEN
  RAISE EXCEPTION 'Stale prototype manifest or session revision' USING ERRCODE='40001'; END IF;
 -- Include all retained versions so loss of visibility cannot make an earlier version the head.
 IF EXISTS(SELECT 1 FROM sophia.managed_explore_versions newer
    WHERE (newer.project_id,newer.session_id)=(p_project,p_session) AND newer.number>v.number) THEN
  RAISE EXCEPTION 'Stale native prototype lineage' USING ERRCODE='40001'; END IF;
 IF p_criteria IS NULL OR cardinality(p_criteria) NOT BETWEEN 1 AND 40 OR EXISTS(
  SELECT 1 FROM unnest(p_criteria) criterion WHERE criterion IS NULL OR length(criterion) NOT BETWEEN 1 AND 1000
   OR criterion !~ '[^[:space:]]') THEN
  RAISE EXCEPTION 'Invalid prototype acceptance criteria' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM sophia.managed_explore_approvals
    WHERE (project_id,session_id,version_id)=(p_project,p_session,p_version)) THEN
  RAISE EXCEPTION 'This prototype already has an approval' USING ERRCODE='40001'; END IF;

 SELECT * INTO permit FROM sophia.managed_explore_preview_permits p
 WHERE (p.token_sha256,p.project_id,p.session_id,p.version_id,p.actor_id,p.manifest_sha256,p.entry_sha256)
  =(p_view,p_project,p_session,p_version,s.founder_id,v.manifest_sha256,v.entry_sha256)
  AND p.served_at IS NOT NULL FOR SHARE;
 approved_at:=clock_timestamp();
 IF permit.token_sha256 IS NULL OR permit.expires_at<=approved_at THEN
  RAISE EXCEPTION 'Stale or unserved Explore approval view' USING ERRCODE='40001'; END IF;

 SELECT jsonb_build_object(
  'viewId',permit.token_sha256,'servedAt',permit.served_at,'viewExpiresAt',permit.expires_at,
  'sessionRevision',s.revision,'lineageRevision',v.number,'parentVersionId',v.parent_version_id,
  'directionId',v.direction_id,'entrySourceId',v.entry_source_id,'entrySha256',v.entry_sha256,
  'packageSha256',pack.manifest_sha256,'runId',r.id,'grantId',r.grant_id,
  'bindingSha256',c.binding_sha256,'childBriefReleases',r.source_releases,
  'parentBriefReleases',c.binding->'briefSourceReleases','revisionReleases',c.release_binding)
 INTO STRICT authority FROM sophia.native_interactive_runs r
 JOIN sophia.native_interactive_revisions c ON (c.project_id,c.run_id)=(r.project_id,r.id)
 WHERE (r.project_id,r.id)=(p_project,pack.native_run_id);

 -- Native retention freezes the session row. The approval and request earn one immutable receipt.
 INSERT INTO sophia.managed_explore_approvals(project_id,session_id,actor_id,version_id,manifest_sha256,
  acceptance_criteria,approved_at,native_authority)
 VALUES(p_project,p_session,s.founder_id,p_version,p_manifest,p_criteria,approved_at,authority) RETURNING * INTO a;
 result:=jsonb_build_object('id',a.id,'versionId',a.version_id,'manifestSha256',a.manifest_sha256,
  'approvedAt',to_char(a.approved_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'acceptanceCriteria',a.acceptance_criteria);
 INSERT INTO sophia.managed_explore_requests VALUES(p_project,s.founder_id,p_key,digest,result);
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION sophia.approve_managed_explore_version(uuid,uuid,text,uuid,text,bigint,text[],text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.approve_managed_explore_version(uuid,uuid,text,uuid,text,bigint,text[],text) TO sophia_api;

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
  'acceptanceCriteria',v.acceptance_criteria,'mockReplacements',v.mock_replacements) ORDER BY v.number)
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

-- This handoff serializes the note seed. Native approval is not admission to that handoff.
CREATE OR REPLACE FUNCTION sophia.read_managed_explore_handoff(p_project uuid,p_session uuid,p_approval uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; result jsonb;
BEGIN
 s:=sophia.managed_explore_owned_session(p_project,p_session);
 IF s.id IS NULL OR s.native_run_id IS NOT NULL THEN
  RAISE EXCEPTION 'Explore session not found' USING ERRCODE='22023'; END IF;
 SELECT jsonb_build_object('approvalId',a.id,'versionId',v.id,'manifestSha256',v.manifest_sha256,'seedText',s.seed_text,
    'acceptanceCriteria',a.acceptance_criteria,'mockReplacements',v.mock_replacements,'limitations',v.limitations,
    'files',jsonb_build_array(jsonb_build_object('path','index.html','mime','text/html','byteCount',r.byte_length,'sha256',v.entry_sha256)))
 INTO result FROM sophia.managed_explore_approvals a
 JOIN sophia.managed_explore_versions v ON v.project_id=a.project_id AND v.session_id=a.session_id AND v.id=a.version_id
   AND v.manifest_sha256=a.manifest_sha256
 CROSS JOIN LATERAL sophia.managed_explore_version_entry(v,s.founder_id) r
 WHERE a.project_id=p_project AND a.session_id=p_session AND a.id=p_approval AND a.actor_id=s.founder_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Approved prototype not found' USING ERRCODE='22023'; END IF;
 RETURN result;
END $$;

COMMIT;
