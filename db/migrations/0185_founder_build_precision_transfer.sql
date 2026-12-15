-- A102: transfer the explicitly approved saved precision child through the existing owner exchange.
BEGIN;

CREATE OR REPLACE FUNCTION sophia.founder_build_native_package(s sophia.managed_explore_sessions,
 a sophia.managed_explore_approvals,v sophia.managed_explore_versions,p_write boolean)
RETURNS sophia.managed_explore_source_packages LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE p sophia.managed_explore_source_packages;
BEGIN
 IF p_write THEN
  -- Callers already hold the same project fence as A93 publication and A94 approval.
  PERFORM sophia.lock_native_interactive_child_entry(s.project_id,s.id,v.id);
  PERFORM 1 FROM sophia.source_objects src WHERE src.project_id=s.project_id AND (
   src.id=v.entry_source_id OR src.id IN (
    SELECT f.source_id FROM sophia.managed_explore_source_package_files f
    WHERE (f.project_id,f.session_id,f.version_id)=(s.project_id,s.id,v.id)
   )) ORDER BY src.id FOR SHARE;
 END IF;
 IF v.number=3 THEN
  SELECT verified.* INTO p
  FROM sophia.managed_explore_verified_package(v,s.founder_id) verified
  WHERE (a.project_id,a.session_id,a.actor_id,a.version_id,a.manifest_sha256)
        =(s.project_id,s.id,s.founder_id,v.id,v.manifest_sha256)
   AND verified.manifest->>'format'='sophia.prototype-source.precision.v1'
   AND a.native_authority @> jsonb_build_object(
    'lineageRevision',v.number,'parentVersionId',v.parent_version_id,'directionId',v.direction_id,
    'entrySourceId',v.entry_source_id,'entrySha256',v.entry_sha256,'packageSha256',verified.manifest_sha256,
    'precisionEdit',verified.manifest->'edit','producer',verified.manifest->'producer')
   AND EXISTS(SELECT 1 FROM sophia.managed_explore_requests saved
    WHERE (saved.project_id,saved.actor_id,saved.request_key)
          =(s.project_id,s.founder_id,verified.manifest->'producer'->>'operationId')
     AND saved.receipt=jsonb_build_object('versionId',v.id,'parentVersionId',v.parent_version_id,
      'lineageRevision',v.number,'entrySha256',v.entry_sha256,'manifestSha256',v.manifest_sha256,
      'packageSha256',verified.manifest_sha256,'operationId',saved.request_key));
  IF NOT FOUND THEN RAISE EXCEPTION 'Approved precision Build source not found' USING ERRCODE='22023'; END IF;
  RETURN p;
 END IF;
 SELECT verified.* INTO p
 FROM sophia.managed_explore_verified_package(v,s.founder_id) verified
 JOIN sophia.native_interactive_runs r
  ON (r.project_id,r.id,r.actor_id)=(s.project_id,verified.native_run_id,s.founder_id)
 JOIN sophia.native_interactive_revisions c ON (c.project_id,c.run_id)=(r.project_id,r.id)
 WHERE (a.project_id,a.session_id,a.actor_id,a.version_id,a.manifest_sha256)
       =(s.project_id,s.id,s.founder_id,v.id,v.manifest_sha256)
  AND verified.manifest->>'format'='sophia.prototype-source.native.v2'
  AND verified.manifest->'brief'=r.brief
  AND a.native_authority @> jsonb_build_object(
   'lineageRevision',v.number,'parentVersionId',v.parent_version_id,'directionId',v.direction_id,
   'entrySourceId',v.entry_source_id,'entrySha256',v.entry_sha256,'packageSha256',verified.manifest_sha256,
   'runId',r.id,'grantId',r.grant_id,'bindingSha256',c.binding_sha256,
   'childBriefReleases',r.source_releases,'parentBriefReleases',c.binding->'briefSourceReleases',
   'revisionReleases',c.release_binding);
 IF NOT FOUND THEN RAISE EXCEPTION 'Approved native Build source not found' USING ERRCODE='22023'; END IF;
 RETURN p;
END $$;

-- B3's signed edit pins the eligible B2 package. That package supplies inherited Brief and direction
-- evidence even if B2 was never approved for Build. A98 rechecks released inputs through the B2 lineage.
CREATE FUNCTION sophia.founder_build_precision_parent(v sophia.managed_explore_versions,
 p sophia.managed_explore_source_packages,p_actor uuid)
