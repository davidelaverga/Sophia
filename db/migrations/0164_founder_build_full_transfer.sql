-- A84. New full-transfer receipts leave A68 export and A69/A82 review receipts intact.
BEGIN;

-- Git reserves HEAD even though it satisfies the checkout's allowed branch-name characters.
CREATE FUNCTION sophia.founder_build_named_branch(p_branch text)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
 SELECT p_branch<>'HEAD'
  AND p_branch COLLATE "C" ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$'
  AND p_branch !~ '(\.\.|//|/\.|\.lock(/|$)|[./]$)'
$$;

-- A case-insensitive checkout can resolve a differently spelled ref to the protected base.
CREATE FUNCTION sophia.founder_build_isolated_branch(p_branch text,p_base text)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.founder_build_named_branch(p_branch) AND sophia.founder_build_named_branch(p_base)
  AND branch<>base AND NOT starts_with(branch,base||'/') AND NOT starts_with(base,branch||'/')
 FROM (SELECT lower(p_branch COLLATE "C") AS branch,lower(p_base COLLATE "C") AS base) AS folded
$$;

CREATE TABLE sophia.founder_build_transfer_grants (
 project_id uuid NOT NULL,
 session_id uuid NOT NULL,
 approval_id uuid NOT NULL,
 grant_id uuid NOT NULL,
 source_package_sha256 text NOT NULL CHECK(source_package_sha256 ~ '^[a-f0-9]{64}$'),
 behavior_sha256 text NOT NULL CHECK(behavior_sha256 ~ '^[a-f0-9]{64}$'),
 test_vectors_sha256 text NOT NULL CHECK(test_vectors_sha256 ~ '^[a-f0-9]{64}$'),
 implementation_branch text NOT NULL CONSTRAINT founder_build_transfer_named_branch
  CHECK(sophia.founder_build_named_branch(implementation_branch)),
 run_local_tests boolean NOT NULL,
 enabled boolean NOT NULL DEFAULT false,
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(project_id,session_id,approval_id,grant_id),
 FOREIGN KEY(project_id,session_id,approval_id,grant_id) REFERENCES sophia.founder_build_grants(project_id,session_id,approval_id,id)
);

CREATE FUNCTION sophia.check_founder_build_transfer_branch()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE base text;
BEGIN
 SELECT default_branch INTO base FROM sophia.founder_build_grants
 WHERE (project_id,session_id,approval_id,id)=(NEW.project_id,NEW.session_id,NEW.approval_id,NEW.grant_id)
 FOR SHARE;
 IF FOUND AND sophia.founder_build_named_branch(NEW.implementation_branch)
  AND NOT sophia.founder_build_isolated_branch(NEW.implementation_branch,base) THEN
  RAISE EXCEPTION 'Build implementation branch conflicts with the approved base'
   USING ERRCODE='23514',CONSTRAINT='founder_build_transfer_branch_isolation';
 END IF;
 RETURN NEW;
END $$;

CREATE TRIGGER founder_build_transfer_branch_isolation
 BEFORE INSERT OR UPDATE OF project_id,session_id,approval_id,grant_id,implementation_branch
 ON sophia.founder_build_transfer_grants
 FOR EACH ROW EXECUTE FUNCTION sophia.check_founder_build_transfer_branch();

CREATE TABLE sophia.founder_build_transfers (
 project_id uuid NOT NULL,
 session_id uuid NOT NULL,
 approval_id uuid NOT NULL,
 export_id uuid NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 revision bigint NOT NULL CHECK(revision BETWEEN 4 AND 9007199254740991),
 manifest jsonb NOT NULL,
 manifest_sha256 text NOT NULL CHECK(manifest_sha256 ~ '^[a-f0-9]{64}$'),
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 byte_count integer NOT NULL CHECK(byte_count BETWEEN 1 AND 33554432),
 PRIMARY KEY(project_id,session_id,approval_id),
 UNIQUE(project_id,session_id,approval_id,export_id,id),
 FOREIGN KEY(project_id,session_id,approval_id,export_id) REFERENCES sophia.founder_build_exports(project_id,session_id,approval_id,id)
);

