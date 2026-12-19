-- M4 F10: retain a founder's submitted comment on the exact served prototype version.
BEGIN;

CREATE TABLE sophia.managed_explore_feedback (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL,
 session_id uuid NOT NULL,
 version_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 request_key text NOT NULL CHECK(length(request_key) BETWEEN 1 AND 160),
 view_id text NOT NULL CHECK(view_id ~ '^[a-f0-9]{64}$'),
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[a-f0-9]{64}$'),
 entry_sha256 text NOT NULL CHECK(entry_sha256 ~ '^[a-f0-9]{64}$'),
 body text NOT NULL CHECK(length(body) BETWEEN 1 AND 1000 AND body ~ '[^[:space:]]'),
 served_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp() CHECK(created_at>=served_at),
 UNIQUE(project_id,actor_id,request_key),
 FOREIGN KEY(project_id,session_id,version_id) REFERENCES sophia.managed_explore_versions(project_id,session_id,id)
);
CREATE INDEX managed_explore_feedback_by_version ON sophia.managed_explore_feedback
 (project_id,session_id,version_id,actor_id,created_at DESC,id DESC);
ALTER TABLE sophia.managed_explore_feedback ENABLE ROW LEVEL SECURITY;

-- Keep the scope explicit. The current retained manifest has no element or interaction-state binding.
-- Copy the served proof metadata so receipt lifetime is independent of preview permit lifetime.
CREATE FUNCTION sophia.managed_explore_feedback_receipt(f sophia.managed_explore_feedback)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('id',f.id,'projectId',f.project_id,'sessionId',f.session_id,'artifactId',f.session_id,
  'versionId',f.version_id,'actorId',f.actor_id,'target',jsonb_build_object('scope','version','viewId',f.view_id,
   'manifestSha256',f.manifest_sha256,'entrySha256',f.entry_sha256),
  'operation','comment','status','submitted','text',f.body,
  'servedAt',to_char(f.served_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
  'createdAt',to_char(f.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
$$;

CREATE FUNCTION sophia.read_managed_explore_feedback(p_project uuid,p_session uuid,p_version uuid,p_before uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.actor_id(); cursor_at timestamptz;
BEGIN
 PERFORM sophia.read_managed_explore_entry(p_project,p_session,p_version);
 IF p_before IS NOT NULL THEN
  SELECT created_at INTO cursor_at FROM sophia.managed_explore_feedback
   WHERE (project_id,session_id,version_id,actor_id,id)=(p_project,p_session,p_version,a,p_before);
  IF NOT FOUND THEN RAISE EXCEPTION 'Explore feedback cursor not found' USING ERRCODE='22023'; END IF;
 END IF;
 RETURN (SELECT coalesce(jsonb_agg(sophia.managed_explore_feedback_receipt(f) ORDER BY f.created_at DESC,f.id DESC),'[]')
  FROM (SELECT * FROM sophia.managed_explore_feedback
   WHERE (project_id,session_id,version_id,actor_id)=(p_project,p_session,p_version,a)
    AND (cursor_at IS NULL OR (created_at,id)<(cursor_at,p_before))
   ORDER BY created_at DESC,id DESC LIMIT 100) f);
END $$;

CREATE FUNCTION sophia.record_managed_explore_feedback(p_project uuid,p_session uuid,p_version uuid,p_key text,p_request jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; v sophia.managed_explore_versions; f sophia.managed_explore_feedback;
 target jsonb:=p_request->'target'; body text:=p_request->>'text'; proof_id text:=target->>'viewId';
 manifest_sha text:=target->>'manifestSha256'; entry_sha text:=target->>'entrySha256'; viewed_at timestamptz;
BEGIN
 IF jsonb_typeof(p_request) IS DISTINCT FROM 'object' OR jsonb_typeof(target) IS DISTINCT FROM 'object' THEN
  RAISE EXCEPTION 'Invalid Explore feedback' USING ERRCODE='22023'; END IF;
 IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 160 OR p_request-ARRAY['target','text']<>'{}'::jsonb
  OR NOT sophia.managed_explore_output_text(p_request->'text',1000)
  OR target IS DISTINCT FROM jsonb_build_object('scope','version','viewId',proof_id,
   'manifestSha256',manifest_sha,'entrySha256',entry_sha)
  OR NOT coalesce(proof_id ~ '^[a-f0-9]{64}$' AND manifest_sha ~ '^[a-f0-9]{64}$' AND entry_sha ~ '^[a-f0-9]{64}$',false) THEN
  RAISE EXCEPTION 'Invalid Explore feedback' USING ERRCODE='22023'; END IF;

 -- This uses the same project, membership, seed and session locks as preview minting and approval.
 s:=sophia.managed_explore_lock_session(p_project,p_session);
 SELECT * INTO v FROM sophia.managed_explore_versions WHERE (project_id,session_id,id)=(p_project,p_session,p_version) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Prototype version not found' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.source_objects WHERE project_id=p_project AND id=v.entry_source_id FOR SHARE;
 PERFORM 1 FROM sophia.managed_explore_version_entry(v,s.founder_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Prototype version not found' USING ERRCODE='22023'; END IF;

 SELECT * INTO f FROM sophia.managed_explore_feedback
 WHERE (project_id,actor_id,request_key)=(p_project,s.founder_id,p_key);
 IF FOUND AND (f.session_id,f.version_id,f.view_id,f.manifest_sha256,f.entry_sha256,f.body)
  IS DISTINCT FROM (p_session,p_version,proof_id,manifest_sha,entry_sha,body) THEN
  RAISE EXCEPTION 'Idempotency key reused for different Explore feedback' USING ERRCODE='23505'; END IF;
 IF (v.manifest_sha256,v.entry_sha256) IS DISTINCT FROM (manifest_sha,entry_sha) THEN
  RAISE EXCEPTION 'Stale prototype entry or manifest digest' USING ERRCODE='40001'; END IF;
 IF f.id IS NOT NULL THEN RETURN sophia.managed_explore_feedback_receipt(f); END IF;

 SELECT p.served_at INTO viewed_at FROM sophia.managed_explore_preview_permits p
 WHERE (p.token_sha256,p.project_id,p.session_id,p.version_id,p.actor_id,p.manifest_sha256,p.entry_sha256)
   =(proof_id,p_project,p_session,p_version,s.founder_id,manifest_sha,entry_sha)
  AND p.served_at IS NOT NULL AND p.expires_at>clock_timestamp();
 IF NOT FOUND THEN RAISE EXCEPTION 'Stale or unserved Explore feedback view' USING ERRCODE='40001'; END IF;

 INSERT INTO sophia.managed_explore_feedback(project_id,session_id,version_id,actor_id,request_key,view_id,
  manifest_sha256,entry_sha256,body,served_at)
 VALUES(p_project,p_session,p_version,s.founder_id,p_key,proof_id,manifest_sha,entry_sha,body,viewed_at)
 RETURNING * INTO f;
 RETURN sophia.managed_explore_feedback_receipt(f);
END $$;

REVOKE ALL ON TABLE sophia.managed_explore_feedback FROM PUBLIC,sophia_api,sophia_worker;
REVOKE ALL ON FUNCTION sophia.managed_explore_feedback_receipt(sophia.managed_explore_feedback),
 sophia.read_managed_explore_feedback(uuid,uuid,uuid,uuid),
 sophia.record_managed_explore_feedback(uuid,uuid,uuid,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_managed_explore_feedback(uuid,uuid,uuid,uuid),
 sophia.record_managed_explore_feedback(uuid,uuid,uuid,text,jsonb) TO sophia_api;

COMMIT;
