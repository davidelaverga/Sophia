-- A95: qualify the exact approved native child on the incumbent manual owner transfer.
BEGIN;

CREATE FUNCTION sophia.founder_build_native_package(s sophia.managed_explore_sessions,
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

-- The accepted frame and source are selected by the child's frozen identity. Another current Brief cannot
-- replace either. The caller has already checked the approval, participating actors and native release scope.
CREATE FUNCTION sophia.founder_build_native_brief(p_project uuid,p_brief jsonb)
RETURNS text LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE body text;
BEGIN
 SELECT t.body INTO body
 FROM sophia.project_revisions f
 JOIN sophia.source_objects s ON (s.project_id,s.id)=(f.project_id,(f.frame->>'sourceId')::uuid)
 JOIN sophia.source_texts t ON (t.project_id,t.source_id)=(s.project_id,s.id)
 WHERE (f.project_id,f.revision)=(p_project,(p_brief->>'missionRevision')::bigint)
  AND (f.frame->>'decisionId',f.frame->>'sourceId',f.frame->>'sha256')
      =(p_brief->>'decisionId',p_brief->>'sourceId',p_brief->>'sha256')
  AND s.scope='project' AND s.state='ready' AND s.eligible AND s.sha256=p_brief->>'sha256'
  AND octet_length(t.body)=s.byte_length
  AND encode(sha256(convert_to(t.body,'UTF8')),'hex')=s.sha256;
 IF NOT FOUND THEN RAISE EXCEPTION 'Approved native Build Brief not found' USING ERRCODE='22023'; END IF;
 RETURN body;
END $$;

CREATE OR REPLACE FUNCTION sophia.require_founder_build_context(p_session sophia.managed_explore_sessions, p_approval uuid, p_write boolean)
RETURNS sophia.founder_build_scope LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE c sophia.founder_build_scope; project_id_arg uuid:=p_session.project_id; session_id_arg uuid:=p_session.id;
BEGIN
 c.s:=p_session;
 IF (c.s).id IS NULL THEN RAISE EXCEPTION 'Build approval not found' USING ERRCODE='22023'; END IF;
 SELECT a INTO c.a FROM sophia.managed_explore_approvals a WHERE a.project_id=project_id_arg AND a.session_id=session_id_arg
  AND a.id=p_approval AND a.actor_id=(c.s).founder_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Build approval not found' USING ERRCODE='22023'; END IF;
 SELECT v INTO c.v FROM sophia.managed_explore_versions v WHERE v.project_id=project_id_arg AND v.session_id=session_id_arg
  AND v.id=(c.a).version_id AND v.manifest_sha256=(c.a).manifest_sha256;
 IF NOT FOUND THEN RAISE EXCEPTION 'Build approval not found' USING ERRCODE='22023'; END IF;
 IF (c.s).native_run_id IS NOT NULL THEN
  PERFORM sophia.founder_build_native_package(c.s,c.a,c.v,p_write);
 END IF;
 IF p_write THEN
  PERFORM 1 FROM sophia.source_objects WHERE project_id=project_id_arg AND id=(c.v).entry_source_id
   AND state='ready' AND eligible AND scope='private' AND sha256=(c.v).entry_sha256 FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Build approval not found' USING ERRCODE='22023'; END IF;
 END IF;
 PERFORM 1 FROM sophia.managed_explore_version_entry(c.v,(c.s).founder_id);
 IF NOT FOUND THEN RAISE EXCEPTION 'Build approval not found' USING ERRCODE='22023'; END IF;
 SELECT b INTO c.b FROM sophia.founder_build_bindings b WHERE b.project_id=project_id_arg AND b.session_id=session_id_arg
  AND b.approval_id=p_approval;
 IF (c.b).id IS NOT NULL THEN
  IF p_write THEN
   PERFORM 1 FROM sophia.founder_build_grants WHERE project_id=project_id_arg AND session_id=session_id_arg
    AND approval_id=p_approval AND id=(c.b).grant_id FOR SHARE;
  END IF;
  SELECT g INTO c.g FROM sophia.founder_build_grants g WHERE g.project_id=project_id_arg AND g.session_id=session_id_arg
   AND g.approval_id=p_approval AND g.id=(c.b).grant_id AND g.enabled AND g.private_confirmed
   AND g.expires_at>clock_timestamp() AND g.founder_id=(c.s).founder_id AND g.recipient_id=(c.s).founder_id
   AND sophia.founder_build_grant_pin(g)=(c.b).grant_pin;
  IF NOT FOUND OR (c.b).actor_id<>(c.s).founder_id THEN
   RAISE EXCEPTION 'Build destination not found' USING ERRCODE='22023'; END IF;
 END IF;
 RETURN c;
END $$;

CREATE OR REPLACE FUNCTION sophia.require_founder_build_scope(p_project uuid,p_session uuid,p_approval uuid,p_write boolean)
RETURNS sophia.founder_build_scope LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE s sophia.managed_explore_sessions;
BEGIN
 IF NOT p_write THEN
  s:=sophia.managed_explore_owned_session(p_project,p_session);
 ELSIF EXISTS(SELECT 1 FROM sophia.managed_explore_sessions n
   WHERE (n.project_id,n.id,n.founder_id)=(p_project,p_session,sophia.actor_id())
    AND n.native_run_id IS NOT NULL AND sophia.can_edit(p_project)) THEN
  PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
  s:=sophia.managed_explore_owned_session(p_project,p_session);
 ELSE
  s:=sophia.managed_explore_lock_session(p_project,p_session);
 END IF;
 RETURN sophia.require_founder_build_context(s,p_approval,p_write);
END $$;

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

CREATE OR REPLACE FUNCTION sophia.write_founder_build(p_project uuid,p_session uuid,p_approval uuid,p_kind text,p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE c sophia.founder_build_scope; result jsonb; request_digest text; current_revision bigint;
BEGIN
 IF p_kind IS NULL OR p_kind NOT IN ('binding','export','return') OR p_body IS NULL OR jsonb_typeof(p_body)<>'object'
   OR jsonb_typeof(p_body->'expectedRevision') IS DISTINCT FROM 'number' THEN
  RAISE EXCEPTION 'Invalid Build request' USING ERRCODE='22023'; END IF;
 c:=sophia.require_founder_build_scope(p_project,p_session,p_approval,true);
 IF (c.s).native_run_id IS NOT NULL AND p_kind='return' THEN
  RAISE EXCEPTION 'Report the native Build return against its full transfer' USING ERRCODE='40001';
 END IF;
 IF p_kind='binding' AND jsonb_typeof(p_body->'repository')='string' THEN
  p_body:=p_body||jsonb_build_object('repository',lower(p_body->>'repository'));
 END IF;
 request_digest:=sophia.founder_build_sha256(jsonb_build_array('founder-build',p_kind,p_session,p_approval,p_body));
 result:=sophia.managed_explore_prior(p_project,(c.s).founder_id,p_key,request_digest);
 IF result IS NOT NULL THEN
  IF p_kind<>'binding' THEN PERFORM sophia.require_founder_build_export(c,(result->>CASE WHEN p_kind='export' THEN 'id' ELSE 'exportId' END)::uuid); END IF;
  RETURN result;
 END IF;
 current_revision:=coalesce((c.b).revision,1);
 IF (p_body->>'expectedRevision')::numeric<>current_revision THEN
  RAISE EXCEPTION 'Stale Build handoff revision' USING ERRCODE='40001'; END IF;
 CASE p_kind
  WHEN 'binding' THEN result:=sophia.bind_founder_build_repository(c,p_body);
  WHEN 'export' THEN result:=sophia.prepare_founder_build_export(c,p_body);
  ELSE result:=sophia.record_founder_build_return(c,p_body);
 END CASE;
 IF p_kind<>'binding' THEN
  UPDATE sophia.founder_build_bindings SET revision=revision+1
    WHERE project_id=p_project AND session_id=p_session AND approval_id=p_approval;
 END IF;
 INSERT INTO sophia.managed_explore_requests VALUES(p_project,(c.s).founder_id,p_key,request_digest,result);
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION sophia.founder_build_transfer_material(c sophia.founder_build_scope,e sophia.founder_build_exports,
 p_transfer uuid,p_write boolean)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE p sophia.managed_explore_source_packages; g sophia.founder_build_transfer_grants;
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
  brief_pin:=p.manifest->'brief';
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
  IF p.manifest->>'selection' IS DISTINCT FROM 'B' OR behavior->>'selectionToTry' IS DISTINCT FROM 'B'
   OR selected.id IS NULL OR jsonb_typeof(behavior->'directions'->'A') IS DISTINCT FROM 'object'
   OR jsonb_typeof(behavior->'directions'->'B') IS DISTINCT FROM 'object'
   OR ((behavior->'directions') - ARRAY['A','B'])<>'{}'::jsonb
   OR nullif(btrim(behavior->'directions'->'A'->>'title'),'') IS NULL THEN
   RAISE EXCEPTION 'Retained native Build direction evidence required' USING ERRCODE='40001';
  END IF;
  alternative:=format('Alternative in the retained behavior contract, not selected: %s.',behavior->'directions'->'A'->>'title');
  native_approval:=jsonb_build_object('nativeApproval',jsonb_build_object(
   'runId',p.native_run_id,'bindingSha256',(c.a).native_authority->>'bindingSha256',
   'approvedAt',to_char((c.a).approved_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'directionEvidence',jsonb_build_object('selected','B','notSelected',jsonb_build_array('A'))));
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
  format('Selected direction: %s.',selected.candidate->>'label'),
  alternative,
  'Brief:'||E'\n'||brief_body,
  'Acceptance criteria:'||E'\n'||array_to_string((c.a).acceptance_criteria,E'\n'),
  'Simulated behavior to replace:'||E'\n'||array_to_string((c.v).mock_replacements,E'\n'),
  'Known limitations:'||E'\n'||array_to_string((c.v).limitations,E'\n'),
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

REVOKE ALL ON FUNCTION sophia.founder_build_native_package(sophia.managed_explore_sessions,
 sophia.managed_explore_approvals,sophia.managed_explore_versions,boolean),
 sophia.founder_build_native_brief(uuid,jsonb) FROM PUBLIC,sophia_api,sophia_worker;

-- API binaries with the A95 response contract opt in by calling the SQL v2 entry points.
-- The old entry points must never commit a native transfer that their caller cannot serialize.
CREATE FUNCTION sophia.require_note_build_transfer(p_project uuid,p_session uuid)
RETURNS void LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM sophia.managed_explore_sessions
  WHERE (project_id,id)=(p_project,p_session) AND native_run_id IS NOT NULL) THEN
  RAISE EXCEPTION 'Build transfer not found' USING ERRCODE='22023';
 END IF;
END $$;
REVOKE ALL ON FUNCTION sophia.require_note_build_transfer(uuid,uuid) FROM PUBLIC,sophia_api,sophia_worker;

ALTER FUNCTION sophia.read_founder_build_transfer(uuid,uuid,uuid,uuid,text,text) RENAME TO read_founder_build_transfer_v2;
ALTER FUNCTION sophia.write_founder_build_transfer(uuid,uuid,uuid,uuid,text,jsonb) RENAME TO write_founder_build_transfer_v2;
ALTER FUNCTION sophia.read_founder_build_current_transfer(uuid,uuid,uuid) RENAME TO read_founder_build_current_transfer_v2;
ALTER FUNCTION sophia.read_founder_build_full_verification(uuid,uuid,uuid,uuid) RENAME TO read_founder_build_full_verification_v2;
ALTER FUNCTION sophia.read_founder_build_full_review(uuid,uuid,uuid,uuid,uuid) RENAME TO read_founder_build_full_review_v2;
ALTER FUNCTION sophia.write_founder_build_full_review(uuid,uuid,uuid,uuid,uuid,text,jsonb) RENAME TO write_founder_build_full_review_v2;

CREATE OR REPLACE FUNCTION sophia.read_founder_build_current_transfer_v2(p_project uuid,p_session uuid,p_approval uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE transfer_id uuid;
BEGIN
 PERFORM sophia.require_founder_build_scope(p_project,p_session,p_approval,false);
 SELECT t.id INTO transfer_id FROM sophia.founder_build_transfers t
 WHERE (t.project_id,t.session_id,t.approval_id)=(p_project,p_session,p_approval);
 IF NOT FOUND THEN RETURN '{"transfer":null}'::jsonb; END IF;
 -- Reuse the ID-specific read, including the current grant and exact bytes checks.
 RETURN sophia.read_founder_build_transfer_v2(p_project,p_session,p_approval,transfer_id,'status',NULL);
END $$;

CREATE FUNCTION sophia.read_founder_build_transfer(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid,
 p_kind text,p_role text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.require_note_build_transfer(p_project,p_session);
 RETURN sophia.read_founder_build_transfer_v2(p_project,p_session,p_approval,p_transfer,p_kind,p_role);
END $$;

CREATE FUNCTION sophia.write_founder_build_transfer(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid,
 p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.require_note_build_transfer(p_project,p_session);
 RETURN sophia.write_founder_build_transfer_v2(p_project,p_session,p_approval,p_transfer,p_key,p_body);
END $$;

CREATE FUNCTION sophia.read_founder_build_current_transfer(p_project uuid,p_session uuid,p_approval uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.require_note_build_transfer(p_project,p_session);
 RETURN sophia.read_founder_build_current_transfer_v2(p_project,p_session,p_approval);
END $$;

CREATE FUNCTION sophia.read_founder_build_full_verification(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.require_note_build_transfer(p_project,p_session);
 RETURN sophia.read_founder_build_full_verification_v2(p_project,p_session,p_approval,p_transfer);
END $$;

CREATE FUNCTION sophia.read_founder_build_full_review(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid,
 p_return uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.require_note_build_transfer(p_project,p_session);
 RETURN sophia.read_founder_build_full_review_v2(p_project,p_session,p_approval,p_transfer,p_return);
END $$;

CREATE FUNCTION sophia.write_founder_build_full_review(p_project uuid,p_session uuid,p_approval uuid,p_transfer uuid,
 p_return uuid,p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.require_note_build_transfer(p_project,p_session);
 RETURN sophia.write_founder_build_full_review_v2(p_project,p_session,p_approval,p_transfer,p_return,p_key,p_body);
END $$;

REVOKE ALL ON FUNCTION sophia.read_founder_build_transfer(uuid,uuid,uuid,uuid,text,text),
 sophia.write_founder_build_transfer(uuid,uuid,uuid,uuid,text,jsonb),
 sophia.read_founder_build_current_transfer(uuid,uuid,uuid),
 sophia.read_founder_build_full_verification(uuid,uuid,uuid,uuid),
 sophia.read_founder_build_full_review(uuid,uuid,uuid,uuid,uuid),
 sophia.write_founder_build_full_review(uuid,uuid,uuid,uuid,uuid,text,jsonb)
 FROM PUBLIC,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.read_founder_build_transfer(uuid,uuid,uuid,uuid,text,text),
 sophia.write_founder_build_transfer(uuid,uuid,uuid,uuid,text,jsonb),
 sophia.read_founder_build_current_transfer(uuid,uuid,uuid),
 sophia.read_founder_build_full_verification(uuid,uuid,uuid,uuid),
 sophia.read_founder_build_full_review(uuid,uuid,uuid,uuid,uuid),
 sophia.write_founder_build_full_review(uuid,uuid,uuid,uuid,uuid,text,jsonb)
 TO sophia_api;

COMMIT;