ALTER TABLE sophia.founder_build_returns ADD CONSTRAINT founder_build_return_export_key
 UNIQUE(project_id,session_id,approval_id,export_id,id);

CREATE TABLE sophia.founder_build_transfer_returns (
 project_id uuid NOT NULL,
 session_id uuid NOT NULL,
 approval_id uuid NOT NULL,
 export_id uuid NOT NULL,
 transfer_id uuid NOT NULL,
 return_id uuid NOT NULL,
 PRIMARY KEY(project_id,session_id,approval_id,return_id),
 FOREIGN KEY(project_id,session_id,approval_id,export_id,transfer_id)
  REFERENCES sophia.founder_build_transfers(project_id,session_id,approval_id,export_id,id),
 FOREIGN KEY(project_id,session_id,approval_id,export_id,return_id)
  REFERENCES sophia.founder_build_returns(project_id,session_id,approval_id,export_id,id)
);

ALTER TABLE sophia.founder_build_transfer_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.founder_build_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.founder_build_transfer_returns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.founder_build_transfer_grants,sophia.founder_build_transfers,sophia.founder_build_transfer_returns
 FROM PUBLIC,sophia_api,sophia_worker;

-- Both the compiled rendition and its authored inputs are checked inline by A83. There is no generic asset or
-- project-source pull here. The exact admitted Brief is the only project text that enters the transfer.
CREATE FUNCTION sophia.founder_build_transfer_material(c sophia.founder_build_scope,e sophia.founder_build_exports,
 p_transfer uuid,p_write boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE p sophia.managed_explore_source_packages; g sophia.founder_build_transfer_grants;
 selected sophia.managed_explore_directions; pair jsonb; directions jsonb; seed record; rendered text;
 body jsonb; files jsonb; brief text; boundary jsonb; requested_evidence jsonb;
BEGIN
 IF e.id IS NULL THEN RAISE EXCEPTION 'Build transfer export not found' USING ERRCODE='22023'; END IF;
 IF p_write THEN
  PERFORM 1 FROM sophia.founder_build_transfer_grants
  WHERE (project_id,session_id,approval_id,grant_id)=((c.s).project_id,(c.s).id,(c.a).id,(c.g).id) FOR SHARE;
  PERFORM 1 FROM sophia.source_objects s JOIN sophia.managed_explore_source_package_files f
   ON (s.project_id,s.id)=(f.project_id,f.source_id)
  WHERE (f.project_id,f.session_id,f.version_id)=((c.s).project_id,(c.s).id,(c.v).id)
  ORDER BY s.id FOR SHARE OF s;
 END IF;
 SELECT * INTO p FROM sophia.managed_explore_verified_package(c.v,(c.s).founder_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Eligible authored Build source package required' USING ERRCODE='40001'; END IF;
 SELECT * INTO g FROM sophia.founder_build_transfer_grants
 WHERE (project_id,session_id,approval_id,grant_id)=((c.s).project_id,(c.s).id,(c.a).id,(c.g).id)
  AND enabled AND expires_at>clock_timestamp() AND source_package_sha256=p.manifest_sha256
  AND sophia.founder_build_isolated_branch(implementation_branch,(c.g).default_branch);
 IF NOT FOUND THEN RAISE EXCEPTION 'Build transfer authority not found' USING ERRCODE='22023'; END IF;

 SELECT * INTO seed FROM sophia.managed_explore_seed((c.s).project_id,(c.s).founder_id,(c.s).seed_entry_id)
 AS saved WHERE (saved.revision,saved.source_id,saved.sha256,saved.body)
  =((c.s).seed_revision,(c.s).seed_source_id,(c.s).seed_sha256,(c.s).seed_text);
 IF NOT FOUND THEN RAISE EXCEPTION 'Build transfer Brief not found' USING ERRCODE='22023'; END IF;
 SELECT * INTO selected FROM sophia.managed_explore_directions
 WHERE (project_id,session_id,id)=((c.s).project_id,(c.s).id,(c.v).direction_id);
 SELECT jsonb_agg(d.candidate ORDER BY d.position),
  jsonb_agg(d.candidate||jsonb_build_object('id',d.id,'revision',d.revision) ORDER BY d.position)
 INTO pair,directions FROM sophia.managed_explore_directions d
 WHERE (d.project_id,d.session_id,d.revision)=((c.s).project_id,(c.s).id,selected.revision);
 IF NOT coalesce(sophia.managed_explore_direction_pair(pair),false) OR NOT EXISTS(
  SELECT 1 FROM sophia.managed_explore_retention_receipts r WHERE
   (r.project_id,r.session_id,r.direction_revision)=((c.s).project_id,(c.s).id,selected.revision)
   AND r.result->>'kind'='completed'
 ) THEN RAISE EXCEPTION 'Retained Build direction pair required' USING ERRCODE='40001'; END IF;

 SELECT entry.body INTO rendered FROM sophia.managed_explore_version_entry(c.v,(c.s).founder_id) entry;
 SELECT jsonb_object_agg(f.role,f.body) INTO body FROM sophia.managed_explore_verified_package_files(p,(c.s).founder_id) f;
 IF rendered IS NULL OR NOT coalesce(body ?& ARRAY['source','behavior','vectors'],false) THEN
  RAISE EXCEPTION 'Build transfer file not found' USING ERRCODE='22023'; END IF;
 IF g.behavior_sha256 IS DISTINCT FROM encode(sha256(convert_to(body->>'behavior','UTF8')),'hex')
  OR g.test_vectors_sha256 IS DISTINCT FROM encode(sha256(convert_to(body->>'vectors','UTF8')),'hex') THEN
  RAISE EXCEPTION 'Retained Build behavior or vectors differ from their transfer authority' USING ERRCODE='40001'; END IF;
 SELECT sophia.managed_explore_requested_source_evidence(t.instruction) INTO requested_evidence
 FROM sophia.managed_explore_turns t WHERE (t.project_id,t.session_id,t.id)=(p.project_id,p.session_id,p.turn_id);
 IF requested_evidence IS NOT NULL AND (jsonb_typeof(requested_evidence)<>'object'
  OR NOT jsonb_build_object('behaviorContract',body->'behavior','testVectors',body->'vectors') @> requested_evidence) THEN
  RAISE EXCEPTION 'Retained Build evidence differs from the explicit version request' USING ERRCODE='40001'; END IF;

 boundary:=jsonb_build_object('grantId',g.grant_id,'implementationBranch',g.implementation_branch,'writeScope','local_implementation_branch',
  'effects',CASE WHEN g.run_local_tests THEN '["edit_checkout","run_local_tests"]'::jsonb ELSE '["edit_checkout"]'::jsonb END,
  'allowance','unknown');
 brief:=concat_ws(E'\n\n',
  'Manual handoff to owner-operated Codex. Use the approved input and the authorised local checkout.',
  format('Repository %s (%s). Base %s at %s. Implementation branch %s.',
   (c.g).repository,(c.g).repository_id,(c.g).default_branch,(c.g).seed_commit,g.implementation_branch),
  format('Before creating or checking out the implementation branch, use git for-each-ref --format=''%%(refname)'' refs/heads/ to list local branches. Compare every listed ref to refs/heads/%s using ASCII case-insensitive comparison. Stop if a differently spelled ref has the same folded name or if either name is a slash-delimited prefix of the other after folding.',
   g.implementation_branch),
  format('After checkout, repeat the listing and the collision check. Before editing, require refs/heads/%s to appear with exactly that spelling in the listing.',
   g.implementation_branch),
  format('Before the first edit, confirm this is the authorised repository. Check that git symbolic-ref --quiet HEAD returns exactly refs/heads/%s and git rev-parse --verify HEAD returns exactly %s. If either check fails, stop before editing.',
   g.implementation_branch,(c.g).seed_commit),
  CASE WHEN g.run_local_tests THEN 'Permitted effects: edit the checkout and run local tests.'
   ELSE 'Permitted effect: edit the checkout.' END,
  'Native account, allowance and usage are unknown. Repository publication and deployment need separate authority.',
  format('Approval %s. Version %s. Prototype manifest SHA-256 %s. Authored source package SHA-256 %s.',
   (c.a).id,(c.v).id,(c.a).manifest_sha256,p.manifest_sha256),
  format('Selected direction: %s.',selected.candidate->>'label'),
  'Brief:'||E'\n'||seed.body,
  'Acceptance criteria:'||E'\n'||array_to_string((c.a).acceptance_criteria,E'\n'),
  'Simulated behavior to replace:'||E'\n'||array_to_string((c.v).mock_replacements,E'\n'),
  'Known limitations:'||E'\n'||array_to_string((c.v).limitations,E'\n'),
  'Use the retained behavior contract and test vectors. Identify this full transfer when reporting the returned candidate.'
 )||E'\n';
 files:=p.manifest->'files'||jsonb_build_object(
  'brief',sophia.managed_explore_package_file(seed.source_id,'brief.txt','text/plain; charset=utf-8',seed.body),
  'instructions',sophia.managed_explore_package_file(p_transfer,'build-brief.txt','text/plain; charset=utf-8',brief)
   -'sourceId'
 );
 RETURN jsonb_build_object(
  'manifest',jsonb_build_object(
   'format','sophia.founder-build-transfer.v1','transferId',p_transfer,'projectId',(c.s).project_id,'sessionId',(c.s).id,
   'approvalId',(c.a).id,'versionId',(c.v).id,'versionNumber',(c.v).number,'parentVersionId',(c.v).parent_version_id,
   'approvedPrototypeManifestSha256',(c.a).manifest_sha256,'sourcePackageSha256',p.manifest_sha256,
   'sourceProfile',p.manifest->>'profile','componentIds',p.manifest->'componentIds','acceptanceCriteria',(c.a).acceptance_criteria,
   'mockReplacements',(c.v).mock_replacements,'limitations',(c.v).limitations,'changeSummary',(c.v).change_summary,
   'brief',jsonb_build_object('entryId',seed.entry_id,'revision',seed.revision,'sourceId',seed.source_id,'sha256',seed.sha256),
   'directions',directions,'selectedDirectionId',selected.id,'assetProfile','a83_self_contained',
   'exportId',e.id,'exportSha256',e.sha256,'bindingId',(c.b).id,
   'repositoryId',(c.g).repository_id,'repository',(c.g).repository,'defaultBranch',(c.g).default_branch,
   'seedCommit',(c.g).seed_commit,'privateConfirmed',(c.g).private_confirmed,'recipient',(c.g).recipient_id,'transport','manual_owner_codex','authority',boundary,
   'files',files),
  'files',body||jsonb_build_object('export',rendered,'brief',seed.body,'instructions',brief));
END $$;

CREATE FUNCTION sophia.founder_build_transfer_receipt(t sophia.founder_build_transfers)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',t.id,'revision',t.revision,'sha256',t.sha256,'manifestSha256',t.manifest_sha256,
  'byteCount',t.byte_count,'manifest',t.manifest)
$$;

CREATE FUNCTION sophia.require_founder_build_transfer(c sophia.founder_build_scope,e sophia.founder_build_exports,
 p_transfer uuid,p_write boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE t sophia.founder_build_transfers; material jsonb; bundle text;
BEGIN
 SELECT * INTO t FROM sophia.founder_build_transfers WHERE
  (project_id,session_id,approval_id,export_id,id)=((c.s).project_id,(c.s).id,(c.a).id,e.id,p_transfer);
 IF NOT FOUND THEN RAISE EXCEPTION 'Build transfer not found' USING ERRCODE='22023'; END IF;
 material:=sophia.founder_build_transfer_material(c,e,t.id,p_write);
 bundle:=sophia.founder_build_canonical_json(material);
 IF t.manifest IS DISTINCT FROM material->'manifest'
  OR t.manifest_sha256 IS DISTINCT FROM sophia.founder_build_sha256(material->'manifest')
  OR t.sha256 IS DISTINCT FROM encode(sha256(convert_to(bundle,'UTF8')),'hex')
  OR t.byte_count IS DISTINCT FROM octet_length(convert_to(bundle,'UTF8')) THEN
  RAISE EXCEPTION 'Retained Build transfer no longer matches its inputs' USING ERRCODE='40001'; END IF;
 RETURN jsonb_build_object('receipt',sophia.founder_build_transfer_receipt(t),'bundle',bundle,'files',material->'files');
END $$;

CREATE FUNCTION sophia.read_founder_build_transfer(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid,
 p_kind text,p_role text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE c sophia.founder_build_scope; e sophia.founder_build_exports; r sophia.founder_build_returns; result jsonb;
 recorded_transfer uuid;
BEGIN
 c:=sophia.require_founder_build_scope(p_project,p_session,p_approval,false);
 e:=sophia.require_founder_build_export(c,NULL);
 result:=sophia.require_founder_build_transfer(c,e,p_transfer,false);
 IF p_kind='bundle' THEN RETURN jsonb_build_object('text',result->'bundle'); END IF;
 IF p_kind='file' AND (result->'files')?p_role THEN
  RETURN jsonb_build_object('file',result->'receipt'->'manifest'->'files'->p_role,'text',result->'files'->p_role);
 END IF;
 IF p_kind<>'status' OR p_kind IS NULL THEN RAISE EXCEPTION 'Build transfer file not found' USING ERRCODE='22023'; END IF;
 r:=sophia.current_founder_build_return(e);
 SELECT transfer_id INTO recorded_transfer FROM sophia.founder_build_transfer_returns
 WHERE (project_id,session_id,approval_id,return_id)=(p_project,p_session,p_approval,r.id);
 RETURN jsonb_build_object('transfer',result->'receipt','revision',(c.b).revision,'currentReturn',r.evidence,
  'currentReturnScope',CASE WHEN r.id IS NULL THEN 'none' WHEN recorded_transfer=p_transfer THEN 'full_transfer' ELSE 'render_only' END,
  'sourceCheck',CASE WHEN recorded_transfer=p_transfer THEN 'awaiting_full_transfer_source_review' ELSE 'awaiting_full_transfer_return' END);
END $$;

CREATE FUNCTION sophia.write_founder_build_transfer(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid,
 p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE c sophia.founder_build_scope; e sophia.founder_build_exports; t sophia.founder_build_transfers;
 id uuid; evidence jsonb; result jsonb; request_digest text; verified jsonb; material jsonb; bundle text;
BEGIN
 c:=sophia.require_founder_build_scope(p_project,p_session,p_approval,true);
 evidence:=CASE WHEN p_transfer IS NULL THEN p_body ELSE p_body->'evidence' END;
 IF jsonb_typeof(evidence) IS DISTINCT FROM 'object' OR jsonb_typeof(evidence->'expectedRevision') IS DISTINCT FROM 'number'
  OR evidence->>'expectedRevision' !~ '^[1-9][0-9]{0,15}$' OR evidence->>'exportId' IS NULL
  OR (p_transfer IS NULL AND p_body-ARRAY['expectedRevision','exportId','exportSha256']<>'{}'::jsonb)
  OR (p_transfer IS NOT NULL AND p_body-ARRAY['transferSha256','evidence']<>'{}'::jsonb) THEN
  RAISE EXCEPTION 'Invalid Build transfer request' USING ERRCODE='22023'; END IF;
 e:=sophia.require_founder_build_export(c,(evidence->>'exportId')::uuid);
 IF e.sha256 IS DISTINCT FROM evidence->>'exportSha256' THEN
  RAISE EXCEPTION 'Stale Build transfer export' USING ERRCODE='40001'; END IF;
 request_digest:=sophia.founder_build_sha256(jsonb_build_array('founder-build-transfer-v1',p_session,p_approval,p_transfer,p_body));
 result:=sophia.managed_explore_prior(p_project,(c.s).founder_id,p_key,request_digest);
 IF result IS NOT NULL THEN
  PERFORM sophia.require_founder_build_transfer(c,e,coalesce(p_transfer,(result->>'id')::uuid),true);
  RETURN result;
 END IF;
 IF (c.b).revision IS DISTINCT FROM (evidence->>'expectedRevision')::bigint THEN
  RAISE EXCEPTION 'Stale Build handoff revision' USING ERRCODE='40001'; END IF;
 IF p_transfer IS NULL THEN
  IF EXISTS(SELECT 1 FROM sophia.founder_build_transfers WHERE (project_id,session_id,approval_id)=(p_project,p_session,p_approval))
  THEN RAISE EXCEPTION 'Build transfer already sealed' USING ERRCODE='40001'; END IF;
  id:=gen_random_uuid();
  material:=sophia.founder_build_transfer_material(c,e,id,true);
  bundle:=sophia.founder_build_canonical_json(material);
  INSERT INTO sophia.founder_build_transfers
   (project_id,session_id,approval_id,export_id,id,revision,manifest,manifest_sha256,sha256,byte_count)
  VALUES(p_project,p_session,p_approval,e.id,id,(c.b).revision+1,material->'manifest',
   sophia.founder_build_sha256(material->'manifest'),encode(sha256(convert_to(bundle,'UTF8')),'hex'),
   octet_length(convert_to(bundle,'UTF8'))) RETURNING * INTO t;
  result:=sophia.founder_build_transfer_receipt(t);
 ELSE
  verified:=sophia.require_founder_build_transfer(c,e,p_transfer,true);
  IF p_body->>'transferSha256' IS DISTINCT FROM verified->'receipt'->>'sha256' THEN
   RAISE EXCEPTION 'Stale full Build transfer' USING ERRCODE='40001'; END IF;
  result:=sophia.record_founder_build_return(c,evidence);
  INSERT INTO sophia.founder_build_transfer_returns VALUES(p_project,p_session,p_approval,e.id,p_transfer,(result->>'id')::uuid);
  result:=jsonb_build_object('transferId',p_transfer,'transferSha256',p_body->'transferSha256','return',result);
 END IF;
 UPDATE sophia.founder_build_bindings SET revision=revision+1
 WHERE (project_id,session_id,approval_id)=(p_project,p_session,p_approval);
 INSERT INTO sophia.managed_explore_requests VALUES(p_project,(c.s).founder_id,p_key,request_digest,result);
 RETURN result;
END $$;

-- Existing A69/A82 review targets and measurements concern the render-only export. They cannot qualify a
-- package-bound return. Leave earlier receipts readable and require a future independent full-transfer review.
CREATE OR REPLACE FUNCTION sophia.founder_build_verification_target(e sophia.founder_build_exports,r sophia.founder_build_returns)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('returnId',r.id,'exportId',e.id,'exportSha256',e.sha256,
  'repositoryId',e.manifest->'repositoryId','repository',e.manifest->'repository',
  'candidateSha',r.evidence->'candidateSha','pullRequestNumber',r.evidence->'pullRequestNumber',
  'mergeSha',r.evidence->'mergeSha','deploymentReference',r.evidence->'deploymentReference',
  'deployedSha',r.evidence->'deployedSha')
 WHERE r.evidence ?& ARRAY['candidateSha','pullRequestNumber','mergeSha','deploymentReference','deployedSha']
  AND r.evidence->>'repositoryId'=e.manifest->>'repositoryId' AND r.evidence->>'exportSha256'=e.sha256
  AND NOT EXISTS(SELECT 1 FROM sophia.founder_build_transfer_returns t
   WHERE (t.project_id,t.session_id,t.approval_id,t.return_id)=(r.project_id,r.session_id,r.approval_id,r.id))
$$;

REVOKE ALL ON FUNCTION sophia.founder_build_named_branch(text),
 sophia.founder_build_isolated_branch(text,text),
 sophia.check_founder_build_transfer_branch(),
 sophia.founder_build_transfer_material(sophia.founder_build_scope,sophia.founder_build_exports,uuid,boolean),
 sophia.founder_build_transfer_receipt(sophia.founder_build_transfers),
 sophia.require_founder_build_transfer(sophia.founder_build_scope,sophia.founder_build_exports,uuid,boolean),
 sophia.read_founder_build_transfer(uuid,uuid,uuid,uuid,text,text),
 sophia.write_founder_build_transfer(uuid,uuid,uuid,uuid,text,jsonb) FROM PUBLIC,sophia_api,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.read_founder_build_transfer(uuid,uuid,uuid,uuid,text,text),
 sophia.write_founder_build_transfer(uuid,uuid,uuid,uuid,text,jsonb) TO sophia_api;

COMMIT;
