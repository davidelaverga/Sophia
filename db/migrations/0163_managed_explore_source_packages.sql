-- Opt-in authored source alongside the existing v1 interactive rendition and preview contract.
BEGIN;

ALTER TABLE sophia.managed_explore_retention_receipts ADD COLUMN source_package_replay_sha256 bytea
 CHECK(source_package_replay_sha256 IS NULL OR octet_length(source_package_replay_sha256)=32);

CREATE TABLE sophia.managed_explore_source_packages (
 project_id uuid NOT NULL,
 session_id uuid NOT NULL,
 version_id uuid NOT NULL,
 turn_id uuid NOT NULL,
 manifest jsonb NOT NULL,
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[0-9a-f]{64}$'),
 provider_source_artifact_id text,
 provider_source_request_id text,
 PRIMARY KEY(project_id,session_id,version_id),
 UNIQUE(project_id,turn_id),
 FOREIGN KEY(project_id,session_id,version_id) REFERENCES sophia.managed_explore_versions(project_id,session_id,id),
 FOREIGN KEY(project_id,turn_id) REFERENCES sophia.managed_explore_retention_receipts(project_id,turn_id)
);
ALTER TABLE sophia.managed_explore_source_packages ENABLE ROW LEVEL SECURITY;

CREATE TABLE sophia.managed_explore_source_package_files (
 project_id uuid NOT NULL,
 session_id uuid NOT NULL,
 version_id uuid NOT NULL,
 role text NOT NULL CHECK(role IN ('source','behavior','vectors')),
 source_id uuid NOT NULL,
 PRIMARY KEY(project_id,session_id,version_id,role),
 UNIQUE(project_id,source_id),
 FOREIGN KEY(project_id,session_id,version_id) REFERENCES sophia.managed_explore_source_packages(project_id,session_id,version_id),
 FOREIGN KEY(project_id,source_id) REFERENCES sophia.managed_explore_entry_bodies(project_id,source_id)
);
ALTER TABLE sophia.managed_explore_source_package_files ENABLE ROW LEVEL SECURITY;

