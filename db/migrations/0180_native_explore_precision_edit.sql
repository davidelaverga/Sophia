-- A98: retain one deterministic property edit from the reviewed native B2 source.
BEGIN;

ALTER TABLE sophia.managed_explore_source_packages
 DROP CONSTRAINT managed_explore_package_origin,
 ADD CONSTRAINT managed_explore_package_origin CHECK (
  (native_run_id IS NULL AND turn_id IS NOT NULL AND manifest->>'format'='sophia.prototype-source.v1')
  OR (native_run_id IS NOT NULL AND turn_id IS NULL
   AND manifest->>'format' IN ('sophia.prototype-source.native.v1','sophia.prototype-source.native.v2')
   AND provider_source_artifact_id IS NULL AND provider_source_request_id IS NULL)
  OR (native_run_id IS NULL AND turn_id IS NULL
   AND manifest->>'format' IS NOT DISTINCT FROM 'sophia.prototype-source.precision.v1'
   AND provider_source_artifact_id IS NULL AND provider_source_request_id IS NULL)
 );

-- The reviewed mapping is keyed by exact content so a replay can have new project and version IDs.
-- This revision maps the single label text node and the sole local margin-block-end declaration
-- under vessel_response, with the adjacent textarea#explanation and its zero block-start margin.
CREATE FUNCTION sophia.managed_explore_precision_base(v sophia.managed_explore_versions,p_actor uuid)
RETURNS sophia.managed_explore_source_packages LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE p sophia.managed_explore_source_packages;
BEGIN
 IF v.number IS DISTINCT FROM 2 OR v.entry_sha256 IS DISTINCT FROM
  'e77eb460dc1e132cb48541227f95d477a2849f7ecd76eaa3b9e66a30d4b55016' THEN RETURN NULL; END IF;
 SELECT * INTO p FROM sophia.managed_explore_verified_package(v,p_actor)
 WHERE manifest->>'format'='sophia.prototype-source.native.v2'
  AND manifest->>'profile'='standalone-html-v1'
  AND manifest->'files'->'source'->>'sha256'=v.entry_sha256
  AND manifest->'files'->'behavior'->>'sha256'='1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506'
  AND manifest->'files'->'vectors'->>'sha256'='2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86';
 RETURN p;
END $$;

CREATE FUNCTION sophia.managed_explore_precision_address(v sophia.managed_explore_versions,p sophia.managed_explore_source_packages)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('versionId',v.id,'entrySha256',v.entry_sha256,'manifestSha256',v.manifest_sha256,
  'packageSha256',p.manifest_sha256,'componentId','explanation_label','mappingRevision','finch-explanation-label.v1')
$$;

