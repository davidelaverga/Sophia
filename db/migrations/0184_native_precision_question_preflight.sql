-- A101 read-only eligibility for a viewer-private question about retained Finch B2.
BEGIN;

CREATE FUNCTION sophia.read_native_precision_question_preflight(
 p_project uuid,p_session uuid,p_version uuid,p_view text,p_selection uuid,p_base jsonb,p_resource uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia SET TimeZone='UTC' AS $$
DECLARE
 viewer uuid:=sophia.actor_id();
 observed_at timestamptz:=transaction_timestamp();
 member_revision bigint;
 v sophia.managed_explore_versions;
 pkg sophia.managed_explore_source_packages;
 address jsonb;
 view_permit sophia.managed_explore_preview_permits;
 chosen sophia.executor_resources;
 reason text;
 behavior_sha constant text:='1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506';
BEGIN
 IF p_selection IS NULL OR (sophia.managed_explore_owned_session(p_project,p_session)).id IS NULL THEN
  RETURN NULL;
 END IF;
 SELECT m.revision INTO member_revision FROM sophia.project_members m
 WHERE (m.project_id,m.actor_id)=(p_project,viewer) AND m.active AND m.role IN ('editor','admin');
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO v FROM sophia.managed_explore_versions
 WHERE (project_id,session_id,id)=(p_project,p_session,p_version) AND number=2;
 IF NOT FOUND THEN RETURN NULL; END IF;

 -- A100 verifies retained bytes and spans as well as the map digest. Its historical exact A98 path has no map.
 -- Use the retained view, including when a later B3 makes B2 unavailable for a fresh edit.
 address:=sophia.read_managed_explore_precision(p_project,p_session,p_version,NULL,false)->'base';
 IF address IS DISTINCT FROM p_base THEN
  RETURN '{"state":"stale","target":"selection"}'::jsonb;
 END IF;
 SELECT * INTO view_permit FROM sophia.managed_explore_preview_permits p
 WHERE (p.token_sha256,p.project_id,p.session_id,p.version_id,p.actor_id,p.manifest_sha256,p.entry_sha256)=
  (p_view,p_project,p_session,p_version,viewer,v.manifest_sha256,v.entry_sha256)
  AND p.served_at IS NOT NULL AND p.served_at<=observed_at AND p.expires_at>observed_at;
 IF NOT FOUND THEN RETURN '{"state":"stale","target":"view"}'::jsonb; END IF;

 -- The editor verifier checked this exact package and its private files at the current statement snapshot.
 SELECT * INTO pkg FROM sophia.managed_explore_source_packages
 WHERE (project_id,session_id,version_id)=(p_project,p_session,p_version)
  AND manifest_sha256=address->>'packageSha256' AND manifest->'files'->'behavior'->>'sha256'=behavior_sha;
 IF NOT FOUND THEN RETURN NULL; END IF;

 IF p_resource IS NULL THEN
  -- Inspect the catalog row of the exact B2 producer. Producing B2 does not qualify that resource to answer.
  SELECT e.* INTO chosen FROM sophia.native_interactive_runs r
  JOIN sophia.native_interactive_grants q ON (q.project_id,q.id,q.actor_id)=(r.project_id,r.grant_id,r.actor_id)
  JOIN sophia.executor_resources e ON (e.project_id,e.id)=(q.project_id,q.resource_id)
  WHERE (r.project_id,r.id,r.actor_id)=(p_project,pkg.native_run_id,viewer);
 ELSE
  SELECT * INTO chosen FROM sophia.executor_resources e WHERE (e.project_id,e.id)=(p_project,p_resource);
 END IF;
 reason:=CASE
  WHEN chosen.id IS NULL THEN 'resource_not_found'
  WHEN chosen.state='revoked' THEN 'resource_revoked'
  WHEN chosen.state='needs_connection' THEN 'resource_needs_connection'
  ELSE 'viewer_private_runtime_unqualified'
 END;

 RETURN jsonb_build_object('state','held','reason',reason,'observedAt',observed_at,
  'resource',CASE WHEN chosen.id IS NULL THEN NULL ELSE jsonb_build_object(
   'id',chosen.id,'revision',chosen.revision::text,'harness',chosen.harness,'state',chosen.state,
   'selection',CASE WHEN p_resource IS NULL THEN 'prototype_producer' ELSE 'explicit' END) END,
  'context',jsonb_build_object(
   'purpose','precision_question','audience','viewer_private','viewerId',viewer,'recipientId',viewer,
   'projectId',p_project,'sessionId',p_session,'memberRevision',member_revision::text,
   'base',address,'selectionRevision',p_selection,'stage','retained','lineageRevision',2,
   'view',jsonb_build_object('id',p_view,'servedAt',view_permit.served_at,'expiresAt',view_permit.expires_at),
   'behavior',jsonb_build_object('sourceId',pkg.manifest->'files'->'behavior'->>'sourceId',
    'sha256',behavior_sha,'rules',jsonb_build_array(
     'Only the chief engineer may submit the vessel explanation, and it must contain non-whitespace text.',
     'A vessel team member without the chief engineer role and the shore analyst cannot submit the explanation.',
     'The chief engineer cannot assign shore work. The shore analyst can assign only after a valid explanation.'
    ))
  ));
EXCEPTION WHEN invalid_parameter_value THEN
 RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION sophia.read_native_precision_question_preflight(uuid,uuid,uuid,text,uuid,jsonb,uuid)
 FROM PUBLIC,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.read_native_precision_question_preflight(uuid,uuid,uuid,text,uuid,jsonb,uuid)
 TO sophia_api;

COMMIT;
