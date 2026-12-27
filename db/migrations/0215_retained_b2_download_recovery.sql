-- A117. One download-only recovery for an exact, closed B2 consent. No enrollment of data.
BEGIN;
SET LOCAL search_path=pg_catalog;

CREATE TABLE sophia.retained_b2_digest_recoveries (
 grant_id uuid PRIMARY KEY REFERENCES sophia.retained_b2_digest_approvals(grant_id) ON DELETE CASCADE,
 transfer_id uuid NOT NULL UNIQUE,
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 enabled boolean NOT NULL DEFAULT true,
 request_key text CONSTRAINT retained_b2_recovery_request_key_check CHECK(request_key ~ '^[0-9a-f]{64}$'),
 consumed_at timestamptz,
 CONSTRAINT retained_b2_recovery_window_check CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes'),
 CONSTRAINT retained_b2_recovery_claim_shape_check CHECK((request_key IS NULL)=(consumed_at IS NULL)),
 CONSTRAINT retained_b2_recovery_claim_time_check CHECK(consumed_at>=issued_at AND consumed_at<expires_at)
);
ALTER TABLE sophia.retained_b2_digest_recoveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.retained_b2_digest_recoveries FROM PUBLIC,sophia_api,sophia_worker;

CREATE FUNCTION sophia.keep_retained_b2_recovery() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.enabled THEN
  IF NOT NEW.enabled AND to_jsonb(NEW)=to_jsonb(OLD)||'{"enabled":false}'::jsonb THEN
   RETURN NEW;
  END IF;
  IF OLD.request_key IS NULL AND NEW.request_key IS NOT NULL AND NEW.consumed_at IS NOT NULL
   AND to_jsonb(NEW)-ARRAY['request_key','consumed_at']=to_jsonb(OLD)-ARRAY['request_key','consumed_at'] THEN
   RETURN NEW;
  END IF;
 ELSIF TG_OP='DELETE' THEN
  -- The stock Work erasure removes the approval first and cascades to its recovery.
  IF EXISTS(SELECT FROM sophia.retained_b2_digest_grants g
    JOIN sophia.conversations c ON (c.project_id,c.id)=(g.project_id,g.conversation_id)
    WHERE g.id=OLD.grant_id AND c.state='erased') THEN
   RETURN OLD;
  END IF;
 END IF;
 RAISE EXCEPTION 'Download recovery evidence is immutable' USING ERRCODE='55000';
END $$;
CREATE TRIGGER retained_b2_recovery_kept BEFORE UPDATE OR DELETE ON sophia.retained_b2_digest_recoveries
 FOR EACH ROW EXECUTE FUNCTION sophia.keep_retained_b2_recovery();
CREATE TRIGGER retained_b2_recovery_not_truncated BEFORE TRUNCATE ON sophia.retained_b2_digest_recoveries
 FOR EACH STATEMENT EXECUTE FUNCTION sophia.keep_retained_b2_recovery();

-- Share the original project/Work lock order and preserve the original audience and authority.
CREATE FUNCTION sophia.lock_retained_b2_closed_grant(p_project uuid,p_work uuid,p_actor uuid)
RETURNS sophia.retained_b2_digest_grants LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE g sophia.retained_b2_digest_grants; authority record; audience bigint;
BEGIN
 SELECT * INTO authority FROM sophia.lock_retained_b2_work(p_project,p_work,p_actor);
 IF NOT FOUND THEN RAISE EXCEPTION 'Retained download recovery not found' USING ERRCODE='22023'; END IF;
 SELECT audience_revision INTO audience FROM sophia.projects WHERE id=p_project;
 SELECT * INTO g FROM sophia.retained_b2_digest_grants
 WHERE (project_id,conversation_id,actor_id)=(p_project,p_work,p_actor) AND NOT enabled FOR UPDATE;
 IF NOT FOUND OR g.audience_revision IS DISTINCT FROM audience
  OR (g.membership_revision,g.settings_revision,g.erasure_revision) IS DISTINCT FROM
   (authority.membership_revision,authority.settings_revision,authority.erasure_revision)
  OR NOT sophia.retained_b2_digest_matches(p_project,p_work,p_actor,g.version_id,g.package_sha256) THEN
  RAISE EXCEPTION 'Retained download recovery not found' USING ERRCODE='22023';
 END IF;
 RETURN g;
END $$;

CREATE FUNCTION sophia.retained_b2_recovery_approval(g sophia.retained_b2_digest_grants)
RETURNS sophia.retained_b2_digest_approvals LANGUAGE plpgsql STABLE SET search_path=pg_catalog,sophia AS $$
DECLARE a sophia.retained_b2_digest_approvals;
BEGIN
 SELECT a1.* INTO a FROM sophia.retained_b2_digest_approvals a1
 JOIN sophia.retained_b2_digest_views v ON (v.grant_id,v.id)=(a1.grant_id,a1.view_id)
 WHERE a1.grant_id=g.id AND a1.consent AND v.issued_at<=a1.sealed_at AND a1.sealed_at<g.expires_at;
 IF NOT FOUND THEN RAISE EXCEPTION 'Retained download recovery not found' USING ERRCODE='22023'; END IF;
 RETURN a;
