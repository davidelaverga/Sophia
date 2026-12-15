-- Advisory eligibility for an exact, already-known sourced input. B1 admission and binding still revalidate.
BEGIN;

CREATE FUNCTION sophia.read_native_sourced_explore_eligibility(p_project uuid,p_grant uuid,p_version uuid,
 p_source uuid,p_sha text,p_citation_a uuid,p_citation_b uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE
 actor uuid:=sophia.actor_id(); preflight jsonb;
 scope sophia.native_interactive_runs; candidate sophia.native_sourced_explore_inputs;
BEGIN
 IF num_nulls(actor,p_project,p_grant,p_version,p_source,p_citation_a,p_citation_b)>0
  OR (p_sha ~ '^[0-9a-f]{64}$') IS NOT TRUE OR NOT sophia.can_edit(p_project)
  OR NOT EXISTS(SELECT 1 FROM sophia.projects WHERE id=p_project AND archived_at IS NULL)
 THEN RETURN false; END IF;

 -- Use the incumbent root preflight for current Brief, actor's reviewed installation, releases and funding.
 preflight:=sophia.read_native_interactive_preflight(p_project,true);
 IF preflight->>'state' IS DISTINCT FROM 'ready'
  OR preflight#>>'{resource,grantId}' IS DISTINCT FROM p_grant::text
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(preflight#>'{brief,sources}') f
            WHERE sophia.source_withdrawn(p_project,(f->>'sourceId')::uuid))
 THEN RETURN false; END IF;

 candidate.project_id:=p_project;
 candidate.version_id:=p_version;
 candidate.source_id:=p_source;
 candidate.sha256:=p_sha;
 candidate.citation_a:=p_citation_a;
 candidate.citation_b:=p_citation_b;
 SELECT m.revision,release.id,a.sha256,b.sha256
 INTO candidate.member_revision,candidate.release_id,candidate.citation_a_sha256,candidate.citation_b_sha256
 FROM sophia.project_members m
 JOIN sophia.native_interactive_source_releases release ON release.project_id=m.project_id
 JOIN sophia.source_objects a ON (a.project_id,a.id)=(m.project_id,p_citation_a)
 JOIN sophia.source_objects b ON (b.project_id,b.id)=(m.project_id,p_citation_b)
 WHERE (m.project_id,m.actor_id)=(p_project,actor) AND m.active AND m.role IN ('admin','editor')
  AND (release.grant_id,release.source_id,release.source_sha256)=(p_grant,p_source,p_sha)
  AND release.revoked_at IS NULL;
 IF NOT FOUND THEN RETURN false; END IF;

 -- The 0201 validator accepts row values. Correlate these transient values by the selected version.
 scope.project_id:=p_project;
 scope.grant_id:=p_grant;
 scope.actor_id:=actor;
 scope.id:=p_version;
 candidate.run_id:=scope.id;
 RETURN sophia.native_sourced_explore_report(scope,candidate) IS NOT NULL;
EXCEPTION WHEN insufficient_privilege THEN
 RETURN false;
END $$;
REVOKE ALL ON FUNCTION sophia.read_native_sourced_explore_eligibility(uuid,uuid,uuid,uuid,text,uuid,uuid)
 FROM PUBLIC,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.read_native_sourced_explore_eligibility(uuid,uuid,uuid,uuid,text,uuid,uuid)
 TO sophia_api;

COMMIT;
