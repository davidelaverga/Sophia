-- A115. Explicitly retained archive, never a native run, dispatch or historical approval.
-- No data or enrollment is installed here. One operator grant permits review and sealing only.
BEGIN;
SET LOCAL search_path=pg_catalog;

CREATE TABLE sophia.retained_b2_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL, conversation_id uuid NOT NULL, actor_id uuid NOT NULL,
 membership_revision bigint NOT NULL, settings_revision bigint NOT NULL, erasure_revision bigint NOT NULL,
 expires_at timestamptz NOT NULL, enabled boolean NOT NULL DEFAULT true,
 metadata jsonb, files jsonb,
 CHECK ((metadata IS NOT NULL AND files IS NOT NULL) OR (NOT enabled AND metadata IS NULL AND files IS NULL)),
 UNIQUE(project_id,conversation_id),
 FOREIGN KEY(project_id,conversation_id) REFERENCES sophia.conversations(project_id,id)
);
CREATE TABLE sophia.retained_b2_views (
 grant_id uuid NOT NULL REFERENCES sophia.retained_b2_grants(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(), request_key text NOT NULL CHECK(request_key ~ '^[0-9a-f]{64}$'),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(grant_id,id), UNIQUE(grant_id,request_key)
);
CREATE TABLE sophia.retained_b2_transfers (
 grant_id uuid PRIMARY KEY, view_id uuid NOT NULL, request_key text NOT NULL CHECK(request_key ~ '^[0-9a-f]{64}$'),
 receipt jsonb NOT NULL, bundle jsonb,
 FOREIGN KEY(grant_id,view_id) REFERENCES sophia.retained_b2_views(grant_id,id)
);
ALTER TABLE sophia.retained_b2_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.retained_b2_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.retained_b2_transfers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.retained_b2_grants,sophia.retained_b2_views,sophia.retained_b2_transfers
 FROM PUBLIC,sophia_api,sophia_worker;

CREATE FUNCTION sophia.keep_retained_b2() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' AND TG_TABLE_NAME='retained_b2_grants' THEN
  IF OLD.enabled AND NOT NEW.enabled AND to_jsonb(NEW)=to_jsonb(OLD)||'{"enabled":false}'::jsonb THEN
   RETURN NEW;
  END IF;
  -- A closed grant can only lose both private fields, never change any other binding.
  IF OLD.metadata IS NOT NULL AND NEW.metadata IS NULL AND NEW.files IS NULL AND NOT NEW.enabled
    AND to_jsonb(NEW)=to_jsonb(OLD)||'{"enabled":false,"metadata":null,"files":null}'::jsonb
    AND (NOT OLD.enabled OR OLD.expires_at<=clock_timestamp() OR EXISTS (
      SELECT FROM sophia.conversations c WHERE (c.project_id,c.id)=(OLD.project_id,OLD.conversation_id)
        AND c.state='erased')) THEN
   RETURN NEW;
  END IF;
 ELSIF TG_OP='UPDATE' AND TG_TABLE_NAME='retained_b2_transfers' THEN
  IF OLD.bundle IS NOT NULL AND NEW.bundle IS NULL AND to_jsonb(NEW)=to_jsonb(OLD)||'{"bundle":null}'::jsonb
    AND EXISTS (SELECT FROM sophia.retained_b2_grants g WHERE g.id=OLD.grant_id AND NOT g.enabled
      AND g.metadata IS NULL AND g.files IS NULL) THEN
   RETURN NEW;
  END IF;
 END IF;
 RAISE EXCEPTION 'Retained transfer evidence is immutable' USING ERRCODE='55000';
END $$;
CREATE TRIGGER retained_b2_grant_kept BEFORE UPDATE OR DELETE ON sophia.retained_b2_grants
 FOR EACH ROW EXECUTE FUNCTION sophia.keep_retained_b2();
CREATE TRIGGER retained_b2_view_kept BEFORE UPDATE OR DELETE ON sophia.retained_b2_views
 FOR EACH ROW EXECUTE FUNCTION sophia.keep_retained_b2();
CREATE TRIGGER retained_b2_transfer_kept BEFORE UPDATE OR DELETE ON sophia.retained_b2_transfers
 FOR EACH ROW EXECUTE FUNCTION sophia.keep_retained_b2();
CREATE TRIGGER retained_b2_grant_not_truncated BEFORE TRUNCATE ON sophia.retained_b2_grants
 FOR EACH STATEMENT EXECUTE FUNCTION sophia.keep_retained_b2();
CREATE TRIGGER retained_b2_view_not_truncated BEFORE TRUNCATE ON sophia.retained_b2_views
 FOR EACH STATEMENT EXECUTE FUNCTION sophia.keep_retained_b2();
CREATE TRIGGER retained_b2_transfer_not_truncated BEFORE TRUNCATE ON sophia.retained_b2_transfers
 FOR EACH STATEMENT EXECUTE FUNCTION sophia.keep_retained_b2();

-- Scrub the sealed copy in the same transaction. The original one-use grant, view
-- references and non-content approval/transfer receipt remain immutable.
CREATE FUNCTION sophia.clear_retained_b2_bundle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 UPDATE sophia.retained_b2_transfers SET bundle=NULL WHERE grant_id=NEW.id;
 RETURN NEW;
END $$;
CREATE TRIGGER retained_b2_content_removed AFTER UPDATE OF metadata ON sophia.retained_b2_grants
 FOR EACH ROW WHEN (OLD.metadata IS NOT NULL AND NEW.metadata IS NULL)
 EXECUTE FUNCTION sophia.clear_retained_b2_bundle();

-- The existing authenticated conversation erasure owns the Work lock. No independent
-- access to erase an active grant and no change to the incumbent erasure function.
CREATE FUNCTION sophia.erase_retained_b2() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 UPDATE sophia.retained_b2_grants SET enabled=false,metadata=NULL,files=NULL
 WHERE (project_id,conversation_id)=(NEW.project_id,NEW.id) AND metadata IS NOT NULL;
 RETURN NEW;
END $$;
CREATE TRIGGER retained_b2_work_erased AFTER UPDATE OF state ON sophia.conversations
 FOR EACH ROW WHEN (NEW.state='erased' AND OLD.state IS DISTINCT FROM NEW.state)
 EXECUTE FUNCTION sophia.erase_retained_b2();

-- Operator only. One exact grant, no bulk purge, no implicit cancellation of a live window.
CREATE FUNCTION sophia.purge_retained_b2(p_project uuid,p_work uuid,p_grant uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN
  RAISE EXCEPTION 'Operator required' USING ERRCODE='42501'; END IF;
 UPDATE sophia.retained_b2_grants SET enabled=false,metadata=NULL,files=NULL
 WHERE (project_id,conversation_id,id)=(p_project,p_work,p_grant)
   AND metadata IS NOT NULL AND (NOT enabled OR expires_at<=clock_timestamp());
 RETURN FOUND;
END $$;

-- Pins over canonical objects supplied privately by the operator. Neither an upload nor a
-- request-provided digest may select another version, owner statement, scope, repository or seed.
CREATE FUNCTION sophia.retained_b2_matches(p_metadata jsonb,p_files jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT (sophia.founder_build_sha256(p_metadata)='d1b8ba46b22e6b6b94dfa887d80368705534814f64f2dce863b3cebc26ca67b1'
  AND sophia.founder_build_sha256(p_files)='587a5cc148b0e4b92406981d7057d71048c29cf5556b2ba604cc200c79858e6a'
  AND starts_with(p_metadata->>'ref','refs/heads/')
  AND sophia.founder_build_isolated_branch(substr(p_metadata->>'ref',12),'main')
  AND p_files->>'source.html'=p_files->>'index.html'
  AND encode(sha256(convert_to(p_files->>'index.html','UTF8')),'hex')=p_metadata->>'entrySha256') IS TRUE
$$;

-- As in 0209, only the sole active project creator on their own open Work. Lock the
-- project before reading membership, settings or grant state, including on receipt reads.
CREATE FUNCTION sophia.lock_retained_b2_work(p_project uuid,p_work uuid,p_actor uuid)
RETURNS TABLE(membership_revision bigint,settings_revision bigint,erasure_revision bigint)
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM 1 FROM sophia.projects WHERE id=p_project AND created_by=p_actor AND archived_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RETURN; END IF;
 RETURN QUERY SELECT m.revision::bigint,s.revision::bigint,c.erasure_revision
 FROM sophia.conversations c JOIN sophia.conversation_settings s USING(project_id)
 JOIN sophia.project_members m ON (m.project_id,m.actor_id)=(c.project_id,p_actor)
 WHERE (c.project_id,c.id,c.created_by)=(p_project,p_work,p_actor)
  AND c.state='open' AND c.policy='conversation-text-v1' AND s.state='enabled' AND s.policy=c.policy
  AND m.active AND m.role='admin'
  AND NOT EXISTS(SELECT FROM sophia.project_members x WHERE x.project_id=p_project AND x.active AND x.actor_id<>p_actor)
 FOR SHARE OF c,s,m;
END $$;

CREATE FUNCTION sophia.enroll_retained_b2(p_project uuid,p_work uuid,p_actor uuid,p_expires timestamptz,
 p_metadata jsonb,p_files jsonb) RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE authority record; grant_id uuid;
BEGIN
 IF sophia.actor_id() IS NOT NULL OR NOT sophia.retained_b2_matches(p_metadata,p_files) THEN
  RAISE EXCEPTION 'Exact operator archive required' USING ERRCODE='42501'; END IF;
 SELECT * INTO authority FROM sophia.lock_retained_b2_work(p_project,p_work,p_actor);
 IF NOT FOUND OR p_expires IS NULL OR p_expires<=clock_timestamp() OR p_expires>clock_timestamp()+interval '1 hour' THEN
  RAISE EXCEPTION 'Limited owner grant required' USING ERRCODE='42501'; END IF;
 INSERT INTO sophia.retained_b2_grants(project_id,conversation_id,actor_id,membership_revision,
  settings_revision,erasure_revision,expires_at,metadata,files)
 VALUES(p_project,p_work,p_actor,authority.membership_revision,authority.settings_revision,
  authority.erasure_revision,p_expires,p_metadata,p_files) RETURNING id INTO grant_id;
 RETURN grant_id;
END $$;

CREATE FUNCTION sophia.retained_b2_seal(g sophia.retained_b2_grants,review jsonb,p_view uuid,p_key text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE transfer uuid:=gen_random_uuid(); approval uuid:=gen_random_uuid(); sealed text;
 receipt jsonb; manifest jsonb; files jsonb; pins jsonb; brief text;
BEGIN
 sealed:=to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"');
 brief:=concat_ws(E'\n',
  'Private retained B2. Owner-operated signed-in Codex subscription only. No paid fallback.',
  'This seal authorizes no execution. Require separate owner go before editing checkout or running local tests.',
  'No push, merge, publishing, deployment or provider dispatch.',
  format('Transfer %s. Owner approval %s. Review %s. Expires %s.',transfer,approval,p_view,review->>'expiresAt'),
  format('Private repository %s (ID %s). Verify exact ref %s and seed %s before editing. Leave main unchanged.',
   review->>'repository',review->>'repositoryId',review->>'ref',review->>'seedCommit'),
  format('Retained B2 %s. Manifest %s. Source package %s.',review->>'versionId',
   review->>'manifestSha256',review->>'sourcePackageSha256'),
  'Owner reason: '||(review->>'ownerStatement'),'Archived feedback: '||(review->>'feedback'),
  'Criterion: '||(review->>'criterion'),
  'Replace simulated roles and page state with authenticated roles, server-enforced transitions and durable storage.',
  'Require a nonblank chief engineer explanation before shore analyst assignment. Verify after reload in a fresh session.',
  'Preserve the exact B2 label and 24 px spacing. Use the retained behavior contract and test vectors.',
  g.files->>'brief.txt')||E'\n';
 SELECT jsonb_agg(pin ORDER BY name COLLATE "C"), jsonb_agg((pin-'bytes')||jsonb_build_object('text',body) ORDER BY name COLLATE "C")
 INTO pins,files FROM jsonb_each_text(g.files||jsonb_build_object('build-brief.txt',brief)) AS f(name,body)
 CROSS JOIN LATERAL (SELECT jsonb_build_object('path',name,'bytes',octet_length(body),
   'sha256',encode(sha256(convert_to(body,'UTF8')),'hex')) AS pin) p;
 manifest:=review||jsonb_build_object('format','sophia.retained-b2-transfer.v1','versionNumber',2,
  'origin','retained_archive','route','manual_owner_codex_subscription','effects',jsonb_build_array('edit_checkout','run_local_tests'),
  'executionAuthorized',false,'paidFallback',false,'privateConfirmed',true,'defaultBranch','main',
  'viewId',p_view,'approvalId',approval,'transferId',transfer,'sealedAt',sealed,'files',pins);
 receipt:=jsonb_build_object('transferId',transfer,'approvalId',approval,'viewId',p_view,'sealedAt',sealed,
  'sha256',sophia.founder_build_sha256(manifest));
 INSERT INTO sophia.retained_b2_transfers(grant_id,view_id,request_key,receipt,bundle)
 VALUES(g.id,p_view,p_key,receipt,jsonb_build_object('manifest',sophia.founder_build_canonical_json(manifest),
   'sha256',receipt->>'sha256','files',files));
 RETURN receipt;
END $$;

CREATE FUNCTION sophia.retained_b2_work(p_project uuid,p_work uuid,p_action text,p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE g sophia.retained_b2_grants; t sophia.retained_b2_transfers; authority record;
 actor uuid:=sophia.actor_id(); review jsonb; proof jsonb; view_id uuid; result jsonb;
BEGIN
 SELECT * INTO authority FROM sophia.lock_retained_b2_work(p_project,p_work,actor);
 IF NOT FOUND THEN RAISE EXCEPTION 'Retained review not found' USING ERRCODE='22023'; END IF;
 SELECT * INTO g FROM sophia.retained_b2_grants
 WHERE (project_id,conversation_id,actor_id)=(p_project,p_work,actor) AND enabled FOR UPDATE;
 IF NOT FOUND OR (g.membership_revision,g.settings_revision,g.erasure_revision) IS DISTINCT FROM
   (authority.membership_revision,authority.settings_revision,authority.erasure_revision)
   OR g.expires_at<=clock_timestamp() OR NOT sophia.retained_b2_matches(g.metadata,g.files) THEN
  RAISE EXCEPTION 'Retained review not found' USING ERRCODE='22023'; END IF;
 SELECT * INTO t FROM sophia.retained_b2_transfers WHERE grant_id=g.id;
 review:=g.metadata||jsonb_build_object('projectId',p_project,'conversationId',p_work,'actorId',actor,
  'grantId',g.id,'expiresAt',to_char(g.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
 proof:=jsonb_build_object('grantId',g.id,'versionId',review->>'versionId','manifestSha256',review->>'manifestSha256');
 IF p_action='read' AND p_body='{}' AND p_key IS NULL THEN
  result:=(review-'archive')||jsonb_build_object('receipt',t.receipt);
 ELSIF p_action='bundle' AND t.grant_id IS NOT NULL AND p_key IS NULL
   AND p_body=jsonb_build_object('transferId',t.receipt->>'transferId') THEN
  result:=t.bundle;
 ELSIF p_action IN ('view','seal') AND length(btrim(p_key)) BETWEEN 1 AND 160 THEN
  -- Never keep a client-supplied free-text key in the non-content history.
  p_key:=encode(sha256(convert_to(p_key,'UTF8')),'hex');
  IF p_action='view' THEN
   IF p_body IS DISTINCT FROM proof OR t.request_key=p_key THEN
    RAISE EXCEPTION 'Stale archive review' USING ERRCODE='40001'; END IF;
   SELECT id INTO view_id FROM sophia.retained_b2_views WHERE grant_id=g.id AND request_key=p_key;
   IF NOT FOUND THEN
    INSERT INTO sophia.retained_b2_views(grant_id,request_key) VALUES(g.id,p_key) RETURNING id INTO view_id;
   END IF;
   result:=jsonb_build_object('viewId',view_id,'entrySha256',review->>'entrySha256','html',g.files->>'index.html');
  ELSE
   SELECT id INTO view_id FROM sophia.retained_b2_views WHERE grant_id=g.id AND id::text=p_body->>'viewId';
   IF NOT FOUND OR p_body IS DISTINCT FROM proof||jsonb_build_object('viewId',view_id,'consent',true,
      'ownerStatement',review->>'ownerStatement','criterion',review->>'criterion')
    OR EXISTS(SELECT FROM sophia.retained_b2_views WHERE grant_id=g.id AND request_key=p_key) THEN
    RAISE EXCEPTION 'Stale archive view' USING ERRCODE='40001'; END IF;
   IF t.grant_id IS NULL THEN
    result:=sophia.retained_b2_seal(g,review,view_id,p_key);
   ELSIF (t.request_key,t.view_id)=(p_key,view_id) THEN result:=t.receipt;
   ELSE RAISE EXCEPTION 'Retained transfer already sealed' USING ERRCODE='40001';
   END IF;
  END IF;
 ELSE RAISE EXCEPTION 'Retained review not found' USING ERRCODE='22023';
 END IF;
 IF g.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Retained review not found' USING ERRCODE='22023'; END IF;
 RETURN result;
END $$;

REVOKE ALL ON FUNCTION sophia.keep_retained_b2(),sophia.retained_b2_matches(jsonb,jsonb),
 sophia.clear_retained_b2_bundle(),sophia.erase_retained_b2(),sophia.purge_retained_b2(uuid,uuid,uuid),
 sophia.lock_retained_b2_work(uuid,uuid,uuid),sophia.enroll_retained_b2(uuid,uuid,uuid,timestamptz,jsonb,jsonb),
 sophia.retained_b2_seal(sophia.retained_b2_grants,jsonb,uuid,text),
 sophia.retained_b2_work(uuid,uuid,text,text,jsonb) FROM PUBLIC,sophia_api,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.retained_b2_work(uuid,uuid,text,text,jsonb) TO sophia_api;
COMMIT;
