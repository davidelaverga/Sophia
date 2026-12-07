-- Project-owned access to one immutable GitHub Contents resource for the loopback Work pilot.
BEGIN;

CREATE TABLE sophia.project_work_github_connections (
 project_id uuid PRIMARY KEY REFERENCES sophia.projects(id),
 connection_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
 repository_id text NOT NULL CHECK(repository_id ~ '^[1-9][0-9]{0,19}$'),
 repository text NOT NULL CHECK(repository ~ '^[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+$'),
 commit_sha text NOT NULL CHECK(commit_sha ~ '^[0-9a-f]{40}$'),
 path text NOT NULL CHECK(length(path) BETWEEN 1 AND 180 AND path ~ '^[A-Za-z0-9_.-]+(/[A-Za-z0-9_.-]+)*$'
   AND path !~ '(^|/)[.]{1,2}(/|$)'),
 start_line integer NOT NULL CHECK(start_line BETWEEN 1 AND 1000000),
 end_line integer NOT NULL CHECK(end_line BETWEEN start_line AND least(start_line+59,1000000)),
 blob_sha text NOT NULL CHECK(blob_sha ~ '^[0-9a-f]{40}$'),
 active boolean NOT NULL DEFAULT true
);
ALTER TABLE sophia.project_work_github_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.project_work_github_connections FROM PUBLIC;

ALTER TABLE sophia.conversation_source_bound_replies
 ADD COLUMN github_provider text NOT NULL DEFAULT 'synthetic_github_v1'
 CHECK(github_provider IN ('synthetic_github_v1','github_contents_loopback_v1'));

-- Private projection. Connections take precedence for preparation even when revoked.
CREATE VIEW sophia.work_source_repository_bindings AS
 SELECT project_id,binding_id,active,repository_id,commit_sha,mode,
   'synthetic_github_v1'::text AS provider,'local-synthetic-work'::text AS route_id,
   'sophia-fixtures/render-flow'::text AS repository,'src/report-flow.ts'::text AS path,
   2 AS start_line,CASE WHEN mode='instruction' THEN 6 ELSE 5 END AS end_line,NULL::text AS blob_sha
 FROM sophia.synthetic_work_repositories
 UNION ALL
 SELECT project_id,connection_id,active,repository_id,commit_sha,'normal','github_contents_loopback_v1',
   'local-github-contents-work',repository,path,start_line,end_line,blob_sha
 FROM sophia.project_work_github_connections;
REVOKE ALL ON sophia.work_source_repository_bindings FROM PUBLIC;