RETURNS sophia.managed_explore_source_packages LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE base sophia.managed_explore_versions; parent sophia.managed_explore_source_packages;
BEGIN
 SELECT * INTO base FROM sophia.managed_explore_versions
 WHERE (project_id,session_id,id,direction_id)=(v.project_id,v.session_id,v.parent_version_id,v.direction_id);
 parent:=sophia.managed_explore_precision_base(base,p_actor);
 IF parent.version_id IS NULL OR p.manifest->'edit'->'base'
    IS DISTINCT FROM sophia.managed_explore_precision_address(base,parent) THEN
  RAISE EXCEPTION 'Retained precision Build parent not found' USING ERRCODE='22023';
 END IF;
 RETURN parent;
END $$;
REVOKE ALL ON FUNCTION sophia.founder_build_precision_parent(sophia.managed_explore_versions,
 sophia.managed_explore_source_packages,uuid) FROM PUBLIC,sophia_api,sophia_worker;

CREATE OR REPLACE FUNCTION sophia.read_managed_explore_handoff(p_project uuid,p_session uuid,p_approval uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions; approval_row sophia.managed_explore_approvals;
 version_row sophia.managed_explore_versions; p sophia.managed_explore_source_packages; brief text; result jsonb;
BEGIN
 s:=sophia.managed_explore_owned_session(p_project,p_session);
 IF s.id IS NULL THEN
  RAISE EXCEPTION 'Explore session not found' USING ERRCODE='22023'; END IF;
 IF s.native_run_id IS NOT NULL THEN
  SELECT * INTO approval_row FROM sophia.managed_explore_approvals
   WHERE (project_id,session_id,id,actor_id)=(p_project,p_session,p_approval,s.founder_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'Approved prototype not found' USING ERRCODE='22023'; END IF;
  SELECT * INTO version_row FROM sophia.managed_explore_versions
   WHERE (project_id,session_id,id,manifest_sha256)=(p_project,p_session,approval_row.version_id,approval_row.manifest_sha256);
  p:=sophia.founder_build_native_package(s,approval_row,version_row,false);
  IF p.manifest->>'format'='sophia.prototype-source.precision.v1' THEN
   p:=sophia.founder_build_precision_parent(version_row,p,s.founder_id);
  END IF;
  brief:=sophia.founder_build_native_brief(p_project,p.manifest->'brief');
 ELSE
  brief:=s.seed_text;
 END IF;
 SELECT jsonb_build_object('approvalId',a.id,'versionId',v.id,'manifestSha256',v.manifest_sha256,'seedText',brief,
    'acceptanceCriteria',a.acceptance_criteria,'mockReplacements',v.mock_replacements,'limitations',v.limitations,
    'files',jsonb_build_array(jsonb_build_object('path','index.html','mime','text/html','byteCount',r.byte_length,'sha256',v.entry_sha256)))
 INTO result FROM sophia.managed_explore_approvals a
 JOIN sophia.managed_explore_versions v ON v.project_id=a.project_id AND v.session_id=a.session_id AND v.id=a.version_id
   AND v.manifest_sha256=a.manifest_sha256
 CROSS JOIN LATERAL sophia.managed_explore_version_entry(v,s.founder_id) r
 WHERE a.project_id=p_project AND a.session_id=p_session AND a.id=p_approval AND a.actor_id=s.founder_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Approved prototype not found' USING ERRCODE='22023'; END IF;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION sophia.founder_build_transfer_material(c sophia.founder_build_scope,e sophia.founder_build_exports,
 p_transfer uuid,p_write boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE p sophia.managed_explore_source_packages; inherited sophia.managed_explore_source_packages;
 g sophia.founder_build_transfer_grants;
 selected sophia.managed_explore_directions; pair jsonb; directions jsonb; seed record; rendered text;
 body jsonb; files jsonb; brief text; boundary jsonb; requested_evidence jsonb;
 brief_body text; brief_pin jsonb; source_id uuid; behavior jsonb; native_approval jsonb:='{}';
 asset_profile text:='a83_self_contained'; alternative text;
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

 SELECT * INTO selected FROM sophia.managed_explore_directions
 WHERE (project_id,session_id,id)=((c.s).project_id,(c.s).id,(c.v).direction_id);
 IF (c.s).native_run_id IS NULL THEN
  SELECT * INTO seed FROM sophia.managed_explore_seed((c.s).project_id,(c.s).founder_id,(c.s).seed_entry_id)
  AS saved WHERE (saved.revision,saved.source_id,saved.sha256,saved.body)
   =((c.s).seed_revision,(c.s).seed_source_id,(c.s).seed_sha256,(c.s).seed_text);
  IF NOT FOUND THEN RAISE EXCEPTION 'Build transfer Brief not found' USING ERRCODE='22023'; END IF;
  SELECT jsonb_agg(d.candidate ORDER BY d.position),
   jsonb_agg(d.candidate||jsonb_build_object('id',d.id,'revision',d.revision) ORDER BY d.position)
  INTO pair,directions FROM sophia.managed_explore_directions d
  WHERE (d.project_id,d.session_id,d.revision)=((c.s).project_id,(c.s).id,selected.revision);
  IF NOT coalesce(sophia.managed_explore_direction_pair(pair),false) OR NOT EXISTS(
   SELECT 1 FROM sophia.managed_explore_retention_receipts r WHERE
    (r.project_id,r.session_id,r.direction_revision)=((c.s).project_id,(c.s).id,selected.revision)
    AND r.result->>'kind'='completed'
  ) THEN RAISE EXCEPTION 'Retained Build direction pair required' USING ERRCODE='40001'; END IF;
  brief_body:=seed.body;
  brief_pin:=jsonb_build_object('entryId',seed.entry_id,'revision',seed.revision,'sourceId',seed.source_id,'sha256',seed.sha256);
  source_id:=seed.source_id;
 ELSE
  inherited:=p;
  IF p.manifest->>'format'='sophia.prototype-source.precision.v1' THEN
   inherited:=sophia.founder_build_precision_parent(c.v,p,(c.s).founder_id);
  END IF;
  brief_pin:=inherited.manifest->'brief';
  brief_body:=sophia.founder_build_native_brief((c.s).project_id,brief_pin);
  source_id:=(brief_pin->>'sourceId')::uuid;
  directions:=jsonb_build_array(selected.candidate||jsonb_build_object('id',selected.id,'revision',selected.revision));
  asset_profile:='native_self_contained';
 END IF;

 SELECT entry.body INTO rendered FROM sophia.managed_explore_version_entry(c.v,(c.s).founder_id) entry;
 SELECT jsonb_object_agg(f.role,f.body) INTO body FROM sophia.managed_explore_verified_package_files(p,(c.s).founder_id) f;
 IF rendered IS NULL OR NOT coalesce(body ?& ARRAY['source','behavior','vectors'],false) THEN
  RAISE EXCEPTION 'Build transfer file not found' USING ERRCODE='22023'; END IF;
 IF g.behavior_sha256 IS DISTINCT FROM encode(sha256(convert_to(body->>'behavior','UTF8')),'hex')
  OR g.test_vectors_sha256 IS DISTINCT FROM encode(sha256(convert_to(body->>'vectors','UTF8')),'hex') THEN
  RAISE EXCEPTION 'Retained Build behavior or vectors differ from their transfer authority' USING ERRCODE='40001'; END IF;
 IF (c.s).native_run_id IS NULL THEN
  SELECT sophia.managed_explore_requested_source_evidence(t.instruction) INTO requested_evidence
  FROM sophia.managed_explore_turns t WHERE (t.project_id,t.session_id,t.id)=(p.project_id,p.session_id,p.turn_id);
  IF requested_evidence IS NOT NULL AND (jsonb_typeof(requested_evidence)<>'object'
   OR NOT jsonb_build_object('behaviorContract',body->'behavior','testVectors',body->'vectors') @> requested_evidence) THEN
   RAISE EXCEPTION 'Retained Build evidence differs from the explicit version request' USING ERRCODE='40001'; END IF;
 ELSE
  behavior:=(body->>'behavior')::jsonb;
  IF inherited.manifest->>'selection' IS DISTINCT FROM 'B' OR behavior->>'selectionToTry' IS DISTINCT FROM 'B'
   OR selected.id IS NULL OR jsonb_typeof(behavior->'directions'->'A') IS DISTINCT FROM 'object'
   OR jsonb_typeof(behavior->'directions'->'B') IS DISTINCT FROM 'object'
   OR ((behavior->'directions') - ARRAY['A','B'])<>'{}'::jsonb
   OR nullif(btrim(behavior->'directions'->'A'->>'title'),'') IS NULL THEN
   RAISE EXCEPTION 'Retained native Build direction evidence required' USING ERRCODE='40001';
  END IF;
  alternative:=format('Alternative in the retained behavior contract, not selected: %s.',behavior->'directions'->'A'->>'title');
  IF p.manifest->>'format'='sophia.prototype-source.precision.v1' THEN
   asset_profile:='precision_self_contained';
   native_approval:=jsonb_build_object('precisionApproval',jsonb_build_object(
    'operationId',p.manifest->'producer'->>'operationId','parent',p.manifest->'edit'->'base',
    'parentRunId',inherited.native_run_id,'parentBindingSha256',inherited.manifest->'revision'->>'bindingSha256',
    'approvedAt',to_char((c.a).approved_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'directionEvidence',jsonb_build_object('selected','B','notSelected',jsonb_build_array('A'))));
  ELSE
   native_approval:=jsonb_build_object('nativeApproval',jsonb_build_object(
    'runId',p.native_run_id,'bindingSha256',(c.a).native_authority->>'bindingSha256',
    'approvedAt',to_char((c.a).approved_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'directionEvidence',jsonb_build_object('selected','B','notSelected',jsonb_build_array('A'))));
  END IF;
 END IF;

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
  CASE WHEN asset_profile='precision_self_contained' THEN
   format('Precision operation %s. Inherited source and Brief from version %s, source package SHA-256 %s.',
    p.manifest->'producer'->>'operationId',(c.v).parent_version_id,inherited.manifest_sha256) END,
  format('Selected direction: %s.',selected.candidate->>'label'),
  alternative,
  'Brief:'||E'\n'||brief_body,
  'Acceptance criteria:'||E'\n'||array_to_string((c.a).acceptance_criteria,E'\n'),
  'Simulated behavior to replace:'||E'\n'||array_to_string((c.v).mock_replacements,E'\n'),
  'Known limitations:'||E'\n'||array_to_string((c.v).limitations,E'\n'),
  CASE WHEN asset_profile='precision_self_contained' THEN
   'Replace simulated roles and reset-on-reload behavior with authenticated identities, server-enforced transitions and durable storage.' END,
  CASE WHEN asset_profile='precision_self_contained' AND g.run_local_tests THEN
   'Run the retained direct role and fresh authorized session tests. Keep the results for independent review.' END,
  'Use the retained behavior contract and test vectors. Identify this full transfer when reporting the returned candidate.'
 )||E'\n';
 files:=p.manifest->'files'||jsonb_build_object(
  'brief',sophia.managed_explore_package_file(source_id,'brief.txt','text/plain; charset=utf-8',brief_body),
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
   'brief',brief_pin,
   'directions',directions,'selectedDirectionId',selected.id,'assetProfile',asset_profile,
   'exportId',e.id,'exportSha256',e.sha256,'bindingId',(c.b).id,
   'repositoryId',(c.g).repository_id,'repository',(c.g).repository,'defaultBranch',(c.g).default_branch,
   'seedCommit',(c.g).seed_commit,'privateConfirmed',(c.g).private_confirmed,'recipient',(c.g).recipient_id,'transport','manual_owner_codex','authority',boundary,
   'files',files)||native_approval,
  'files',body||jsonb_build_object('export',rendered,'brief',brief_body,'instructions',brief));
END $$;

-- The v2 API cannot serialize the precision transfer origin. Fence the caller before any transfer
-- mutation or replay. The v3 API uses the original implementations with the precision-aware resolver.
CREATE FUNCTION sophia.require_pre_precision_build_transfer(p_project uuid,p_session uuid,p_approval uuid)
RETURNS void LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM sophia.managed_explore_approvals a
  JOIN sophia.managed_explore_sessions s ON (s.project_id,s.id)=(a.project_id,a.session_id)
  JOIN sophia.managed_explore_versions v ON (v.project_id,v.session_id,v.id)=(a.project_id,a.session_id,a.version_id)
  WHERE (a.project_id,a.session_id,a.id)=(p_project,p_session,p_approval)
   AND s.native_run_id IS NOT NULL AND v.number=3) THEN
  RAISE EXCEPTION 'Build transfer not found' USING ERRCODE='22023';
 END IF;
END $$;
REVOKE ALL ON FUNCTION sophia.require_pre_precision_build_transfer(uuid,uuid,uuid) FROM PUBLIC,sophia_api,sophia_worker;

ALTER FUNCTION sophia.read_founder_build_transfer_v2(uuid,uuid,uuid,uuid,text,text) RENAME TO read_founder_build_transfer_v3;
ALTER FUNCTION sophia.write_founder_build_transfer_v2(uuid,uuid,uuid,uuid,text,jsonb) RENAME TO write_founder_build_transfer_v3;
ALTER FUNCTION sophia.read_founder_build_current_transfer_v2(uuid,uuid,uuid) RENAME TO read_founder_build_current_transfer_v3;
ALTER FUNCTION sophia.read_founder_build_full_verification_v2(uuid,uuid,uuid,uuid) RENAME TO read_founder_build_full_verification_v3;
ALTER FUNCTION sophia.read_founder_build_full_review_v2(uuid,uuid,uuid,uuid,uuid) RENAME TO read_founder_build_full_review_v3;
ALTER FUNCTION sophia.write_founder_build_full_review_v2(uuid,uuid,uuid,uuid,uuid,text,jsonb) RENAME TO write_founder_build_full_review_v3;

CREATE OR REPLACE FUNCTION sophia.read_founder_build_current_transfer_v3(p_project uuid,p_session uuid,p_approval uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE transfer_id uuid;
BEGIN
 PERFORM sophia.require_founder_build_scope(p_project,p_session,p_approval,false);
 SELECT t.id INTO transfer_id FROM sophia.founder_build_transfers t
 WHERE (t.project_id,t.session_id,t.approval_id)=(p_project,p_session,p_approval);
 IF NOT FOUND THEN RETURN '{"transfer":null}'::jsonb; END IF;
 -- Reuse the ID-specific read, including the current grant and exact bytes checks.
 RETURN sophia.read_founder_build_transfer_v3(p_project,p_session,p_approval,transfer_id,'status',NULL);
END $$;

CREATE FUNCTION sophia.read_founder_build_transfer_v2(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid,
 p_kind text,p_role text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.require_pre_precision_build_transfer(p_project,p_session,p_approval);
 RETURN sophia.read_founder_build_transfer_v3(p_project,p_session,p_approval,p_transfer,p_kind,p_role);
END $$;

CREATE FUNCTION sophia.write_founder_build_transfer_v2(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid,
 p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.require_pre_precision_build_transfer(p_project,p_session,p_approval);
 RETURN sophia.write_founder_build_transfer_v3(p_project,p_session,p_approval,p_transfer,p_key,p_body);
END $$;

CREATE FUNCTION sophia.read_founder_build_current_transfer_v2(p_project uuid,p_session uuid,p_approval uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.require_pre_precision_build_transfer(p_project,p_session,p_approval);
 RETURN sophia.read_founder_build_current_transfer_v3(p_project,p_session,p_approval);
END $$;

CREATE FUNCTION sophia.read_founder_build_full_verification_v2(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.require_pre_precision_build_transfer(p_project,p_session,p_approval);
 RETURN sophia.read_founder_build_full_verification_v3(p_project,p_session,p_approval,p_transfer);
END $$;

CREATE FUNCTION sophia.read_founder_build_full_review_v2(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid,
 p_return uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.require_pre_precision_build_transfer(p_project,p_session,p_approval);
 RETURN sophia.read_founder_build_full_review_v3(p_project,p_session,p_approval,p_transfer,p_return);
END $$;

CREATE FUNCTION sophia.write_founder_build_full_review_v2(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid,
 p_return uuid,p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.require_pre_precision_build_transfer(p_project,p_session,p_approval);
 RETURN sophia.write_founder_build_full_review_v3(p_project,p_session,p_approval,p_transfer,p_return,p_key,p_body);
END $$;

REVOKE ALL ON FUNCTION sophia.read_founder_build_transfer_v2(uuid,uuid,uuid,uuid,text,text),
 sophia.write_founder_build_transfer_v2(uuid,uuid,uuid,uuid,text,jsonb),
 sophia.read_founder_build_current_transfer_v2(uuid,uuid,uuid),
 sophia.read_founder_build_full_verification_v2(uuid,uuid,uuid,uuid),
 sophia.read_founder_build_full_review_v2(uuid,uuid,uuid,uuid,uuid),
 sophia.write_founder_build_full_review_v2(uuid,uuid,uuid,uuid,uuid,text,jsonb)
 FROM PUBLIC,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.read_founder_build_transfer_v2(uuid,uuid,uuid,uuid,text,text),
 sophia.write_founder_build_transfer_v2(uuid,uuid,uuid,uuid,text,jsonb),
 sophia.read_founder_build_current_transfer_v2(uuid,uuid,uuid),
 sophia.read_founder_build_full_verification_v2(uuid,uuid,uuid,uuid),
 sophia.read_founder_build_full_review_v2(uuid,uuid,uuid,uuid,uuid),
 sophia.write_founder_build_full_review_v2(uuid,uuid,uuid,uuid,uuid,text,jsonb)
 TO sophia_api;

COMMIT;
