-- Sourced Explore permissions cover issuance and every use of a content permit.
BEGIN;

CREATE TABLE sophia.managed_explore_sourced_preview_scopes (
 project_id uuid NOT NULL,
 session_id uuid NOT NULL,
 PRIMARY KEY(project_id,session_id),
 FOREIGN KEY(project_id,session_id) REFERENCES sophia.managed_explore_sessions(project_id,id)
);
ALTER TABLE sophia.managed_explore_sourced_preview_scopes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.managed_explore_sourced_preview_scopes FROM PUBLIC,sophia_api,sophia_worker;

-- Keep the scope after a partial publication or evidence withdrawal. An old legacy permit cannot be used to
-- recover a sourced preview. Take the project lock in the same order as issuance and served-document recording.
CREATE FUNCTION sophia.mark_sourced_explore_preview_scope() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM 1 FROM sophia.projects WHERE id=NEW.project_id FOR UPDATE;
 INSERT INTO sophia.managed_explore_sourced_preview_scopes VALUES(NEW.project_id,NEW.session_id)
 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION sophia.mark_sourced_explore_preview_scope() FROM PUBLIC,sophia_api,sophia_worker;

-- Fence simultaneous retention during backfill and trigger installation.
LOCK TABLE sophia.managed_explore_direction_evidence IN SHARE ROW EXCLUSIVE MODE;
INSERT INTO sophia.managed_explore_sourced_preview_scopes(project_id,session_id)
 SELECT DISTINCT project_id,session_id FROM sophia.managed_explore_direction_evidence;
CREATE TRIGGER mark_sourced_explore_preview_scope BEFORE INSERT OR UPDATE OF project_id,session_id ON sophia.managed_explore_direction_evidence
 FOR EACH ROW EXECUTE FUNCTION sophia.mark_sourced_explore_preview_scope();

ALTER TABLE sophia.managed_explore_preview_permits ADD COLUMN sourced_pair_sha256 text
 CHECK(sourced_pair_sha256 ~ '^[0-9a-f]{64}$');

-- This private function receives the verified issuer, or the actor recorded on a validated content permit.
-- A restricted installer cannot put the custom actor setting in the function's SET clause.
-- Restore it immediately after the actor-scoped read. On error PostgreSQL rolls back the local change.
CREATE FUNCTION sophia.sourced_explore_preview_digest(p_project uuid,p_session uuid,p_version uuid,p_actor uuid)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE prior_actor text:=current_setting('sophia.actor_id',true);
 pair jsonb; directions jsonb; sources uuid[]; revisions jsonb;
BEGIN
 PERFORM set_config('sophia.actor_id',p_actor::text,true);
 pair:=sophia.read_sourced_explore_pair(p_project,p_session);
 PERFORM set_config('sophia.actor_id',coalesce(prior_actor,''),true);
 IF pair IS NULL OR NOT EXISTS(
  SELECT 1 FROM sophia.managed_explore_versions v
  JOIN LATERAL jsonb_array_elements(pair->'directions') d ON d->>'id'=v.direction_id::text
  WHERE (v.project_id,v.session_id,v.id)=(p_project,p_session,p_version)
 ) THEN RETURN NULL; END IF;

 -- Selection and later retained versions do not change the evidence for an already reviewed version.
 SELECT jsonb_agg(d-'preview' ORDER BY ord),array_agg((d->'research'->>'sourceId')::uuid)
 INTO directions,sources FROM jsonb_array_elements(pair->'directions') WITH ORDINALITY AS item(d,ord);
 SELECT jsonb_agg(jsonb_build_array(s.id,s.eligibility_revision) ORDER BY s.id) INTO revisions
 FROM sophia.source_objects s
 JOIN sophia.source_closure(p_project,array_append(sources,(pair->'brief'->>'sourceId')::uuid)) src ON src=s.id
 WHERE s.project_id=p_project;
 RETURN encode(sha256(convert_to(jsonb_build_array(pair->'brief',directions,revisions)::text,'UTF8')),'hex');
END $$;
REVOKE ALL ON FUNCTION sophia.sourced_explore_preview_digest(uuid,uuid,uuid,uuid) FROM PUBLIC,sophia_api,sophia_worker;