CREATE FUNCTION sophia.prepare_source_bound_work(p_input uuid,p_repo text,p_sha text,p_allow_contents boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE r sophia.conversation_replies; f sophia.work_source_repository_bindings; g sophia.conversation_grants; k record;
BEGIN
 SELECT x.* INTO r FROM sophia.conversation_source_bound_replies b JOIN sophia.conversation_replies x
  ON x.project_id=b.project_id AND x.id=b.reply_id
  WHERE b.input_id=p_input AND x.asked_by=sophia.actor_id() AND x.state='pending';
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=r.project_id FOR UPDATE;
 PERFORM sophia.conversation_writer(r.project_id);
 PERFORM 1 FROM sophia.project_work_github_connections WHERE project_id=r.project_id FOR SHARE;
 IF FOUND THEN
  IF p_allow_contents IS NOT TRUE THEN RETURN jsonb_build_object('status','denied'); END IF;
  SELECT * INTO f FROM sophia.work_source_repository_bindings
   WHERE project_id=r.project_id AND provider='github_contents_loopback_v1';
 ELSE
  PERFORM 1 FROM sophia.synthetic_work_repositories WHERE project_id=r.project_id FOR SHARE;
  SELECT * INTO f FROM sophia.work_source_repository_bindings WHERE project_id=r.project_id AND provider='synthetic_github_v1';
  IF (f.repository_id=p_repo AND f.commit_sha=p_sha) IS NOT TRUE THEN
   RETURN jsonb_build_object('status','denied'); END IF;
 END IF;
 SELECT * INTO g FROM sophia.conversation_grants WHERE project_id=r.project_id AND current FOR SHARE;
 IF (f.active AND g.route_id=f.route_id AND g.state='enabled' AND g.expires_at>clock_timestamp()
  AND g.spent_calls+g.reserved_calls+g.uncertain_calls<g.total_call_cap
  AND EXISTS(SELECT 1 FROM sophia.conversation_settings s WHERE s.project_id=r.project_id AND s.state='enabled')
  AND EXISTS(SELECT 1 FROM sophia.conversation_grant_subjects s WHERE s.project_id=r.project_id
        AND s.lineage_id=g.lineage_id AND s.actor_id=r.asked_by)) IS NOT TRUE THEN
  RETURN jsonb_build_object('status','denied'); END IF;
 IF (SELECT count(*) FROM sophia.conversation_replies x WHERE x.project_id=r.project_id
  AND x.id<>r.id AND x.state IN ('pending','running','outcome_unknown'))>=2 THEN
  RETURN jsonb_build_object('status','retryable'); END IF;
 SELECT v.id AS version_id,v.artifact_id,v.source_hash,v.source_id,t.body,s.byte_length,
   a.passage_block,a.passage_word,a.passage_count INTO k
 FROM sophia.saved_conversation_input_addressing a JOIN sophia.artifact_versions v
   ON v.project_id=a.project_id AND v.id=a.artifact_version_id
 JOIN sophia.source_objects s ON s.project_id=v.project_id AND s.id=v.source_id
 JOIN sophia.source_texts t ON t.project_id=s.project_id AND t.source_id=s.id
 WHERE a.project_id=r.project_id AND a.input_id=p_input AND a.passage_version=1
   AND v.state IN ('stable','superseded') AND s.scope='project' AND s.eligible AND s.state='ready'
   AND split_part(lower(s.mime),';',1)='text/markdown' AND s.sha256=v.source_hash
 FOR SHARE OF v,s,t;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','source_unavailable'); END IF;
 IF octet_length(k.body)<>k.byte_length OR encode(sha256(convert_to(k.body,'UTF8')),'hex')<>k.source_hash THEN
  RETURN jsonb_build_object('status','source_changed'); END IF;
 UPDATE sophia.conversation_source_bound_replies SET binding_id=f.binding_id,github_provider=f.provider,grant_lineage=g.lineage_id,
  grant_revision=g.grant_revision WHERE project_id=r.project_id AND reply_id=r.id;
 RETURN jsonb_build_object('status','ready','mode',f.mode,'projectId',r.project_id,'markdown',k.body,
  'knowledge',jsonb_build_object('projectId',r.project_id,'artifactId',k.artifact_id,'artifactVersionId',k.version_id,
   'locator',jsonb_build_object('block',k.passage_block,'word',k.passage_word,'count',k.passage_count)))
  || CASE WHEN f.provider='github_contents_loopback_v1' THEN jsonb_build_object('github',
       jsonb_build_object('provider',f.provider,'connectionId',f.binding_id,'repositoryId',f.repository_id,
        'repository',f.repository,'commitSha',f.commit_sha,'path',f.path,'startLine',f.start_line,'endLine',f.end_line,
        'blobSha',f.blob_sha)) ELSE '{}'::jsonb END;
END $$;
REVOKE ALL ON FUNCTION sophia.prepare_source_bound_work(uuid,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.prepare_source_bound_work(uuid,text,text,boolean) TO sophia_api;

CREATE OR REPLACE FUNCTION sophia.prepare_source_bound_work(p_input uuid,p_repo text,p_sha text) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT sophia.prepare_source_bound_work(p_input,p_repo,p_sha,false)
$$;

-- Validate binding-specific coordinates at the same boundary that publishes the answer.
CREATE OR REPLACE FUNCTION sophia.source_bound_work_receipts(b sophia.conversation_source_bound_replies,p jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.saved_conversation_input_addressing a JOIN sophia.artifact_versions v
    ON v.project_id=a.project_id AND v.id=a.artifact_version_id
   JOIN sophia.work_source_repository_bindings f
     ON f.project_id=a.project_id AND f.binding_id=b.binding_id AND f.provider=b.github_provider
   WHERE a.project_id=b.project_id AND a.input_id=b.input_id AND f.active AND f.mode IN ('normal','instruction')
    AND p#>>'{github,fetchedAt}' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
    AND pg_input_is_valid(p#>>'{github,fetchedAt}','timestamp with time zone')
    AND p=jsonb_build_object('version',1,
     'knowledge',jsonb_build_object('projectId',b.project_id,'artifactId',v.artifact_id,'artifactVersionId',v.id,
       'locator',jsonb_build_object('block',a.passage_block,'word',a.passage_word,'count',a.passage_count)),
     'github',jsonb_build_object('repositoryId',f.repository_id,'commitSha',f.commit_sha,'path',f.path,
       'startLine',f.start_line,'endLine',f.end_line,'fetchedAt',p#>>'{github,fetchedAt}','provider',f.provider,
       'permalink','https://github.com/'||f.repository||'/blob/'||f.commit_sha||'/'||f.path||
         '#L'||f.start_line||CASE WHEN f.start_line<>f.end_line THEN '-L'||f.end_line ELSE '' END)
       || CASE WHEN f.provider='github_contents_loopback_v1' THEN
            jsonb_build_object('connectionId',f.binding_id,'blobSha',f.blob_sha,'httpStatus',200)
          ELSE '{}'::jsonb END)
 )
$$;
REVOKE ALL ON FUNCTION sophia.source_bound_work_receipts(sophia.conversation_source_bound_replies,jsonb) FROM PUBLIC;

-- Current scope for a settled source. It also checks the asking member's grant and exact bytes when another member
-- reads. An older reader sees only the neutral message and never receives the sidecar.
CREATE OR REPLACE FUNCTION sophia.source_bound_work_eligible(r sophia.conversation_replies,
 b sophia.conversation_source_bound_replies) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia,pg_temp AS $$
 SELECT EXISTS(
  SELECT 1 FROM sophia.work_source_repository_bindings f JOIN sophia.conversation_grants g ON g.project_id=f.project_id
   JOIN sophia.conversations c ON c.project_id=f.project_id AND c.id=r.conversation_id
   JOIN sophia.conversation_messages m ON m.project_id=c.project_id AND m.id=r.message_id
   JOIN sophia.project_members member ON member.project_id=c.project_id AND member.actor_id=r.asked_by
   JOIN sophia.conversation_grant_subjects subject
     ON subject.project_id=g.project_id AND subject.lineage_id=g.lineage_id AND subject.actor_id=r.asked_by
  WHERE f.project_id=r.project_id AND f.active AND f.binding_id=b.binding_id AND f.provider=b.github_provider AND g.route_id=f.route_id
    AND g.lineage_id=b.grant_lineage AND g.grant_revision=b.grant_revision AND g.current
    AND g.state='enabled' AND g.expires_at>statement_timestamp() AND member.active AND member.role IN ('editor','admin')
    AND c.state='open' AND m.withdrawn_at IS NULL
    AND (b.receipts IS NULL OR (f.repository_id=b.receipts#>>'{github,repositoryId}'
      AND f.commit_sha=b.receipts#>>'{github,commitSha}'
      AND (f.provider='synthetic_github_v1' OR sophia.source_bound_work_receipts(b,b.receipts))))
 ) AND EXISTS(
  SELECT 1 FROM sophia.saved_conversation_input_addressing a JOIN sophia.artifact_versions v
    ON v.project_id=a.project_id AND v.id=a.artifact_version_id
   JOIN sophia.source_objects s ON s.project_id=v.project_id AND s.id=v.source_id
   JOIN sophia.source_texts t ON t.project_id=s.project_id AND t.source_id=s.id
  WHERE a.project_id=r.project_id AND a.input_id=b.input_id AND v.state IN ('stable','superseded')
   AND s.scope='project' AND s.eligible AND s.state='ready' AND split_part(lower(s.mime),';',1)='text/markdown' AND s.sha256=v.source_hash
   AND octet_length(t.body)=s.byte_length AND encode(sha256(convert_to(t.body,'UTF8')),'hex')=v.source_hash
 )
$$;
REVOKE ALL ON FUNCTION sophia.source_bound_work_eligible(sophia.conversation_replies,sophia.conversation_source_bound_replies) FROM PUBLIC;

-- Reopening holds the project and the active connection across the fresh read, in the same order as preparation.
CREATE FUNCTION sophia.lock_work_github_connection(p_project uuid,p_connection uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia,pg_temp AS $$
DECLARE f sophia.project_work_github_connections;
BEGIN
 IF NOT sophia.can_edit(p_project) THEN RETURN NULL; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR SHARE;
 IF NOT FOUND OR NOT sophia.can_edit(p_project) THEN RETURN NULL; END IF;
 SELECT * INTO f FROM sophia.project_work_github_connections
  WHERE project_id=p_project AND connection_id=p_connection AND active FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 PERFORM 1 FROM sophia.conversation_grants g JOIN sophia.conversation_grant_subjects subject
    ON subject.project_id=g.project_id AND subject.lineage_id=g.lineage_id AND subject.actor_id=sophia.actor_id()
   JOIN sophia.conversation_settings s ON s.project_id=g.project_id AND s.state='enabled'
  WHERE g.project_id=p_project AND g.route_id='local-github-contents-work' AND g.current
    AND g.state='enabled' AND g.expires_at>clock_timestamp() FOR SHARE OF g,subject,s;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('provider','github_contents_loopback_v1','connectionId',f.connection_id,
   'repositoryId',f.repository_id,'repository',f.repository,'commitSha',f.commit_sha,'path',f.path,
   'startLine',f.start_line,'endLine',f.end_line,'blobSha',f.blob_sha);
END $$;
REVOKE ALL ON FUNCTION sophia.lock_work_github_connection(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.lock_work_github_connection(uuid,uuid) TO sophia_api;

COMMIT;