END $$;

CREATE FUNCTION sophia.enroll_retained_b2_recovery(p_project uuid,p_work uuid,p_grant uuid,p_transfer uuid,p_expires timestamptz)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE owner_id uuid; g sophia.retained_b2_digest_grants; a sophia.retained_b2_digest_approvals; issued timestamptz;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Operator required' USING ERRCODE='42501'; END IF;
 SELECT created_by INTO owner_id FROM sophia.projects WHERE id=p_project;
 g:=sophia.lock_retained_b2_closed_grant(p_project,p_work,owner_id);
 a:=sophia.retained_b2_recovery_approval(g);
 issued:=clock_timestamp();
 IF g.id IS DISTINCT FROM p_grant OR a.transfer_id IS DISTINCT FROM p_transfer
   OR p_expires IS NULL OR p_expires<=issued OR p_expires>issued+interval '15 minutes' THEN
  RAISE EXCEPTION 'Exact, limited download recovery required' USING ERRCODE='42501';
 END IF;
 INSERT INTO sophia.retained_b2_digest_recoveries(grant_id,transfer_id,issued_at,expires_at)
 VALUES(g.id,a.transfer_id,issued,p_expires);
 RETURN true;
END $$;

CREATE FUNCTION sophia.close_retained_b2_recovery(p_project uuid,p_work uuid,p_grant uuid,p_transfer uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Operator required' USING ERRCODE='42501'; END IF;
 UPDATE sophia.retained_b2_digest_recoveries r SET enabled=false
 FROM sophia.retained_b2_digest_grants g
 WHERE g.id=r.grant_id AND (g.project_id,g.conversation_id,g.id,r.transfer_id)=(p_project,p_work,p_grant,p_transfer)
   AND NOT g.enabled AND r.enabled;
 RETURN FOUND;
END $$;

CREATE FUNCTION sophia.retained_b2_recovery_work(p_project uuid,p_work uuid,p_action text,p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE g sophia.retained_b2_digest_grants; a sophia.retained_b2_digest_approvals;
 r sophia.retained_b2_digest_recoveries; result jsonb; observed timestamptz;
BEGIN
 g:=sophia.lock_retained_b2_closed_grant(p_project,p_work,sophia.actor_id());
 a:=sophia.retained_b2_recovery_approval(g);
 SELECT * INTO r FROM sophia.retained_b2_digest_recoveries
 WHERE (grant_id,transfer_id)=(g.id,a.transfer_id) AND enabled FOR UPDATE;
 IF NOT FOUND OR r.expires_at<=clock_timestamp() THEN
  RAISE EXCEPTION 'Retained download recovery not found' USING ERRCODE='22023';
 END IF;
 result:=jsonb_build_object('versionId',g.version_id,'packageSha256',g.package_sha256,
  'recoveryExpiresAt',to_char(r.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
 IF p_action='read' AND p_key IS NULL THEN
  RETURN result||jsonb_build_object('consumed',r.request_key IS NOT NULL);
 ELSIF p_action='consume' AND p_key ~ '^[0-9a-f]{64}$' THEN
  IF r.request_key IS NOT NULL AND r.request_key<>p_key THEN
   RAISE EXCEPTION 'Download recovery already consumed' USING ERRCODE='40001';
  END IF;
  observed:=clock_timestamp();
  IF observed>=r.expires_at THEN RAISE EXCEPTION 'Retained download recovery not found' USING ERRCODE='22023'; END IF;
  IF r.request_key IS NULL THEN
   UPDATE sophia.retained_b2_digest_recoveries SET request_key=p_key,consumed_at=observed WHERE grant_id=g.id;
  END IF;
 ELSE
  RAISE EXCEPTION 'Retained download recovery not found' USING ERRCODE='22023';
 END IF;
 IF r.expires_at<=clock_timestamp() THEN
  RAISE EXCEPTION 'Retained download recovery not found' USING ERRCODE='22023';
 END IF;
 RETURN result||jsonb_build_object(
  'viewed',true,'expiresAt',to_char(g.expires_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
  'receipt',jsonb_build_object('transferId',a.transfer_id,'approvalId',a.approval_id,'viewId',a.view_id,
   'sealedAt',to_char(a.sealed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'packageSha256',g.package_sha256));
END $$;

REVOKE ALL ON FUNCTION sophia.keep_retained_b2_recovery(),sophia.lock_retained_b2_closed_grant(uuid,uuid,uuid),
 sophia.retained_b2_recovery_approval(sophia.retained_b2_digest_grants),
 sophia.enroll_retained_b2_recovery(uuid,uuid,uuid,uuid,timestamptz),
 sophia.close_retained_b2_recovery(uuid,uuid,uuid,uuid),
 sophia.retained_b2_recovery_work(uuid,uuid,text,text) FROM PUBLIC,sophia_api,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.retained_b2_recovery_work(uuid,uuid,text,text) TO sophia_api;
COMMIT;