CREATE OR REPLACE FUNCTION sophia.issue_managed_explore_preview(p_project uuid, p_session uuid, p_version uuid, p_key text,
 p_manifest text, p_entry text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; v sophia.managed_explore_versions; result jsonb;
 issued timestamptz:=clock_timestamp(); expires timestamptz; token text; sourced_digest text;
 digest text:=encode(sha256(convert_to(jsonb_build_array('preview',p_session,p_version,p_manifest,p_entry)::text,'UTF8')),'hex');
BEGIN
 s:=sophia.managed_explore_lock_preview_session(p_project,p_session);
 SELECT * INTO v FROM sophia.managed_explore_versions WHERE project_id=p_project AND session_id=p_session AND id=p_version;
 IF NOT FOUND THEN RAISE EXCEPTION 'Prototype version not found' USING ERRCODE='22023'; END IF;
 PERFORM sophia.lock_native_interactive_child_entry(p_project,p_session,p_version);
 PERFORM 1 FROM sophia.managed_explore_version_entry(v,s.founder_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Prototype version not found' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.source_objects WHERE project_id=p_project AND id=v.entry_source_id
  AND eligible AND state='ready' AND scope='private' AND sha256=v.entry_sha256 FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Prototype version not found' USING ERRCODE='22023'; END IF;
 IF EXISTS(SELECT 1 FROM sophia.managed_explore_sourced_preview_scopes
  WHERE (project_id,session_id)=(p_project,p_session)) THEN
  sourced_digest:=sophia.sourced_explore_preview_digest(p_project,p_session,p_version,s.founder_id);
  IF sourced_digest IS NULL THEN RAISE EXCEPTION 'Prototype version not found' USING ERRCODE='22023'; END IF;
 END IF;
 result:=sophia.managed_explore_prior(p_project,s.founder_id,p_key,digest);
 IF result IS NOT NULL THEN
  IF NOT EXISTS(SELECT 1 FROM sophia.managed_explore_preview_permits
    WHERE token_sha256=encode(sha256(convert_to(result->>'token','UTF8')),'hex')
     AND expires_at>clock_timestamp() AND sourced_pair_sha256 IS NOT DISTINCT FROM sourced_digest) THEN
   RAISE EXCEPTION 'Expired Explore preview permit requires a new key' USING ERRCODE='40001'; END IF;
  RETURN result;
 END IF;
 IF v.manifest_sha256 IS DISTINCT FROM p_manifest OR v.entry_sha256 IS DISTINCT FROM p_entry THEN
  RAISE EXCEPTION 'Stale prototype entry or manifest digest' USING ERRCODE='40001'; END IF;
 token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
 expires:=issued+interval '10 minutes';
 INSERT INTO sophia.managed_explore_preview_permits(token_sha256,project_id,session_id,version_id,actor_id,
  manifest_sha256,entry_sha256,issued_at,expires_at,sourced_pair_sha256) VALUES(encode(sha256(convert_to(token,'UTF8')),'hex'),
  p_project,p_session,p_version,s.founder_id,p_manifest,p_entry,issued,expires,sourced_digest);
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
 LEFT JOIN sophia.managed_explore_sourced_preview_scopes sourced ON
   (sourced.project_id,sourced.session_id)=(p.project_id,p.session_id)
 CROSS JOIN LATERAL sophia.managed_explore_version_entry(v,p.actor_id) r
 WHERE sophia.managed_explore_session_source_allowed(s) AND sophia.actor_id() IS NULL AND p_token ~ '^[a-f0-9]{64}$'
   AND p.token_sha256=encode(sha256(convert_to(p_token,'UTF8')),'hex') AND p.expires_at>statement_timestamp()
   AND CASE WHEN sourced.session_id IS NULL THEN p.sourced_pair_sha256 IS NULL
    ELSE p.sourced_pair_sha256 IS NOT NULL AND p.sourced_pair_sha256=
     sophia.sourced_explore_preview_digest(p.project_id,p.session_id,p.version_id,p.actor_id) END
$$;

COMMIT;
