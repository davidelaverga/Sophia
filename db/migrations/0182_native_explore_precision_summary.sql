-- Describe the saved properties when inserting a precision version.
-- Keep A98's installed checksum, saved versions and replay receipts intact.
BEGIN;

CREATE OR REPLACE FUNCTION sophia.save_managed_explore_precision(p_project uuid,p_session uuid,p_version uuid,
 p_key text,p_edit jsonb,p_preview_sha text,p_confirmed boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; v sophia.managed_explore_versions; parent_pack sophia.managed_explore_source_packages;
 member sophia.project_members; pack jsonb; pack_sha text; files jsonb; draft jsonb; receipt jsonb; f record;
 saved_at timestamptz;
 digest text:=encode(sha256(convert_to(sophia.managed_explore_canonical_json(jsonb_build_array(
  'precision-save.v1',p_session,p_version,p_edit,p_preview_sha)),'UTF8')),'hex');
BEGIN
 IF p_confirmed IS DISTINCT FROM true OR NOT coalesce(p_preview_sha ~ '^[0-9a-f]{64}$',false) THEN
  RAISE EXCEPTION 'Confirmation required for Explore precision save' USING ERRCODE='40001'; END IF;
 s:=sophia.managed_explore_lock_preview_session(p_project,p_session);
 PERFORM sophia.lock_native_interactive_child_entry(p_project,p_session,p_version);
 PERFORM sophia.lock_managed_explore_package_sources(p_project,p_session,p_version);
 draft:=sophia.read_managed_explore_precision(p_project,p_session,p_version,p_edit,false);
 IF draft->>'entrySha256' IS DISTINCT FROM p_preview_sha THEN
  RAISE EXCEPTION 'Stale Explore edit preview' USING ERRCODE='40001'; END IF;
 receipt:=sophia.managed_explore_prior(p_project,s.founder_id,p_key,digest);
 IF receipt IS NOT NULL THEN
  SELECT * INTO v FROM sophia.managed_explore_versions
  WHERE (project_id,session_id,id)=(p_project,p_session,(receipt->>'versionId')::uuid);
  IF NOT EXISTS(SELECT 1 FROM sophia.managed_explore_verified_package(v,s.founder_id)) THEN
   RAISE EXCEPTION 'Saved Explore prototype not found' USING ERRCODE='22023'; END IF;
  RETURN receipt;
 END IF;

 SELECT * INTO STRICT v FROM sophia.managed_explore_versions
 WHERE (project_id,session_id,id)=(p_project,p_session,p_version);
 IF EXISTS(SELECT 1 FROM sophia.managed_explore_versions
    WHERE (project_id,session_id)=(p_project,p_session) AND number>v.number) THEN
  RAISE EXCEPTION 'Stale Explore edit base' USING ERRCODE='40001'; END IF;
 SELECT * INTO STRICT parent_pack FROM sophia.managed_explore_source_packages
 WHERE (project_id,session_id,version_id)=(p_project,p_session,p_version);

 SELECT * INTO STRICT member FROM sophia.project_members
 WHERE (project_id,actor_id)=(p_project,s.founder_id) AND active AND role IN ('admin','editor');
 saved_at:=clock_timestamp();
 v.id:=gen_random_uuid();
 v.parent_version_id:=p_version;
 v.number:=v.number+1;
 v.entry_source_id:=gen_random_uuid();
 v.entry_sha256:=p_preview_sha;
 -- Draft validation already rejects an edit with both values unchanged.
 v.change_summary:=CASE
  WHEN draft->'before'->'text'=draft->'after'->'text'
   THEN 'Edit the local spacing after the explanation label.'
  WHEN draft->'before'->'spacingPx'=draft->'after'->'spacingPx'
   THEN 'Edit the explanation label text.'
  ELSE 'Edit the explanation label text and local spacing.'
 END;
 v.manifest:=sophia.managed_explore_manifest(v,octet_length(draft->>'html'));
 v.manifest_sha256:=sophia.managed_explore_manifest_digest(v,octet_length(draft->>'html'));
 files:=jsonb_build_object(
  'source',sophia.managed_explore_package_file(gen_random_uuid(),'source.html','text/html',draft->>'html'),
  'export',v.manifest->'files'->0,
  'behavior',sophia.managed_explore_package_file(gen_random_uuid(),'behavior-contract.json','application/json',draft->>'behaviorContract'),
  'vectors',sophia.managed_explore_package_file(gen_random_uuid(),'test-vectors.json','application/json',draft->>'testVectors'));
 pack:=jsonb_build_object('format','sophia.prototype-source.precision.v1','profile','standalone-html-v1',
  'projectId',p_project,'sessionId',p_session,'versionId',v.id,'parentVersionId',p_version,'directionId',v.direction_id,
  'previewManifestSha256',v.manifest_sha256,'files',files,'componentIds',v.component_ids,
  'viewport',parent_pack.manifest->'viewport','runtime',parent_pack.manifest->'runtime','assets',parent_pack.manifest->'assets',
  'producer',jsonb_build_object('adapter','sophia.native-precision-edit.v1','actorId',s.founder_id,
   'operationId',p_key,'memberRole',member.role,'memberRevision',member.revision::text,'savedAt',to_char(saved_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
  'edit',draft-ARRAY['html','componentIds','behaviorContract','testVectors']);
 pack_sha:=encode(sha256(convert_to(sophia.managed_explore_canonical_json(pack),'UTF8')),'hex');

 FOR f IN SELECT attachment.body,files->attachment.role AS file,(files->attachment.role->>'sourceId')::uuid AS id
  FROM (VALUES ('source',draft->>'html'),('export',draft->>'html'),
   ('behavior',draft->>'behaviorContract'),('vectors',draft->>'testVectors')) attachment(role,body)
 LOOP
  INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state)
  VALUES(p_project,f.id,s.founder_id,'private',f.file->>'sha256',f.file->>'mime',
   'inline/'||p_project||'/'||f.id,(f.file->>'bytes')::bigint,true,'ready');
  INSERT INTO sophia.managed_explore_entry_bodies VALUES(p_project,f.id,f.body);
  INSERT INTO sophia.source_dependencies(project_id,source_id,derived_source_id)
  SELECT p_project,(file->>'sourceId')::uuid,f.id FROM jsonb_each(parent_pack.manifest->'files') AS input(role,file);
 END LOOP;
 INSERT INTO sophia.managed_explore_versions SELECT (v).*;
 INSERT INTO sophia.managed_explore_source_packages(project_id,session_id,version_id,manifest,manifest_sha256)
 VALUES(p_project,p_session,v.id,pack,pack_sha);
 INSERT INTO sophia.managed_explore_source_package_files(project_id,session_id,version_id,role,source_id)
 SELECT p_project,p_session,v.id,role,(file->>'sourceId')::uuid FROM jsonb_each(files) AS member(role,file) WHERE role<>'export';

 receipt:=jsonb_build_object('versionId',v.id,'parentVersionId',p_version,'lineageRevision',v.number,
  'entrySha256',v.entry_sha256,'manifestSha256',v.manifest_sha256,'packageSha256',pack_sha,'operationId',p_key);
 INSERT INTO sophia.managed_explore_requests VALUES(p_project,s.founder_id,p_key,digest,receipt);
 RETURN receipt;
END $$;
COMMIT;
