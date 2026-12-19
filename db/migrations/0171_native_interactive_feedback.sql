-- A81: use A89 preview authority for feedback on a native retained result.
BEGIN;

CREATE OR REPLACE FUNCTION sophia.record_managed_explore_feedback(p_project uuid,p_session uuid,p_version uuid,p_key text,p_request jsonb)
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

 -- Use the same origin-specific source and actor authority as the served preview.
 s:=sophia.managed_explore_lock_preview_session(p_project,p_session);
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
COMMIT;
