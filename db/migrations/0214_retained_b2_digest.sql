-- A116. Bind one signed Work approval to an exact local packet. All private material stays local.
BEGIN;
SET LOCAL search_path=pg_catalog;

-- This transition covers an unused 0213 install only. Keep the legacy state intact
-- if any older attempt needs separate operator reconciliation.
LOCK TABLE sophia.retained_b2_grants,sophia.retained_b2_views,sophia.retained_b2_transfers IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
 IF EXISTS(SELECT FROM sophia.retained_b2_grants) OR EXISTS(SELECT FROM sophia.retained_b2_views)
   OR EXISTS(SELECT FROM sophia.retained_b2_transfers) THEN
  RAISE EXCEPTION 'Retained archive history requires a separate transition' USING ERRCODE='55000';
 END IF;
END $$;

-- Removing the entry point also fences older API processes during app rollout.
DROP FUNCTION sophia.retained_b2_work(uuid,uuid,text,text,jsonb);
DROP FUNCTION sophia.enroll_retained_b2(uuid,uuid,uuid,timestamptz,jsonb,jsonb);
DROP FUNCTION sophia.purge_retained_b2(uuid,uuid,uuid);
DROP FUNCTION sophia.retained_b2_seal(sophia.retained_b2_grants,jsonb,uuid,text);
DROP FUNCTION sophia.retained_b2_matches(jsonb,jsonb);
DROP TRIGGER retained_b2_content_removed ON sophia.retained_b2_grants;
DROP TRIGGER retained_b2_work_erased ON sophia.conversations;
DROP FUNCTION sophia.clear_retained_b2_bundle();
DROP FUNCTION sophia.erase_retained_b2();
ALTER TABLE sophia.retained_b2_grants DROP COLUMN metadata, DROP COLUMN files, ADD CHECK(NOT enabled);
ALTER TABLE sophia.retained_b2_transfers DROP COLUMN bundle;
CREATE OR REPLACE FUNCTION sophia.keep_retained_b2() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 RAISE EXCEPTION 'Retired transfer evidence is immutable' USING ERRCODE='55000';
END $$;

CREATE TABLE sophia.retained_b2_digest_grants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 project_id uuid NOT NULL, conversation_id uuid NOT NULL, actor_id uuid NOT NULL,
 version_id uuid NOT NULL, package_sha256 text NOT NULL CHECK(package_sha256 ~ '^[0-9a-f]{64}$'),
 audience_revision bigint NOT NULL, membership_revision bigint NOT NULL,
 settings_revision bigint NOT NULL, erasure_revision bigint NOT NULL,
 expires_at timestamptz NOT NULL, enabled boolean NOT NULL DEFAULT true,
 UNIQUE(project_id,conversation_id),
 FOREIGN KEY(project_id,conversation_id) REFERENCES sophia.conversations(project_id,id)
);
CREATE TABLE sophia.retained_b2_digest_views (
 grant_id uuid PRIMARY KEY REFERENCES sophia.retained_b2_digest_grants(id),
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 request_key text NOT NULL CHECK(request_key ~ '^[0-9a-f]{64}$'),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(grant_id,id)
);
CREATE TABLE sophia.retained_b2_digest_approvals (
 grant_id uuid PRIMARY KEY, view_id uuid NOT NULL,
 approval_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 transfer_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
 request_key text NOT NULL CHECK(request_key ~ '^[0-9a-f]{64}$'),
 sealed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 consent boolean NOT NULL CHECK(consent),
 FOREIGN KEY(grant_id,view_id) REFERENCES sophia.retained_b2_digest_views(grant_id,id)
);
ALTER TABLE sophia.retained_b2_digest_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.retained_b2_digest_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.retained_b2_digest_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.retained_b2_digest_grants,sophia.retained_b2_digest_views,sophia.retained_b2_digest_approvals
 FROM PUBLIC,sophia_api,sophia_worker;

-- Close may only withdraw a window. Only Work erasure can remove its evidence.
CREATE FUNCTION sophia.keep_retained_b2_digest() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE target_grant uuid;
BEGIN
 IF TG_OP='UPDATE' AND TG_TABLE_NAME='retained_b2_digest_grants' THEN
  IF OLD.enabled AND NOT NEW.enabled AND to_jsonb(NEW)=to_jsonb(OLD)||'{"enabled":false}'::jsonb THEN
   RETURN NEW;
  END IF;
 ELSIF TG_OP='DELETE' THEN
  IF TG_TABLE_NAME='retained_b2_digest_grants' THEN target_grant:=OLD.id;
  ELSE target_grant:=OLD.grant_id;
  END IF;
  IF EXISTS(SELECT FROM sophia.retained_b2_digest_grants g
    JOIN sophia.conversations c ON (c.project_id,c.id)=(g.project_id,g.conversation_id)
    WHERE g.id=target_grant AND c.state='erased') THEN
   RETURN OLD;
  END IF;
 END IF;
 RAISE EXCEPTION 'Digest approval evidence is immutable' USING ERRCODE='55000';
