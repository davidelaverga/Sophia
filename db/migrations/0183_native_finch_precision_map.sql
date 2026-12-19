-- A100: retain the two Finch property spans at checked native B2 publication.
BEGIN;

CREATE TABLE sophia.managed_explore_precision_maps (
 project_id uuid NOT NULL,
 session_id uuid NOT NULL,
 version_id uuid NOT NULL,
 binding jsonb NOT NULL,
 mapping jsonb NOT NULL,
 mapping_sha256 text NOT NULL CHECK(mapping_sha256 ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY(project_id,session_id,version_id),
 FOREIGN KEY(project_id,session_id,version_id)
  REFERENCES sophia.native_interactive_results(project_id,session_id,version_id)
);
ALTER TABLE sophia.managed_explore_precision_maps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.managed_explore_precision_maps FROM PUBLIC,sophia_api,sophia_worker;
CREATE TRIGGER managed_explore_precision_map_immutable BEFORE UPDATE OR DELETE ON sophia.managed_explore_precision_maps
 FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_result();

CREATE FUNCTION sophia.managed_explore_precision_binding(v sophia.managed_explore_versions,p sophia.managed_explore_source_packages)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('projectId',v.project_id,'sessionId',v.session_id,'versionId',v.id,
  'entrySha256',v.entry_sha256,'manifestSha256',v.manifest_sha256,'packageSha256',p.manifest_sha256,
  'behaviorSha256',p.manifest->'files'->'behavior'->>'sha256','vectorsSha256',p.manifest->'files'->'vectors'->>'sha256')
$$;

-- Parsers give the trusted API zero-based UTF-8 ranges. Check the original raw bytes at each fence.
CREATE FUNCTION sophia.managed_explore_finch_span(p_entry bytea,p_span jsonb)
RETURNS bytea LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog,sophia AS $$
DECLARE first_byte integer; end_byte integer; raw bytea;
BEGIN
 IF jsonb_typeof(p_span) IS DISTINCT FROM 'object' OR p_span-ARRAY['start','end','sha256']<>'{}'::jsonb
  OR NOT coalesce(jsonb_typeof(p_span->'start')='number' AND jsonb_typeof(p_span->'end')='number'
   AND p_span->>'start' ~ '^(0|[1-9][0-9]{0,4})$' AND p_span->>'end' ~ '^[1-9][0-9]{0,4}$',false) THEN
  RETURN NULL;
 END IF;
 first_byte:=(p_span->>'start')::integer;
 end_byte:=(p_span->>'end')::integer;
 IF end_byte<=first_byte OR end_byte>octet_length(p_entry) THEN RETURN NULL; END IF;
 raw:=substring(p_entry FROM first_byte+1 FOR end_byte-first_byte);
 IF encode(sha256(raw),'hex') IS DISTINCT FROM p_span->>'sha256' THEN RETURN NULL; END IF;
 RETURN raw;
END $$;

CREATE FUNCTION sophia.managed_explore_finch_before(p_entry bytea,p_mapping jsonb)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE STRICT SET search_path=pg_catalog,sophia AS $$
DECLARE text_span jsonb:=p_mapping->'properties'->'text'; spacing_span jsonb:=p_mapping->'properties'->'spacingPx';
 label_text text; spacing text;
BEGIN
 IF octet_length(p_entry)>65536 OR octet_length(p_mapping::text)>2048 OR jsonb_typeof(p_mapping) IS DISTINCT FROM 'object'
  OR p_mapping-ARRAY['properties','script','before'] IS DISTINCT FROM
   '{"componentId":"explanation_label","ownerComponentId":"vessel_response","controlId":"explanation","mappingRevision":"finch-explanation-label.v1"}'::jsonb
  OR jsonb_typeof(p_mapping->'properties') IS DISTINCT FROM 'object'
  OR (p_mapping->'properties')-ARRAY['text','spacingPx']<>'{}'::jsonb
  OR p_mapping->'script'->>'sha256' IS DISTINCT FROM '9d079cb27dc89fdd4ce43877996ef826d09396fafeb5ea31bc4d54d2c88ca38b'
  OR sophia.managed_explore_finch_span(p_entry,p_mapping->'script') IS NULL THEN RETURN NULL; END IF;

 label_text:=convert_from(sophia.managed_explore_finch_span(p_entry,text_span),'UTF8');
 spacing:=convert_from(sophia.managed_explore_finch_span(p_entry,spacing_span),'UTF8');
 IF NOT coalesce(length(label_text) BETWEEN 1 AND 120 AND label_text !~ '[[:cntrl:]]'
  AND label_text ~ '[^[:space:]]' AND spacing ~ '^([0-9]|[1-5][0-9]|6[0-4])$',false) THEN RETURN NULL; END IF;
 IF (spacing_span->>'end')::integer>(text_span->>'start')::integer
  OR (text_span->>'end')::integer>(p_mapping->'script'->>'start')::integer THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('text',label_text,'spacingPx',spacing::integer);
EXCEPTION WHEN character_not_in_repertoire THEN RETURN NULL;
END $$;

-- The additional argument is supplied by the checked API, outside the producer request and replay fingerprint.
-- Acquire the same project/lease fence before recording whether this is a fresh publication.
CREATE FUNCTION sophia.runtime_native_interactive_revision_result(p_token bytea,p_unit text,p_bridge text,p jsonb,
 p_source bytea,p_entry bytea,p_mapping jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE rt sophia.runtime_instances:=sophia.runtime_lease(p_token,p_unit,p_bridge);
 prior boolean; receipt jsonb; v sophia.managed_explore_versions; pack sophia.managed_explore_source_packages;
 binding jsonb; before_values jsonb; mapping jsonb;
BEGIN
 SELECT EXISTS(SELECT 1 FROM sophia.native_interactive_results
  WHERE (project_id,run_id)=(rt.project_id,sophia.uuid_or_null(p->>'runId'))) INTO prior;
 receipt:=sophia.retain_native_interactive_result(p_token,p_unit,p_bridge,p,p_source,p_entry,true);
 IF prior OR p_mapping IS NULL THEN RETURN receipt; END IF;

 SELECT * INTO STRICT v FROM sophia.managed_explore_versions WHERE (project_id,session_id,id)=
  (rt.project_id,(receipt->'result'->>'sessionId')::uuid,(receipt->'result'->>'versionId')::uuid);
 SELECT * INTO STRICT pack FROM sophia.managed_explore_source_packages
 WHERE (project_id,session_id,version_id)=(v.project_id,v.session_id,v.id);
 before_values:=sophia.managed_explore_finch_before(p_entry,p_mapping);
 IF v.number IS DISTINCT FROM 2 OR pack.manifest->>'format' IS DISTINCT FROM 'sophia.prototype-source.native.v2'
  OR pack.manifest->>'profile' IS DISTINCT FROM 'standalone-html-v1' OR p_source<>p_entry
  OR NOT ARRAY['explanation_label','vessel_response'] <@ v.component_ids
  OR before_values IS NULL THEN
  RAISE EXCEPTION 'Invalid native Finch precision mapping' USING ERRCODE='22023';
 END IF;
 binding:=sophia.managed_explore_precision_binding(v,pack);
 mapping:=p_mapping||jsonb_build_object('before',before_values);
 INSERT INTO sophia.managed_explore_precision_maps(project_id,session_id,version_id,binding,mapping,mapping_sha256)
 VALUES(v.project_id,v.session_id,v.id,binding,mapping,
  encode(sha256(convert_to(sophia.managed_explore_canonical_json(jsonb_build_array(binding,mapping)),'UTF8')),'hex'));
 RETURN receipt;
END $$;

CREATE FUNCTION sophia.managed_explore_precision_map(v sophia.managed_explore_versions,p sophia.managed_explore_source_packages)
RETURNS sophia.managed_explore_precision_maps LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT m.* FROM sophia.managed_explore_precision_maps m
 WHERE (m.project_id,m.session_id,m.version_id)=(v.project_id,v.session_id,v.id)
  AND m.binding=sophia.managed_explore_precision_binding(v,p)
  AND m.mapping_sha256=encode(sha256(convert_to(
   sophia.managed_explore_canonical_json(jsonb_build_array(m.binding,m.mapping)),'UTF8')),'hex')
$$;

CREATE OR REPLACE FUNCTION sophia.managed_explore_precision_base(v sophia.managed_explore_versions,p_actor uuid)
RETURNS sophia.managed_explore_source_packages LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE p sophia.managed_explore_source_packages; published boolean;
BEGIN
 IF v.number IS DISTINCT FROM 2 THEN RETURN NULL; END IF;
 SELECT EXISTS(SELECT 1 FROM sophia.managed_explore_precision_maps
  WHERE (project_id,session_id,version_id)=(v.project_id,v.session_id,v.id)) INTO published;
 -- A98 fixture versions retained before this writer keep their original address and idempotent saves.
 IF NOT published AND v.entry_sha256 IS DISTINCT FROM
  'e77eb460dc1e132cb48541227f95d477a2849f7ecd76eaa3b9e66a30d4b55016' THEN RETURN NULL; END IF;
 SELECT * INTO p FROM sophia.managed_explore_verified_package(v,p_actor)
 WHERE manifest->>'format'='sophia.prototype-source.native.v2'
  AND manifest->>'profile'='standalone-html-v1'
  AND manifest->'files'->'source'->>'sha256'=v.entry_sha256
  AND manifest->'files'->'behavior'->>'sha256'='1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506'
  AND manifest->'files'->'vectors'->>'sha256'='2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86';
 IF published AND (sophia.managed_explore_precision_map(v,p)).version_id IS NULL THEN RETURN NULL; END IF;
 RETURN p;
END $$;

CREATE OR REPLACE FUNCTION sophia.managed_explore_precision_address(v sophia.managed_explore_versions,p sophia.managed_explore_source_packages)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_strip_nulls(jsonb_build_object('versionId',v.id,'entrySha256',v.entry_sha256,'manifestSha256',v.manifest_sha256,
  'packageSha256',p.manifest_sha256,'componentId','explanation_label','mappingRevision','finch-explanation-label.v1',
  'mappingSha256',(sophia.managed_explore_precision_map(v,p)).mapping_sha256))
$$;

CREATE OR REPLACE FUNCTION sophia.read_managed_explore_precision(p_project uuid,p_session uuid,p_version uuid,
 p_edit jsonb,p_require_head boolean)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; v sophia.managed_explore_versions; pack sophia.managed_explore_source_packages;
 address jsonb; before_values jsonb; draft jsonb; new_text text; new_spacing text; html text; behavior text; vectors text;
 mapping jsonb; source_bytes bytea; property_span jsonb;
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
 mapping:=(sophia.managed_explore_precision_map(v,pack)).mapping;
 -- The old full-entry gate above is the only path with no published map. These are its exact UTF-8 spans.
 IF mapping IS NULL THEN
  mapping:='{"componentId":"explanation_label","ownerComponentId":"vessel_response","controlId":"explanation",
   "mappingRevision":"finch-explanation-label.v1","properties":{
    "text":{"start":1023,"end":1041,"sha256":"42beebd4f8a87de9d1a01ab47460393278251a3e9b07392e63368e66818d7e76"},
    "spacingPx":{"start":365,"end":367,"sha256":"c2356069e9d1e79ca924378153cfbbfb4d4416b1f99d41a2940bfdb66c5319db"}},
   "script":{"start":1363,"end":2374,"sha256":"9d079cb27dc89fdd4ce43877996ef826d09396fafeb5ea31bc4d54d2c88ca38b"}}'::jsonb;
 END IF;
 SELECT max(body) FILTER (WHERE role='source'),max(body) FILTER (WHERE role='behavior'),
  max(body) FILTER (WHERE role='vectors') INTO html,behavior,vectors
 FROM sophia.managed_explore_verified_package_files(pack,s.founder_id);
 source_bytes:=convert_to(html,'UTF8');
 before_values:=sophia.managed_explore_finch_before(source_bytes,mapping);
 IF before_values IS NULL OR (address ? 'mappingSha256' AND mapping->'before' IS DISTINCT FROM before_values) THEN
  RAISE EXCEPTION 'Editable Explore component not found' USING ERRCODE='22023';
 END IF;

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

 -- Splice changed values only, from the later authored range back to the earlier one.
 IF new_text IS DISTINCT FROM before_values->>'text' THEN
  property_span:=mapping->'properties'->'text';
  source_bytes:=overlay(source_bytes PLACING convert_to(replace(replace(replace(new_text,'&','&amp;'),'<','&lt;'),'>','&gt;'),'UTF8')
   FROM (property_span->>'start')::integer+1 FOR (property_span->>'end')::integer-(property_span->>'start')::integer);
 END IF;
 IF new_spacing IS DISTINCT FROM before_values->>'spacingPx' THEN
  property_span:=mapping->'properties'->'spacingPx';
  source_bytes:=overlay(source_bytes PLACING convert_to(new_spacing,'UTF8')
   FROM (property_span->>'start')::integer+1 FOR (property_span->>'end')::integer-(property_span->>'start')::integer);
 END IF;
 RETURN draft||jsonb_build_object('after',p_edit->'after','entrySha256',encode(sha256(source_bytes),'hex'),
  'html',convert_from(source_bytes,'UTF8'),'componentIds',v.component_ids,'behaviorContract',behavior,'testVectors',vectors);
END $$;

REVOKE ALL ON FUNCTION sophia.managed_explore_precision_binding(sophia.managed_explore_versions,sophia.managed_explore_source_packages),
 sophia.managed_explore_finch_span(bytea,jsonb),sophia.managed_explore_finch_before(bytea,jsonb),
 sophia.managed_explore_precision_map(sophia.managed_explore_versions,sophia.managed_explore_source_packages),
 sophia.runtime_native_interactive_revision_result(bytea,text,text,jsonb,bytea,bytea,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.runtime_native_interactive_revision_result(bytea,text,text,jsonb,bytea,bytea,jsonb) TO sophia_api;
COMMIT;