-- Same ASCII-key, ordered-array canonical form as the design package's prototypeManifestSha256.
CREATE FUNCTION sophia.managed_explore_canonical_json(p_value jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF jsonb_typeof(p_value)='object' THEN
  RETURN (SELECT '{'||coalesce(string_agg(to_json(k)::text||':'||sophia.managed_explore_canonical_json(v),
   ',' ORDER BY k COLLATE "C"),'')||'}' FROM jsonb_each(p_value) e(k,v));
 ELSIF jsonb_typeof(p_value)='array' THEN
  RETURN (SELECT '['||coalesce(string_agg(sophia.managed_explore_canonical_json(v),',' ORDER BY n),'')||']'
   FROM jsonb_array_elements(p_value) WITH ORDINALITY a(v,n));
 END IF;
 RETURN p_value::text;
END $$;

CREATE FUNCTION sophia.managed_explore_package_file(p_id uuid,p_path text,p_mime text,p_body text)
RETURNS jsonb LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('sourceId',p_id,'path',p_path,'mime',p_mime,'bytes',octet_length(convert_to(p_body,'UTF8')),
  'sha256',encode(sha256(convert_to(p_body,'UTF8')),'hex'))
$$;

-- Recompute the byte transform in the transaction. The worker additionally validates parsed HTML and component markers.
CREATE FUNCTION sophia.managed_explore_package_source(p_output jsonb,p_entry bytea,p_package jsonb,p_source bytea)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
DECLARE source text; profile text:=p_package->>'profile'; authored jsonb; html text; css text;
 marker text:='<!-- sophia:styles -->';
BEGIN
 IF jsonb_typeof(p_package) IS DISTINCT FROM 'object'
  OR NOT (p_package ?& ARRAY['profile','componentIds','behaviorContract','testVectors','sourceArtifactId','sourceRequestId'])
  OR p_package-ARRAY['profile','componentIds','behaviorContract','testVectors','sourceArtifactId','sourceRequestId']<>'{}'::jsonb
  OR octet_length(p_entry) NOT BETWEEN 1 AND 2097152 OR p_entry IS NULL
  OR octet_length(p_source) NOT BETWEEN 1 AND 2097152 OR p_source IS NULL
  OR jsonb_typeof(p_package->'behaviorContract') IS DISTINCT FROM 'string'
  OR jsonb_typeof(p_package->'testVectors') IS DISTINCT FROM 'string'
  OR octet_length(p_package->>'behaviorContract') NOT BETWEEN 1 AND 24576
  OR octet_length(p_package->>'testVectors') NOT BETWEEN 1 AND 24576
  OR jsonb_typeof((p_package->>'behaviorContract')::jsonb) IS DISTINCT FROM 'object'
  OR jsonb_typeof((p_package->>'testVectors')::jsonb) IS DISTINCT FROM 'object'
  OR jsonb_typeof(p_package->'componentIds') IS DISTINCT FROM 'array' THEN
  RAISE EXCEPTION 'Invalid Explore source package metadata' USING ERRCODE='22023';
 END IF;
 IF jsonb_array_length(p_package->'componentIds') NOT BETWEEN 1 AND 64 OR EXISTS(
  SELECT 1 FROM jsonb_array_elements(p_package->'componentIds') x(v)
  WHERE jsonb_typeof(v) IS DISTINCT FROM 'string' OR v#>>'{}' !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$'
 ) OR (SELECT count(DISTINCT v) FROM jsonb_array_elements(p_package->'componentIds') x(v))
   <>jsonb_array_length(p_package->'componentIds') THEN
  RAISE EXCEPTION 'Invalid Explore source package components' USING ERRCODE='22023';
 END IF;
 source:=convert_from(p_source,'UTF8');
 IF profile='standalone-html-v1' THEN
  IF p_source<>p_entry OR p_package->'sourceArtifactId'<>'null'::jsonb OR p_package->'sourceRequestId'<>'null'::jsonb THEN
   RAISE EXCEPTION 'Explore identity export did not match its source' USING ERRCODE='22023';
  END IF;
 ELSIF profile='html-css-v1' THEN
  IF NOT sophia.managed_explore_provider_id(p_package->>'sourceArtifactId')
   OR jsonb_typeof(p_package->'sourceArtifactId') IS DISTINCT FROM 'string'
   OR p_package->>'sourceArtifactId'=p_output->>'artifactId'
   OR (p_package->'sourceRequestId'<>'null'::jsonb AND (
    jsonb_typeof(p_package->'sourceRequestId') IS DISTINCT FROM 'string' OR
    NOT sophia.managed_explore_provider_id(p_package->>'sourceRequestId')
   )) THEN RAISE EXCEPTION 'Invalid Explore editable source artifact' USING ERRCODE='22023'; END IF;
  authored:=source::jsonb;
  html:=authored->>'html';
  css:=authored->>'css';
  IF jsonb_typeof(authored) IS DISTINCT FROM 'object' OR authored-ARRAY['html','css']<>'{}'::jsonb
   OR jsonb_typeof(authored->'html') IS DISTINCT FROM 'string' OR jsonb_typeof(authored->'css') IS DISTINCT FROM 'string'
   OR length(html)-length(replace(html,marker,''))<>length(marker) OR strpos(lower(css),'</style')>0
   OR convert_to(replace(html,marker,'<style>'||css||'</style>'),'UTF8')<>p_entry THEN
   RAISE EXCEPTION 'Explore rendition did not match its authored source' USING ERRCODE='22023';
  END IF;
 ELSE
  RAISE EXCEPTION 'Unknown Explore source profile' USING ERRCODE='22023';
 END IF;
 RETURN source;
EXCEPTION WHEN character_not_in_repertoire OR untranslatable_character OR invalid_text_representation THEN
 RAISE EXCEPTION 'Invalid UTF-8 or JSON in Explore source package' USING ERRCODE='22023';
END $$;

-- Recognize the explicit opt-in carried by the existing versioned turn request. JSON strings carry exact UTF-8 bytes.
CREATE FUNCTION sophia.managed_explore_requested_source_evidence(p_instruction text)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
DECLARE parsed json; raw_evidence json; request jsonb; evidence jsonb;
BEGIN
 BEGIN
  parsed:=p_instruction::json;
 EXCEPTION WHEN invalid_text_representation THEN RETURN NULL;
 END;
 IF json_typeof(parsed) IS DISTINCT FROM 'object' THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM json_object_keys(parsed) k WHERE k='sourcePackageEvidence') THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM json_object_keys(parsed) k GROUP BY k HAVING count(*)>1) THEN RETURN 'null'::jsonb; END IF;
 raw_evidence:=parsed->'sourcePackageEvidence';
 IF json_typeof(raw_evidence) IS DISTINCT FROM 'object' THEN RETURN 'null'::jsonb; END IF;
 IF EXISTS(SELECT 1 FROM json_object_keys(raw_evidence) k GROUP BY k HAVING count(*)>1) THEN RETURN 'null'::jsonb; END IF;
 request:=parsed::jsonb;
 evidence:=request->'sourcePackageEvidence';
 IF request-ARRAY['request','sourcePackageEvidence']='{}'::jsonb
  AND jsonb_typeof(request->'request')='string' AND jsonb_typeof(evidence)='object'
  AND evidence-ARRAY['behaviorContract','testVectors']='{}'::jsonb
  AND NOT EXISTS(SELECT 1 FROM jsonb_each(evidence) e(k,v)
   WHERE jsonb_typeof(v) IS DISTINCT FROM 'string' OR octet_length(v#>>'{}')>24576
    OR jsonb_typeof((v#>>'{}')::jsonb) IS DISTINCT FROM 'object') THEN RETURN evidence; END IF;
 RETURN 'null'::jsonb;  -- The member opted in, but supplied an invalid evidence declaration.
EXCEPTION WHEN invalid_text_representation OR untranslatable_character OR numeric_value_out_of_range THEN
 RETURN 'null'::jsonb;
END $$;

-- Each declared document overrides its parent independently. Only an absent field may inherit.
CREATE FUNCTION sophia.managed_explore_expected_source_evidence(p_name text,p_requested jsonb,p_parent jsonb)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN p_requested IS NOT NULL AND jsonb_typeof(p_requested)<>'object' THEN NULL
  WHEN p_requested ? p_name THEN p_requested->p_name
  ELSE p_parent->p_name END
$$;

-- Keep a single settlement transaction for old and packaged outputs. Legacy callers keep their original signature.
CREATE FUNCTION sophia.managed_explore_retain_output(p_project uuid,p_turn uuid,p_token uuid,p_output jsonb,
 p_bytes bytea,p_packaged boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE c sophia.managed_explore_dispatch_context; prior sophia.managed_explore_retention_receipts;
 fingerprint bytea; body text; denial text; revision bigint; version sophia.managed_explore_versions; result jsonb;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Worker role required' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_output) IS DISTINCT FROM 'object' OR octet_length(p_output::text)>262144
  OR coalesce(octet_length(p_bytes),0)>2097152 THEN
  RAISE EXCEPTION 'Invalid managed Explore output' USING ERRCODE='22023';
 END IF;
 fingerprint:=sha256(convert_to(jsonb_build_array(p_token,p_output,encode(sha256(p_bytes),'hex'))::text,'UTF8'));
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO prior FROM sophia.managed_explore_retention_receipts WHERE project_id=p_project AND turn_id=p_turn;
 IF FOUND THEN
  IF p_token IS NOT NULL AND prior.replay_sha256=fingerprint THEN RETURN prior.result; END IF;
  RAISE EXCEPTION 'Stale managed Explore output replay' USING ERRCODE='40001';
 END IF;

 c:=sophia.managed_explore_dispatch_lock(p_project,p_turn,p_token);
 PERFORM sophia.managed_explore_check_retention_identity(c,p_output);
 IF (c.t).kind='directions' THEN
  IF p_bytes IS NOT NULL OR p_output-ARRAY['kind','providerSessionId','submissionId','payloadSha256','previousRootId',
    'rootId','environmentId','directions']<>'{}'::jsonb
   OR NOT sophia.managed_explore_direction_pair(p_output->'directions') THEN
   RAISE EXCEPTION 'Invalid managed Explore direction pair' USING ERRCODE='22023';
  END IF;
 ELSE
  body:=sophia.managed_explore_prototype_body(p_output,p_bytes);
 END IF;

 denial:=sophia.managed_explore_retention_denial(c);
 IF denial IS NULL AND (c.t).kind='directions' THEN
  revision:=(c.s).revision+1;
  INSERT INTO sophia.managed_explore_directions(project_id,session_id,id,revision,position,candidate)
  SELECT p_project,(c.s).id,gen_random_uuid(),revision,position,card
  FROM jsonb_array_elements(p_output->'directions') WITH ORDINALITY d(card,position);
  UPDATE sophia.managed_explore_sessions SET selected_direction_id=NULL WHERE project_id=p_project AND id=(c.s).id;
 ELSIF denial IS NULL THEN
  IF NOT p_packaged AND (sophia.managed_explore_requested_source_evidence((c.t).instruction) IS NOT NULL
   OR EXISTS(SELECT 1 FROM sophia.managed_explore_source_packages p
   WHERE (p.project_id,p.session_id,p.version_id)=(p_project,(c.s).id,(c.t).parent_version_id))) THEN
   RAISE EXCEPTION 'This Explore output must retain its authored source' USING ERRCODE='22023';
  END IF;
  version:=sophia.managed_explore_keep_prototype(c,p_output,body);
 END IF;
 IF (c.o).lease_until<=clock_timestamp() THEN
  RAISE EXCEPTION 'Managed Explore lease lost' USING ERRCODE='40001';
 END IF;
 result:=CASE WHEN denial IS NULL THEN jsonb_build_object('kind','completed')
  ELSE jsonb_build_object('kind','denied','reason',denial) END;
 INSERT INTO sophia.managed_explore_retention_receipts(project_id,session_id,turn_id,replay_sha256,result,
  direction_revision,version_id,provider_artifact_id,provider_artifact_request_id,provider_artifact_path,byte_length,byte_sha256)
 VALUES(p_project,(c.s).id,p_turn,fingerprint,result,revision,version.id,
  CASE WHEN version.id IS NOT NULL THEN p_output->>'artifactId' END,
  CASE WHEN version.id IS NOT NULL THEN p_output->>'artifactRequestId' END,
  CASE WHEN version.id IS NOT NULL THEN p_output->>'path' END,
  CASE WHEN version.id IS NOT NULL THEN octet_length(p_bytes) END,version.entry_sha256);
 PERFORM sophia.finish_managed_explore_dispatch(c,CASE WHEN denial IS NULL THEN 'completed' ELSE 'failed' END,NULL,denial);
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION sophia.retain_managed_explore_output(p_project uuid,p_turn uuid,p_token uuid,
 p_output jsonb,p_bytes bytea)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.managed_explore_retain_output(p_project,p_turn,p_token,p_output,p_bytes,false)
$$;

CREATE FUNCTION sophia.retain_managed_explore_source_package(p_project uuid,p_turn uuid,p_token uuid,p_output jsonb,
 p_entry bytea,p_package jsonb,p_source bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE fingerprint bytea; prior sophia.managed_explore_retention_receipts; result jsonb;
 v sophia.managed_explore_versions; s sophia.managed_explore_sessions; d sophia.managed_explore_dispatch_sessions;
 authored text; behavior text; vectors text; manifest jsonb; files jsonb; f record;
 parent_evidence jsonb; requested jsonb; instruction text; input_sha256 text;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Worker role required' USING ERRCODE='42501'; END IF;
 IF p_output->>'kind' IS DISTINCT FROM 'prototype' OR p_package IS NULL OR octet_length(p_package::text)>262144 THEN
  RAISE EXCEPTION 'Invalid Explore source package' USING ERRCODE='22023';
 END IF;
 authored:=sophia.managed_explore_package_source(p_output,p_entry,p_package,p_source);
 fingerprint:=sha256(convert_to(jsonb_build_array(p_package,encode(sha256(p_source),'hex'))::text,'UTF8'));
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO prior FROM sophia.managed_explore_retention_receipts WHERE project_id=p_project AND turn_id=p_turn;
 IF FOUND THEN
  IF prior.source_package_replay_sha256 IS DISTINCT FROM fingerprint THEN
   RAISE EXCEPTION 'Stale Explore source package replay' USING ERRCODE='40001';
  END IF;
  RETURN sophia.managed_explore_retain_output(p_project,p_turn,p_token,p_output,p_entry,true);
 END IF;

 result:=sophia.managed_explore_retain_output(p_project,p_turn,p_token,p_output,p_entry,true);
 UPDATE sophia.managed_explore_retention_receipts SET source_package_replay_sha256=fingerprint
 WHERE project_id=p_project AND turn_id=p_turn RETURNING * INTO STRICT prior;
 IF prior.version_id IS NULL THEN RETURN result; END IF;
 SELECT * INTO STRICT v FROM sophia.managed_explore_versions
 WHERE (project_id,session_id,id)=(p_project,prior.session_id,prior.version_id);
 SELECT * INTO STRICT s FROM sophia.managed_explore_sessions WHERE (project_id,id)=(p_project,v.session_id);
 SELECT * INTO STRICT d FROM sophia.managed_explore_dispatch_sessions WHERE (project_id,session_id)=(p_project,v.session_id);

 behavior:=p_package->>'behaviorContract';
 vectors:=p_package->>'testVectors';
 SELECT t.instruction,x.payload_sha256 INTO STRICT instruction,input_sha256 FROM sophia.managed_explore_turns t
 JOIN sophia.managed_explore_dispatch_turns x ON (x.project_id,x.turn_id)=(t.project_id,t.id)
 WHERE (t.project_id,t.id)=(p_project,p_turn);
 -- The retention fence has already verified the parent package and locked its member sources.
 SELECT jsonb_object_agg(CASE member.role WHEN 'behavior' THEN 'behaviorContract' ELSE 'testVectors' END,b.body)
 INTO parent_evidence FROM sophia.managed_explore_source_package_files member
 JOIN sophia.managed_explore_entry_bodies b ON (b.project_id,b.source_id)=(member.project_id,member.source_id)
 WHERE (member.project_id,member.session_id,member.version_id)=(p_project,v.session_id,v.parent_version_id)
  AND member.role IN ('behavior','vectors');
 requested:=sophia.managed_explore_requested_source_evidence(instruction);
 IF sophia.managed_explore_expected_source_evidence('behaviorContract',requested,parent_evidence) IS DISTINCT FROM to_jsonb(behavior)
  OR sophia.managed_explore_expected_source_evidence('testVectors',requested,parent_evidence) IS DISTINCT FROM to_jsonb(vectors) THEN
  RAISE EXCEPTION 'Explore behavior evidence does not match the founder request or the retained parent' USING ERRCODE='22023';
 END IF;
 files:=jsonb_build_object(
  'source',sophia.managed_explore_package_file(gen_random_uuid(),
   CASE p_package->>'profile' WHEN 'standalone-html-v1' THEN 'source.html' ELSE 'source.json' END,
   CASE p_package->>'profile' WHEN 'standalone-html-v1' THEN 'text/html' ELSE 'application/json' END,authored),
  'export',v.manifest->'files'->0,
  'behavior',sophia.managed_explore_package_file(gen_random_uuid(),'behavior-contract.json','application/json',behavior),
  'vectors',sophia.managed_explore_package_file(gen_random_uuid(),'test-vectors.json','application/json',vectors));
 manifest:=jsonb_build_object('format','sophia.prototype-source.v1','profile',p_package->'profile','projectId',p_project,
  'sessionId',v.session_id,'versionId',v.id,'parentVersionId',v.parent_version_id,'directionId',v.direction_id,'previewManifestSha256',v.manifest_sha256,
  'files',files,'componentIds',p_package->'componentIds','producer',jsonb_build_object(
   'adapter','sophia.managed-explore.openai-agents.v1','runId',p_turn,'inputSha256',input_sha256,'routeId',d.route_id,
   'grantId',s.grant_id,'credentialGeneration',d.credential_generation::text,'model',d.model));
 INSERT INTO sophia.managed_explore_source_packages
 VALUES(p_project,v.session_id,v.id,p_turn,manifest,encode(sha256(convert_to(sophia.managed_explore_canonical_json(manifest),'UTF8')),'hex'),
  p_package->>'sourceArtifactId',p_package->>'sourceRequestId');

 FOR f IN SELECT role,file,(file->>'sourceId')::uuid AS id,body FROM (VALUES
  ('source',files->'source',authored),('behavior',files->'behavior',behavior),('vectors',files->'vectors',vectors)) a(role,file,body)
 LOOP
  INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state)
  VALUES(p_project,f.id,s.founder_id,'private',f.file->>'sha256',f.file->>'mime',
   'inline/'||p_project||'/'||f.id,(f.file->>'bytes')::bigint,true,'ready');
  INSERT INTO sophia.managed_explore_entry_bodies VALUES(p_project,f.id,f.body);
  INSERT INTO sophia.managed_explore_source_package_files VALUES(p_project,v.session_id,v.id,f.role,f.id);
  INSERT INTO sophia.source_dependencies(project_id,source_id,derived_source_id) VALUES(p_project,f.id,v.entry_source_id);
 END LOOP;
 UPDATE sophia.managed_explore_versions SET component_ids=ARRAY(SELECT jsonb_array_elements_text(p_package->'componentIds'))
 WHERE (project_id,session_id,id)=(p_project,v.session_id,v.id);
 RETURN result;
END $$;

CREATE FUNCTION sophia.managed_explore_verified_package_files(p sophia.managed_explore_source_packages,p_actor uuid)
RETURNS TABLE(source_id uuid,role text,body text) LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT f.source_id,f.role,b.body FROM sophia.managed_explore_source_package_files f
 JOIN sophia.source_objects s ON (s.project_id,s.id)=(f.project_id,f.source_id)
 JOIN sophia.managed_explore_entry_bodies b ON (b.project_id,b.source_id)=(f.project_id,f.source_id)
 WHERE (f.project_id,f.session_id,f.version_id)=(p.project_id,p.session_id,p.version_id)
  AND s.owner_id=p_actor AND s.scope='private' AND s.eligible AND s.state='ready'
  AND s.storage_key='inline/'||s.project_id||'/'||s.id
  AND s.sha256=p.manifest->'files'->f.role->>'sha256' AND s.byte_length=octet_length(convert_to(b.body,'UTF8'))
  AND s.mime=p.manifest->'files'->f.role->>'mime'
  AND p.manifest->'files'->f.role=sophia.managed_explore_package_file(f.source_id,
   p.manifest->'files'->f.role->>'path',s.mime,b.body)
$$;

CREATE FUNCTION sophia.managed_explore_verified_package(v sophia.managed_explore_versions,p_actor uuid)
RETURNS SETOF sophia.managed_explore_source_packages LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT p.* FROM sophia.managed_explore_source_packages p
 WHERE (p.project_id,p.session_id,p.version_id)=(v.project_id,v.session_id,v.id)
  AND p.manifest->>'format'='sophia.prototype-source.v1'
  AND p.manifest->'projectId'=to_jsonb(v.project_id) AND p.manifest->'sessionId'=to_jsonb(v.session_id)
  AND p.manifest->'versionId'=to_jsonb(v.id) AND p.manifest->'directionId'=to_jsonb(v.direction_id)
  AND p.manifest->'parentVersionId'=coalesce(to_jsonb(v.parent_version_id),'null'::jsonb)
  AND p.manifest->'producer'->'runId'=to_jsonb(p.turn_id)
  AND p.manifest->>'previewManifestSha256'=v.manifest_sha256
  AND p.manifest->'files'->'export'=v.manifest->'files'->0
  AND p.manifest->'componentIds'=to_jsonb(v.component_ids)
  AND p.manifest_sha256=encode(sha256(convert_to(sophia.managed_explore_canonical_json(p.manifest),'UTF8')),'hex')
  AND EXISTS(SELECT 1 FROM sophia.managed_explore_version_entry(v,p_actor) e WHERE e.body IS NOT NULL)
  AND (SELECT count(*) FROM sophia.managed_explore_verified_package_files(p,p_actor))=3
$$;

-- Reuse the existing payload and retention fences for both legacy and declared source parents.
CREATE OR REPLACE FUNCTION sophia.managed_explore_provider_input(c sophia.managed_explore_dispatch_context,
 OUT payload text, OUT denial text)
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE
 detail jsonb;
 selected sophia.managed_explore_directions;
 parent sophia.managed_explore_versions;
 parent_body text;
 parent_package sophia.managed_explore_source_packages;
 package_input jsonb;
 requested jsonb;
 behavior jsonb; vectors jsonb;
BEGIN
 IF (c.t).kind='text' AND (c.t).sequence=1 THEN
  payload:=(c.t).instruction;
  RETURN;
 END IF;

 IF (c.t).kind IN ('prototype','revision') THEN
  SELECT d.* INTO selected FROM sophia.managed_explore_directions d
  WHERE d.project_id=(c.t).project_id AND d.session_id=(c.t).session_id AND d.id=(c.t).direction_id
   AND d.id=(c.s).selected_direction_id AND d.revision=(
    SELECT max(active.revision) FROM sophia.managed_explore_directions active
    WHERE active.project_id=d.project_id AND active.session_id=d.session_id
   );
  IF NOT FOUND THEN denial:='direction_unavailable'; RETURN; END IF;
 END IF;

 IF (c.t).kind='revision' THEN
  SELECT v.* INTO parent FROM sophia.managed_explore_versions v
  WHERE v.project_id=(c.t).project_id AND v.session_id=(c.t).session_id
   AND v.id=(c.t).parent_version_id AND v.direction_id=selected.id;
  IF NOT FOUND THEN denial:='parent_unavailable'; RETURN; END IF;
  SELECT original.body INTO parent_body FROM sophia.managed_explore_version_entry(parent,(c.s).founder_id) original;
  IF parent_body IS NULL THEN denial:='parent_unavailable'; RETURN; END IF;
  IF EXISTS(SELECT 1 FROM sophia.managed_explore_source_packages p
   WHERE (p.project_id,p.session_id,p.version_id)=(parent.project_id,parent.session_id,parent.id)) THEN
   SELECT * INTO parent_package FROM sophia.managed_explore_verified_package(parent,(c.s).founder_id);
   IF NOT FOUND THEN denial:='parent_unavailable'; RETURN; END IF;
   SELECT jsonb_build_object('profile',parent_package.manifest->'profile','manifestSha256',parent_package.manifest_sha256,
    'componentIds',parent_package.manifest->'componentIds','sourceSha256',parent_package.manifest->'files'->'source'->'sha256',
    'text',max(f.body) FILTER(WHERE f.role='source'),'behaviorContract',max(f.body) FILTER(WHERE f.role='behavior'),
    'testVectors',max(f.body) FILTER(WHERE f.role='vectors')) INTO package_input
   FROM sophia.managed_explore_verified_package_files(parent_package,(c.s).founder_id) f;
  END IF;
 END IF;

 detail:=jsonb_build_object('format','sophia.managed-explore.input.v1','operation',(c.t).kind,
  'brief',jsonb_build_object('text',(c.s).seed_text,'sha256',(c.s).seed_sha256),'request',(c.t).instruction);
 IF (c.t).kind IN ('prototype','revision') THEN
  detail:=detail||jsonb_build_object('direction',selected.candidate||jsonb_build_object('id',selected.id,'revision',selected.revision),
   'outputPath','/workspace/outputs/index.html');
 END IF;
 IF (c.t).kind='revision' THEN
  detail:=detail||jsonb_build_object('parent',jsonb_build_object('id',parent.id,'entrySha256',parent.entry_sha256,
   'html',parent_body),'componentId',(c.t).component_id);
  IF package_input IS NOT NULL THEN
   detail:=jsonb_set(detail,ARRAY['parent','sourcePackage'],package_input);
  END IF;
 END IF;

 IF (c.t).kind IN ('prototype','revision') THEN
  requested:=sophia.managed_explore_requested_source_evidence((c.t).instruction);
  IF requested IS NOT NULL OR package_input IS NOT NULL THEN
   behavior:=sophia.managed_explore_expected_source_evidence('behaviorContract',requested,package_input);
   vectors:=sophia.managed_explore_expected_source_evidence('testVectors',requested,package_input);
   IF behavior IS NULL OR vectors IS NULL THEN denial:='source_unavailable'; RETURN; END IF;
   detail:=detail||jsonb_build_object('sourcePackageEvidence',jsonb_build_object('behaviorContract',behavior,'testVectors',vectors));
  END IF;
 END IF;
 payload:=detail::text;
 -- Same byte limit as the HTTP provider input bound. Never truncate approved parent source or possible-send bytes.
 IF octet_length(payload)>1048576 THEN payload:=NULL; denial:='input_too_large'; END IF;
END $$;

CREATE OR REPLACE FUNCTION sophia.managed_explore_retention_denial(c sophia.managed_explore_dispatch_context)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE parent sophia.managed_explore_versions;
BEGIN
 PERFORM 1 FROM sophia.projects WHERE id=(c.s).project_id AND archived_at IS NULL;
 IF NOT FOUND THEN RETURN 'project_unavailable'; END IF;
 PERFORM 1 FROM sophia.project_members WHERE project_id=(c.s).project_id AND actor_id=(c.s).founder_id
  AND (c.t).actor_id=(c.s).founder_id AND active AND role IN ('admin','editor')
  AND revision=(c.s).member_revision FOR SHARE;
 IF NOT FOUND THEN RETURN 'membership_changed'; END IF;
 PERFORM 1 FROM sophia.source_objects WHERE project_id=(c.s).project_id AND id=(c.s).seed_source_id
  AND eligible AND state='ready' AND scope='project' AND sha256=(c.s).seed_sha256 FOR SHARE;
 IF NOT FOUND THEN RETURN 'source_unavailable'; END IF;
 PERFORM 1 FROM sophia.managed_explore_seed((c.s).project_id,(c.s).founder_id,(c.s).seed_entry_id) seed
  WHERE seed.source_id=(c.s).seed_source_id AND seed.revision=(c.s).seed_revision AND seed.sha256=(c.s).seed_sha256;
 IF NOT FOUND THEN RETURN 'source_unavailable'; END IF;
 IF (c.t).direction_id IS NOT NULL THEN
  PERFORM 1 FROM sophia.managed_explore_directions d WHERE d.project_id=(c.s).project_id AND d.session_id=(c.s).id
   AND d.id=(c.t).direction_id AND d.id=(c.s).selected_direction_id
   AND d.revision=(SELECT max(revision) FROM sophia.managed_explore_directions
    WHERE project_id=(c.s).project_id AND session_id=(c.s).id);
  IF NOT FOUND THEN RETURN 'direction_unavailable'; END IF;
 END IF;
 IF (c.t).parent_version_id IS NOT NULL THEN
  SELECT * INTO parent FROM sophia.managed_explore_versions WHERE project_id=(c.s).project_id
   AND session_id=(c.s).id AND id=(c.t).parent_version_id AND direction_id=(c.t).direction_id;
  PERFORM 1 FROM sophia.source_objects WHERE project_id=(c.s).project_id AND id=parent.entry_source_id
   AND eligible AND state='ready' AND scope='private' AND sha256=parent.entry_sha256 FOR SHARE;
  IF NOT FOUND THEN RETURN 'parent_unavailable'; END IF;
  PERFORM 1 FROM sophia.managed_explore_version_entry(parent,(c.s).founder_id);
  IF NOT FOUND OR ((c.t).component_id IS NOT NULL AND NOT (c.t).component_id=ANY(parent.component_ids)) THEN
   RETURN 'parent_unavailable';
  END IF;
  IF EXISTS(SELECT 1 FROM sophia.managed_explore_source_packages p
   WHERE (p.project_id,p.session_id,p.version_id)=(parent.project_id,parent.session_id,parent.id)) THEN
   PERFORM 1 FROM sophia.managed_explore_source_package_files f
   JOIN sophia.source_objects o ON (o.project_id,o.id)=(f.project_id,f.source_id)
   WHERE (f.project_id,f.session_id,f.version_id)=(parent.project_id,parent.session_id,parent.id)
   ORDER BY o.id FOR SHARE OF o;
   PERFORM 1 FROM sophia.managed_explore_verified_package(parent,(c.s).founder_id);
   IF NOT FOUND THEN RETURN 'parent_unavailable'; END IF;
  END IF;
 END IF;
 RETURN NULL;
END $$;

-- Return the checked package, or an exact member-scoped UTF-8 file. JSON transport keeps authored HTML inert.
CREATE FUNCTION sophia.read_managed_explore_source_package(p_project uuid,p_session uuid,p_version uuid,p_file uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; v sophia.managed_explore_versions; p sophia.managed_explore_source_packages;
 file jsonb; body text;
BEGIN
 s:=sophia.managed_explore_owned_session(p_project,p_session);
 SELECT * INTO v FROM sophia.managed_explore_versions
 WHERE s.id IS NOT NULL AND (project_id,session_id,id)=(p_project,p_session,p_version);
 SELECT * INTO p FROM sophia.managed_explore_verified_package(v,s.founder_id);
 IF p.version_id IS NULL THEN RETURN NULL; END IF;
 IF p_file IS NULL THEN RETURN jsonb_build_object('manifest',p.manifest,'sha256',p.manifest_sha256); END IF;
 IF p_file=v.entry_source_id THEN
  file:=p.manifest->'files'->'export';
  SELECT e.body INTO body FROM sophia.managed_explore_version_entry(v,s.founder_id) e;
 ELSE
  SELECT p.manifest->'files'->f.role,f.body INTO file,body FROM sophia.managed_explore_verified_package_files(p,s.founder_id) f
  WHERE f.source_id=p_file;
 END IF;
 IF body IS NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('file',file,'text',body);
END $$;

REVOKE ALL ON FUNCTION sophia.managed_explore_canonical_json(jsonb),
 sophia.managed_explore_package_file(uuid,text,text,text),
 sophia.managed_explore_package_source(jsonb,bytea,jsonb,bytea),
 sophia.retain_managed_explore_source_package(uuid,uuid,uuid,jsonb,bytea,jsonb,bytea),
 sophia.managed_explore_retain_output(uuid,uuid,uuid,jsonb,bytea,boolean),
 sophia.managed_explore_requested_source_evidence(text),
 sophia.managed_explore_expected_source_evidence(text,jsonb,jsonb),
 sophia.managed_explore_verified_package_files(sophia.managed_explore_source_packages,uuid),
 sophia.managed_explore_verified_package(sophia.managed_explore_versions,uuid),
 sophia.read_managed_explore_source_package(uuid,uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.retain_managed_explore_source_package(uuid,uuid,uuid,jsonb,bytea,jsonb,bytea) TO sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.read_managed_explore_source_package(uuid,uuid,uuid,uuid) TO sophia_api;

COMMIT;