CREATE FUNCTION sophia.managed_explore_precision_entry_allowed(v sophia.managed_explore_versions,p_actor uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE base sophia.managed_explore_versions; parent_pack sophia.managed_explore_source_packages;
 pack sophia.managed_explore_source_packages;
BEGIN
 IF v.number IS DISTINCT FROM 3 THEN RETURN false; END IF;
 SELECT * INTO base FROM sophia.managed_explore_versions
 WHERE (project_id,session_id,id,direction_id)=(v.project_id,v.session_id,v.parent_version_id,v.direction_id);
 parent_pack:=sophia.managed_explore_precision_base(base,p_actor);
 IF parent_pack.version_id IS NULL THEN RETURN false; END IF;
 SELECT * INTO pack FROM sophia.managed_explore_source_packages
 WHERE (project_id,session_id,version_id)=(v.project_id,v.session_id,v.id)
  AND turn_id IS NULL AND native_run_id IS NULL AND manifest->>'format'='sophia.prototype-source.precision.v1'
  AND manifest->'producer'->'actorId'=to_jsonb(p_actor)
  AND manifest->'edit'->'base'=sophia.managed_explore_precision_address(base,parent_pack)
  AND manifest->'edit'->>'entrySha256'=v.entry_sha256
  AND manifest->'files'->'source'->>'sha256'=v.entry_sha256
  AND manifest->'files'->'behavior'->'sha256'=parent_pack.manifest->'files'->'behavior'->'sha256'
  AND manifest->'files'->'vectors'->'sha256'=parent_pack.manifest->'files'->'vectors'->'sha256';
 RETURN FOUND AND (SELECT count(*) FROM sophia.managed_explore_verified_package_files(pack,p_actor))=3;
END $$;

CREATE FUNCTION sophia.lock_managed_explore_package_sources(p_project uuid,p_session uuid,p_version uuid)
RETURNS void LANGUAGE sql SET search_path=pg_catalog,sophia AS $$
 SELECT FROM sophia.source_objects src WHERE src.project_id=p_project AND src.id IN (
  SELECT v.entry_source_id FROM sophia.managed_explore_versions v
   WHERE (v.project_id,v.session_id,v.id)=(p_project,p_session,p_version)
  UNION ALL
  SELECT f.source_id FROM sophia.managed_explore_source_package_files f
   WHERE (f.project_id,f.session_id,f.version_id)=(p_project,p_session,p_version)
 ) ORDER BY src.id FOR SHARE
$$;

CREATE OR REPLACE FUNCTION sophia.lock_native_interactive_child_entry(p_project uuid,p_session uuid,p_version uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.native_interactive_runs; lineage jsonb; base_id uuid;
BEGIN
 SELECT v.parent_version_id INTO base_id FROM sophia.managed_explore_versions v
 JOIN sophia.managed_explore_source_packages p ON (p.project_id,p.session_id,p.version_id)=(v.project_id,v.session_id,v.id)
 WHERE (v.project_id,v.session_id,v.id,v.number)=(p_project,p_session,p_version,3)
  AND p.manifest->>'format'='sophia.prototype-source.precision.v1';
 IF FOUND THEN
  PERFORM sophia.lock_managed_explore_package_sources(p_project,p_session,p_version);
  PERFORM sophia.lock_managed_explore_package_sources(p_project,p_session,base_id);
  p_version:=base_id;
 END IF;
 SELECT run.* INTO r FROM sophia.native_interactive_results x
 JOIN sophia.native_interactive_runs run ON (run.project_id,run.id)=(x.project_id,x.run_id)
 WHERE (x.project_id,x.session_id,x.version_id)=(p_project,p_session,p_version);
 IF NOT FOUND THEN RETURN; END IF;
 lineage:=sophia.native_interactive_result_lineage(r.project_id,r.id);
 IF lineage IS NULL THEN RETURN; END IF;
 PERFORM sophia.lock_native_interactive_result_inputs(r);
 PERFORM sophia.lock_admitted_native_interactive_revision(r);
END $$;

CREATE OR REPLACE FUNCTION sophia.managed_explore_version_entry(v sophia.managed_explore_versions,p_actor uuid)
RETURNS TABLE(source_id uuid,byte_length bigint,storage_key text,body text)
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT src.id,src.byte_length,src.storage_key,entry.body
 FROM sophia.source_objects src
 LEFT JOIN sophia.source_texts legacy ON legacy.project_id=src.project_id AND legacy.source_id=src.id
 LEFT JOIN sophia.managed_explore_entry_bodies inline ON inline.project_id=src.project_id AND inline.source_id=src.id
 CROSS JOIN LATERAL (SELECT coalesce(inline.body,legacy.body) AS body) entry
 WHERE src.project_id=v.project_id AND src.id=v.entry_source_id AND src.owner_id=p_actor AND src.scope='private'
   AND src.eligible AND src.state='ready' AND src.sha256=v.entry_sha256 AND src.byte_length BETWEEN 1 AND 2097152
   AND src.mime IN ('text/html','text/html; charset=utf-8')
   AND ((src.storage_key='objects/'||src.project_id||'/'||src.id AND entry.body IS NULL)
     OR (src.storage_key='inline/'||src.project_id||'/'||src.id AND octet_length(entry.body)=src.byte_length
       AND encode(sha256(convert_to(entry.body,'UTF8')),'hex')=src.sha256))
   AND ((v.number=1 AND v.parent_version_id IS NULL) OR NOT EXISTS(
    SELECT 1 FROM sophia.managed_explore_sessions s
    WHERE (s.project_id,s.id)=(v.project_id,v.session_id) AND s.native_run_id IS NOT NULL
   ) OR CASE v.number WHEN 2 THEN sophia.native_interactive_child_entry_allowed(v,p_actor)
    WHEN 3 THEN sophia.managed_explore_precision_entry_allowed(v,p_actor) ELSE false END)
   AND v.manifest=sophia.managed_explore_manifest(v,src.byte_length)
   AND v.manifest_sha256=sophia.managed_explore_manifest_digest(v,src.byte_length)
$$;

CREATE OR REPLACE FUNCTION sophia.managed_explore_verified_package(v sophia.managed_explore_versions,p_actor uuid)
RETURNS SETOF sophia.managed_explore_source_packages LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT p.* FROM sophia.managed_explore_source_packages p
 WHERE (p.project_id,p.session_id,p.version_id)=(v.project_id,v.session_id,v.id)
  AND (
   (p.turn_id IS NOT NULL AND p.manifest->>'format'='sophia.prototype-source.v1'
    AND p.manifest->'producer'->'runId'=to_jsonb(p.turn_id))
   OR (p.native_run_id IS NOT NULL AND p.manifest->>'format'='sophia.prototype-source.native.v1'
    AND p.manifest->'producer'->'runId'=to_jsonb(p.native_run_id)
    AND EXISTS(SELECT 1 FROM sophia.managed_explore_sessions s
     JOIN sophia.native_interactive_results x ON (x.project_id,x.run_id,x.session_id)=(s.project_id,s.native_run_id,s.id)
     WHERE (x.project_id,x.session_id,x.version_id,x.run_id)=(p.project_id,p.session_id,p.version_id,p.native_run_id)
      AND s.founder_id=p_actor AND s.selected_direction_id=v.direction_id))
   OR (p.native_run_id IS NOT NULL AND p.manifest->>'format'='sophia.prototype-source.native.v2'
    AND sophia.native_interactive_child_entry_allowed(v,p_actor))
   OR (p.native_run_id IS NULL AND p.turn_id IS NULL AND p.manifest->>'format'='sophia.prototype-source.precision.v1'
    AND v.number=3)
  )
  AND p.manifest->'projectId'=to_jsonb(v.project_id) AND p.manifest->'sessionId'=to_jsonb(v.session_id)
  AND p.manifest->'versionId'=to_jsonb(v.id) AND p.manifest->'directionId'=to_jsonb(v.direction_id)
  AND p.manifest->'parentVersionId'=coalesce(to_jsonb(v.parent_version_id),'null'::jsonb)
  AND p.manifest->>'previewManifestSha256'=v.manifest_sha256
  AND p.manifest->'files'->'export'=v.manifest->'files'->0
  AND p.manifest->'componentIds'=to_jsonb(v.component_ids)
  AND p.manifest_sha256=encode(sha256(convert_to(sophia.managed_explore_canonical_json(p.manifest),'UTF8')),'hex')
  AND EXISTS(SELECT 1 FROM sophia.managed_explore_version_entry(v,p_actor) e WHERE e.body IS NOT NULL)
  AND (SELECT count(*) FROM sophia.managed_explore_verified_package_files(p,p_actor))=3
$$;

-- The API receives the checked source as inert JSON. A draft carries no durable or publishable identity.
CREATE FUNCTION sophia.read_managed_explore_precision(p_project uuid,p_session uuid,p_version uuid,
 p_edit jsonb,p_require_head boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; v sophia.managed_explore_versions; pack sophia.managed_explore_source_packages;
 address jsonb; before_values jsonb; draft jsonb; new_text text; new_spacing text; html text; behavior text; vectors text;
BEGIN
 s:=sophia.managed_explore_owned_session(p_project,p_session);
 SELECT * INTO v FROM sophia.managed_explore_versions
 WHERE s.native_run_id IS NOT NULL AND (project_id,session_id,id)=(p_project,p_session,p_version);
 pack:=sophia.managed_explore_precision_base(v,s.founder_id);
 IF pack.version_id IS NULL THEN RAISE EXCEPTION 'Editable Explore component not found' USING ERRCODE='22023'; END IF;
 IF p_require_head AND EXISTS(SELECT 1 FROM sophia.managed_explore_versions
    WHERE (project_id,session_id)=(p_project,p_session) AND number>v.number) THEN
  RAISE EXCEPTION 'Stale Explore edit base' USING ERRCODE='40001'; END IF;

 address:=sophia.managed_explore_precision_address(v,pack);
 before_values:=jsonb_build_object('text','Vessel explanation','spacingPx',24);
 draft:=jsonb_build_object('base',address,'before',before_values);
 IF p_edit IS NULL THEN RETURN draft; END IF;
 IF p_edit->'base' IS DISTINCT FROM address THEN
  RAISE EXCEPTION 'Stale Explore edit address' USING ERRCODE='40001'; END IF;
 new_text:=p_edit->'after'->>'text';
 new_spacing:=p_edit->'after'->>'spacingPx';
 IF jsonb_typeof(p_edit) IS DISTINCT FROM 'object' OR p_edit-ARRAY['base','after']<>'{}'::jsonb
  OR p_edit->'after' IS DISTINCT FROM jsonb_build_object('text',new_text,'spacingPx',p_edit->'after'->'spacingPx')
  OR NOT coalesce(length(new_text) BETWEEN 1 AND 120 AND new_text !~ '[[:cntrl:]]'
    AND new_text ~ '[^[:space:]]' AND jsonb_typeof(p_edit->'after'->'spacingPx')='number'
    AND new_spacing ~ '^([0-9]|[1-5][0-9]|6[0-4])$',false)
  OR p_edit->'after'=before_values THEN
  RAISE EXCEPTION 'Invalid Explore precision edit' USING ERRCODE='22023'; END IF;

 SELECT max(body) FILTER (WHERE role='source'),max(body) FILTER (WHERE role='behavior'),
  max(body) FILTER (WHERE role='vectors') INTO html,behavior,vectors
 FROM sophia.managed_explore_verified_package_files(pack,s.founder_id);
 -- The pinned, byte-verified source contains each authored fragment exactly once. Replace CSS before
 -- inserting text, and escape HTML text metacharacters so no attributes, handlers or nodes can be supplied.
 html:=replace(html,'label[data-component-id="explanation_label"]{margin-block-end:24px}',
  'label[data-component-id="explanation_label"]{margin-block-end:'||new_spacing||'px}');
 html:=replace(html,'<label for="explanation" data-component-id="explanation_label">Vessel explanation</label>',
  '<label for="explanation" data-component-id="explanation_label">'
  ||replace(replace(replace(new_text,'&','&amp;'),'<','&lt;'),'>','&gt;')||'</label>');
 RETURN draft||jsonb_build_object('after',p_edit->'after','entrySha256',encode(sha256(convert_to(html,'UTF8')),'hex'),
  'html',html,'componentIds',v.component_ids,'behaviorContract',behavior,'testVectors',vectors);
END $$;

CREATE FUNCTION sophia.save_managed_explore_precision(p_project uuid,p_session uuid,p_version uuid,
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
 v.change_summary:='Edit the explanation label text and local spacing.';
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

CREATE OR REPLACE FUNCTION sophia.approve_managed_explore_version(p_project uuid,p_session uuid,p_key text,p_version uuid,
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
 WHERE manifest->>'format' IN ('sophia.prototype-source.native.v2','sophia.prototype-source.precision.v1');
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

 authority:=jsonb_build_object('viewId',permit.token_sha256,'servedAt',permit.served_at,
  'viewExpiresAt',permit.expires_at,'sessionRevision',s.revision,'lineageRevision',v.number,
  'parentVersionId',v.parent_version_id,'directionId',v.direction_id,'entrySourceId',v.entry_source_id,
  'entrySha256',v.entry_sha256,'packageSha256',pack.manifest_sha256);
 IF pack.native_run_id IS NULL THEN
  authority:=authority||jsonb_build_object('precisionEdit',pack.manifest->'edit','producer',pack.manifest->'producer');
 ELSE
  SELECT authority||jsonb_build_object('runId',r.id,'grantId',r.grant_id,
   'bindingSha256',c.binding_sha256,'childBriefReleases',r.source_releases,
   'parentBriefReleases',c.binding->'briefSourceReleases','revisionReleases',c.release_binding)
  INTO STRICT authority FROM sophia.native_interactive_runs r
  JOIN sophia.native_interactive_revisions c ON (c.project_id,c.run_id)=(r.project_id,r.id)
  WHERE (r.project_id,r.id)=(p_project,pack.native_run_id);
 END IF;

 -- Native retention freezes the session row. The approval and request earn one immutable receipt.
 INSERT INTO sophia.managed_explore_approvals(project_id,session_id,actor_id,version_id,manifest_sha256,
  acceptance_criteria,approved_at,native_authority)
 VALUES(p_project,p_session,s.founder_id,p_version,p_manifest,p_criteria,approved_at,authority) RETURNING * INTO a;
 result:=jsonb_build_object('id',a.id,'versionId',a.version_id,'manifestSha256',a.manifest_sha256,
  'approvedAt',to_char(a.approved_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'acceptanceCriteria',a.acceptance_criteria);
 INSERT INTO sophia.managed_explore_requests VALUES(p_project,s.founder_id,p_key,digest,result);
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION sophia.managed_explore_precision_base(sophia.managed_explore_versions,uuid),
 sophia.managed_explore_precision_address(sophia.managed_explore_versions,sophia.managed_explore_source_packages),
 sophia.managed_explore_precision_entry_allowed(sophia.managed_explore_versions,uuid),
 sophia.lock_managed_explore_package_sources(uuid,uuid,uuid),
 sophia.read_managed_explore_precision(uuid,uuid,uuid,jsonb,boolean),
 sophia.save_managed_explore_precision(uuid,uuid,uuid,text,jsonb,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.read_managed_explore_precision(uuid,uuid,uuid,jsonb,boolean),
 sophia.save_managed_explore_precision(uuid,uuid,uuid,text,jsonb,text,boolean) TO sophia_api;

COMMIT;
