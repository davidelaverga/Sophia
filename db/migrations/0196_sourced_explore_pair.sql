-- A signed read model for retained, explicitly attributed Managed Explore directions.
BEGIN;

-- A trusted publisher must record the inputs actually used by the retained turn. A Brief, a project-level report,
-- or a retained direction on its own does not establish that relationship. No application role writes these rows.
CREATE TABLE sophia.managed_explore_direction_evidence (
 project_id uuid NOT NULL,
 session_id uuid NOT NULL,
 direction_id uuid NOT NULL,
 turn_id uuid NOT NULL,
 mission_revision bigint NOT NULL,
 decision_id uuid NOT NULL,
 decision_revision bigint NOT NULL CHECK(decision_revision > 0),
 brief_source_digest text NOT NULL CHECK(brief_source_digest ~ '^[0-9a-f]{64}$'),
 direction_sha256 text NOT NULL CHECK(direction_sha256 ~ '^[0-9a-f]{64}$'),
 research_version_id uuid NOT NULL,
 research_source_id uuid NOT NULL,
 research_sha256 text NOT NULL CHECK(research_sha256 ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(project_id,session_id,direction_id),
 FOREIGN KEY(project_id,session_id,direction_id) REFERENCES sophia.managed_explore_directions(project_id,session_id,id),
 FOREIGN KEY(project_id,turn_id) REFERENCES sophia.managed_explore_retention_receipts(project_id,turn_id),
 FOREIGN KEY(project_id,mission_revision) REFERENCES sophia.project_revisions(project_id,revision),
 FOREIGN KEY(project_id,decision_id) REFERENCES sophia.decisions(project_id,id),
 FOREIGN KEY(project_id,research_version_id) REFERENCES sophia.artifact_versions(project_id,id),
 FOREIGN KEY(project_id,research_source_id) REFERENCES sophia.source_objects(project_id,id)
);
ALTER TABLE sophia.managed_explore_direction_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.managed_explore_direction_evidence FROM PUBLIC,sophia_api,sophia_worker;

CREATE FUNCTION sophia.read_sourced_explore_pair(p_project uuid,p_session uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; brief jsonb; pair jsonb;
BEGIN
 s:=sophia.managed_explore_owned_session(p_project,p_session);
 IF s.id IS NULL OR s.native_run_id IS NOT NULL OR NOT EXISTS(
  SELECT 1 FROM sophia.project_members m WHERE (m.project_id,m.actor_id,m.revision)=(p_project,s.founder_id,s.member_revision)
   AND m.active AND m.role IN ('admin','editor')
 ) THEN RETURN NULL; END IF;

 SELECT sophia.native_interactive_brief(p.id,r.revision,sophia.uuid_or_null(r.frame->>'decisionId')) INTO brief
 FROM sophia.projects p JOIN sophia.project_revisions r ON (r.project_id,r.revision)=(p.id,p.mission_revision)
 WHERE p.id=p_project AND r.accepted_by=s.founder_id;
 IF brief IS NULL
  OR NOT (brief->'sources' @> jsonb_build_array(jsonb_build_object('sourceId',s.seed_source_id,'sha256',s.seed_sha256)))
  OR EXISTS(SELECT 1 FROM jsonb_array_elements(brief->'sources') f
   WHERE sophia.source_withdrawn(p_project,(f->>'sourceId')::uuid))
 THEN RETURN NULL; END IF;

 SELECT jsonb_agg(d.candidate||jsonb_build_object('id',d.id,'revision',d.revision,
  'research',jsonb_build_object('taskId',t.job_id,'artifactId',v.artifact_id,'versionId',v.id,
   'sourceId',src.id,'sha256',src.sha256),
  'preview',preview.subject) ORDER BY d.position)
 INTO pair
 FROM sophia.managed_explore_directions d
 JOIN sophia.managed_explore_direction_evidence e ON (e.project_id,e.session_id,e.direction_id)=(d.project_id,d.session_id,d.id)
 JOIN sophia.managed_explore_retention_receipts r ON (r.project_id,r.session_id,r.turn_id,r.direction_revision)=
  (d.project_id,d.session_id,e.turn_id,d.revision) AND r.result->>'kind'='completed'
 JOIN sophia.managed_explore_turns turn ON (turn.project_id,turn.session_id,turn.id,turn.actor_id)=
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
  AND e.mission_revision=(brief->>'missionRevision')::bigint AND e.decision_id=(brief->>'decisionId')::uuid
  AND e.decision_revision=(brief->>'decisionRevision')::bigint AND e.brief_source_digest=brief->>'sourceDigest'
  AND e.direction_sha256=encode(sha256(convert_to(d.candidate::text,'UTF8')),'hex')
  AND v.checks_passed AND v.state IN ('stable','superseded')
  AND v.trigger->>'kind'='research' AND v.trigger->>'taskId'=t.job_id::text
  AND split_part(lower(src.mime),';',1)='text/markdown'
  AND src.byte_length=octet_length(body.body) AND src.sha256=encode(sha256(convert_to(body.body,'UTF8')),'hex')
  AND NOT sophia.source_withdrawn(p_project,src.id)
 HAVING count(*)=2 AND count(DISTINCT r.turn_id)=1
  AND sophia.managed_explore_direction_pair(jsonb_agg(d.candidate ORDER BY d.position));

 IF pair IS NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('projectId',p_project,'sessionId',p_session,'sessionRevision',s.revision,
  'brief',brief-'sources','selectedDirectionId',s.selected_direction_id,'directions',pair);
END $$;

REVOKE ALL ON FUNCTION sophia.read_sourced_explore_pair(uuid,uuid) FROM PUBLIC,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.read_sourced_explore_pair(uuid,uuid) TO sophia_api;

COMMIT;