END $$;
CREATE TRIGGER retained_b2_digest_grant_kept BEFORE UPDATE OR DELETE ON sophia.retained_b2_digest_grants
 FOR EACH ROW EXECUTE FUNCTION sophia.keep_retained_b2_digest();
CREATE TRIGGER retained_b2_digest_view_kept BEFORE UPDATE OR DELETE ON sophia.retained_b2_digest_views
 FOR EACH ROW EXECUTE FUNCTION sophia.keep_retained_b2_digest();
CREATE TRIGGER retained_b2_digest_approval_kept BEFORE UPDATE OR DELETE ON sophia.retained_b2_digest_approvals
 FOR EACH ROW EXECUTE FUNCTION sophia.keep_retained_b2_digest();
CREATE TRIGGER retained_b2_digest_grant_not_truncated BEFORE TRUNCATE ON sophia.retained_b2_digest_grants
 FOR EACH STATEMENT EXECUTE FUNCTION sophia.keep_retained_b2_digest();
CREATE TRIGGER retained_b2_digest_view_not_truncated BEFORE TRUNCATE ON sophia.retained_b2_digest_views
 FOR EACH STATEMENT EXECUTE FUNCTION sophia.keep_retained_b2_digest();
CREATE TRIGGER retained_b2_digest_approval_not_truncated BEFORE TRUNCATE ON sophia.retained_b2_digest_approvals
 FOR EACH STATEMENT EXECUTE FUNCTION sophia.keep_retained_b2_digest();

CREATE FUNCTION sophia.erase_retained_b2_digest() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE target_grant uuid;
BEGIN
 SELECT id INTO target_grant FROM sophia.retained_b2_digest_grants
 WHERE (project_id,conversation_id)=(NEW.project_id,NEW.id) FOR UPDATE;
 DELETE FROM sophia.retained_b2_digest_approvals a WHERE a.grant_id=target_grant;
 DELETE FROM sophia.retained_b2_digest_views v WHERE v.grant_id=target_grant;
 DELETE FROM sophia.retained_b2_digest_grants WHERE id=target_grant;
 RETURN NEW;
END $$;
CREATE TRIGGER retained_b2_digest_work_erased AFTER UPDATE OF state ON sophia.conversations
 FOR EACH ROW WHEN (NEW.state='erased' AND OLD.state IS DISTINCT FROM NEW.state)
 EXECUTE FUNCTION sophia.erase_retained_b2_digest();

-- The packet pin covers the exact bytes verified on the owner's device. Independent
-- pins bind enrollment and every signed request to the exact Work, actor and B2 revision.
CREATE FUNCTION sophia.retained_b2_digest_matches(p_project uuid,p_work uuid,p_actor uuid,p_version uuid,p_digest text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT (p_digest='f4c548f2d8ba2f94bec4e9a5252879b016c2ff03131ba249844996f359a33b8b'
  AND encode(sha256(convert_to(p_project::text||':'||p_work::text,'UTF8')),'hex')='5f650d29c11f2271bd21b9722e7a64e42359363bf90e6942a78b45b7d4b4acda'
  AND encode(sha256(convert_to(p_actor::text,'UTF8')),'hex')='e7ec9fd2b36fdd7d285c7bc87e4330dcd305fb5d673101b001808926d76f24b7'
  AND encode(sha256(convert_to(p_version::text,'UTF8')),'hex')='7decde772b226905a83b38e8fbc6d91828943a96fc69be81a58cb45d23b504a2') IS TRUE
$$;

CREATE FUNCTION sophia.enroll_retained_b2_digest(p_project uuid,p_work uuid,p_actor uuid,p_expires timestamptz,
 p_version uuid,p_digest text) RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE authority record; grant_id uuid; audience bigint;
BEGIN
 IF sophia.actor_id() IS NOT NULL OR NOT sophia.retained_b2_digest_matches(p_project,p_work,p_actor,p_version,p_digest) THEN
  RAISE EXCEPTION 'Exact digest enrollment required' USING ERRCODE='42501'; END IF;
 SELECT * INTO authority FROM sophia.lock_retained_b2_work(p_project,p_work,p_actor);
 IF NOT FOUND OR p_expires IS NULL OR p_expires<=clock_timestamp() OR p_expires>clock_timestamp()+interval '1 hour' THEN
  RAISE EXCEPTION 'Limited owner grant required' USING ERRCODE='42501'; END IF;
 SELECT audience_revision INTO audience FROM sophia.projects WHERE id=p_project;
 INSERT INTO sophia.retained_b2_digest_grants(project_id,conversation_id,actor_id,version_id,package_sha256,
  audience_revision,membership_revision,settings_revision,erasure_revision,expires_at)
 VALUES(p_project,p_work,p_actor,p_version,p_digest,audience,authority.membership_revision,authority.settings_revision,
  authority.erasure_revision,p_expires) RETURNING id INTO grant_id;
 RETURN grant_id;
END $$;

CREATE FUNCTION sophia.close_retained_b2_digest(p_project uuid,p_work uuid,p_grant uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN
  RAISE EXCEPTION 'Operator required' USING ERRCODE='42501'; END IF;
 UPDATE sophia.retained_b2_digest_grants SET enabled=false
 WHERE (project_id,conversation_id,id)=(p_project,p_work,p_grant) AND enabled;
 RETURN FOUND;
END $$;

CREATE FUNCTION sophia.retained_b2_digest_work(p_project uuid,p_work uuid,p_action text,p_key text,p_body jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE g sophia.retained_b2_digest_grants; v sophia.retained_b2_digest_views; a sophia.retained_b2_digest_approvals;
 authority record; actor uuid:=sophia.actor_id(); audience bigint; proof jsonb; receipt jsonb;
BEGIN
 SELECT * INTO authority FROM sophia.lock_retained_b2_work(p_project,p_work,actor);
 IF NOT FOUND THEN RAISE EXCEPTION 'Retained review not found' USING ERRCODE='22023'; END IF;
 SELECT audience_revision INTO audience FROM sophia.projects WHERE id=p_project;
 SELECT * INTO g FROM sophia.retained_b2_digest_grants
 WHERE (project_id,conversation_id,actor_id)=(p_project,p_work,actor) AND enabled FOR UPDATE;
 IF NOT FOUND OR g.audience_revision<>audience OR (g.membership_revision,g.settings_revision,g.erasure_revision) IS DISTINCT FROM
   (authority.membership_revision,authority.settings_revision,authority.erasure_revision)
   OR g.expires_at<=clock_timestamp()
   OR NOT sophia.retained_b2_digest_matches(p_project,p_work,actor,g.version_id,g.package_sha256) THEN
  RAISE EXCEPTION 'Retained review not found' USING ERRCODE='22023'; END IF;

 SELECT * INTO v FROM sophia.retained_b2_digest_views WHERE grant_id=g.id;
 SELECT * INTO a FROM sophia.retained_b2_digest_approvals WHERE grant_id=g.id;
 proof:=jsonb_build_object('versionId',g.version_id,'packageSha256',g.package_sha256);
 IF p_action='read' AND p_body='{}' AND p_key IS NULL THEN
  NULL;
 ELSIF p_action='view' AND length(p_key)=64 AND p_key ~ '^[0-9a-f]{64}$' THEN
  IF p_body IS DISTINCT FROM proof OR (v.id IS NOT NULL AND v.request_key<>p_key) THEN
   RAISE EXCEPTION 'Stale digest review' USING ERRCODE='40001'; END IF;
  IF v.id IS NULL THEN
   INSERT INTO sophia.retained_b2_digest_views(grant_id,request_key) VALUES(g.id,p_key) RETURNING * INTO v;
  END IF;
 ELSIF p_action='seal' AND length(p_key)=64 AND p_key ~ '^[0-9a-f]{64}$' THEN
  IF v.id IS NULL OR v.request_key=p_key OR p_body IS DISTINCT FROM
    proof||jsonb_build_object('viewId',v.id,'consent',true) THEN
   RAISE EXCEPTION 'Stale digest consent' USING ERRCODE='40001'; END IF;
  IF a.grant_id IS NULL THEN
   INSERT INTO sophia.retained_b2_digest_approvals(grant_id,view_id,request_key,consent)
   VALUES(g.id,v.id,p_key,true) RETURNING * INTO a;
  ELSIF a.request_key<>p_key THEN
   RAISE EXCEPTION 'Digest approval already sealed' USING ERRCODE='40001';
  END IF;
 ELSE RAISE EXCEPTION 'Retained review not found' USING ERRCODE='22023';
 END IF;

 IF g.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'Retained review not found' USING ERRCODE='22023'; END IF;
 IF p_action='view' THEN RETURN jsonb_build_object('viewId',v.id); END IF;
 IF a.grant_id IS NOT NULL THEN
  receipt:=jsonb_build_object('transferId',a.transfer_id,'approvalId',a.approval_id,'viewId',a.view_id,
   'sealedAt',to_char(a.sealed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'packageSha256',g.package_sha256);
 END IF;
 IF p_action='seal' THEN RETURN receipt; END IF;
 RETURN proof||jsonb_build_object('viewed',v.id IS NOT NULL,'receipt',receipt,
  'expiresAt',to_char(g.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
END $$;

REVOKE ALL ON FUNCTION sophia.keep_retained_b2_digest(),sophia.erase_retained_b2_digest(),
 sophia.retained_b2_digest_matches(uuid,uuid,uuid,uuid,text),
 sophia.enroll_retained_b2_digest(uuid,uuid,uuid,timestamptz,uuid,text),
 sophia.close_retained_b2_digest(uuid,uuid,uuid),
 sophia.retained_b2_digest_work(uuid,uuid,text,text,jsonb) FROM PUBLIC,sophia_api,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.retained_b2_digest_work(uuid,uuid,text,text,jsonb) TO sophia_api;
COMMIT;
