-- Bind the Finch service route to one explicitly enrolled existing Work and one ordinary grant lineage.
-- Historical conversation execution, reservation receipts and cleanup keep their stock entry points.
BEGIN;
SET LOCAL search_path=pg_catalog;

CREATE TABLE sophia.conversation_finch_scope (
 project_id uuid NOT NULL, conversation_id uuid NOT NULL, actor_id uuid NOT NULL,
 lineage_id uuid NOT NULL, grant_revision bigint NOT NULL,
 membership_revision bigint NOT NULL, settings_revision bigint NOT NULL,
 executor_digest text NOT NULL CHECK (executor_digest ~ '^[0-9a-f]{64}$'),
 PRIMARY KEY (project_id,lineage_id)
);
CREATE TABLE sophia.conversation_finch_admissions (
 project_id uuid NOT NULL, reply_id uuid NOT NULL, lineage_id uuid NOT NULL,
 PRIMARY KEY (project_id,reply_id),
 FOREIGN KEY (project_id,lineage_id) REFERENCES sophia.conversation_finch_scope(project_id,lineage_id)
);
ALTER TABLE sophia.conversation_finch_scope ENABLE ROW LEVEL SECURITY;
ALTER TABLE sophia.conversation_finch_admissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sophia.conversation_finch_scope,sophia.conversation_finch_admissions FROM PUBLIC,sophia_api,sophia_worker;

CREATE FUNCTION sophia.conversation_finch_binding_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 RAISE EXCEPTION 'Finch Work binding is immutable' USING ERRCODE='55000';
END $$;
CREATE TRIGGER conversation_finch_scope_kept BEFORE UPDATE OR DELETE ON sophia.conversation_finch_scope
 FOR EACH ROW EXECUTE FUNCTION sophia.conversation_finch_binding_kept();
CREATE TRIGGER conversation_finch_scope_not_truncated BEFORE TRUNCATE ON sophia.conversation_finch_scope
 FOR EACH STATEMENT EXECUTE FUNCTION sophia.conversation_finch_binding_kept();
CREATE TRIGGER conversation_finch_admission_kept BEFORE UPDATE OR DELETE ON sophia.conversation_finch_admissions
 FOR EACH ROW EXECUTE FUNCTION sophia.conversation_finch_binding_kept();
CREATE TRIGGER conversation_finch_admission_not_truncated BEFORE TRUNCATE ON sophia.conversation_finch_admissions
 FOR EACH STATEMENT EXECUTE FUNCTION sophia.conversation_finch_binding_kept();

-- Owner-only, in the same transaction as the first enabled service grant and exact service pin.
-- Each binding is a one-episode record, never reassigned when its ordinary grant is stopped.
CREATE FUNCTION sophia.conversation_bind_finch_work(p_project uuid,p_conversation uuid,p_actor uuid,
 p_lineage uuid,p_revision bigint,p_executor text) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE g sophia.conversation_grants; mr bigint; sr bigint;
BEGIN
 IF sophia.actor_id() IS NOT NULL THEN RAISE EXCEPTION 'Finch Work needs the operator' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 SELECT * INTO g FROM sophia.conversation_grants WHERE project_id=p_project AND current FOR UPDATE;
 IF (g.lineage_id=p_lineage AND g.grant_revision=p_revision AND g.execution='service'
    AND g.route_id='conversation-service-finch-sol-medium-v1' AND g.executor_artifact_digest=p_executor
    AND g.state='enabled' AND g.expires_at>clock_timestamp() AND g.unit='usd'
    AND g.max_calls_per_reply=1 AND g.total_call_cap=1
    AND g.spent_calls=0 AND g.reserved_calls=0 AND g.uncertain_calls=0
    AND (SELECT count(*)=1 AND coalesce(bool_and(s.actor_id=p_actor),false) FROM sophia.conversation_grant_subjects s
      WHERE (s.project_id,s.lineage_id)=(p_project,p_lineage))) IS NOT TRUE THEN
  RAISE EXCEPTION 'Finch Work needs the exact unused service grant' USING ERRCODE='42501'; END IF;
 SELECT m.revision,s.revision INTO mr,sr FROM sophia.projects p
 JOIN sophia.conversations c ON c.project_id=p.id
 JOIN sophia.project_members m ON (m.project_id,m.actor_id)=(p.id,p.created_by)
 JOIN sophia.conversation_settings s ON s.project_id=p.id
 WHERE (p.id,p.created_by,c.id,c.created_by)=(p_project,p_actor,p_conversation,p_actor)
   AND p.archived_at IS NULL AND c.state='open' AND c.policy='conversation-text-v1'
   AND m.active AND m.role='admin' AND s.state='enabled' AND s.policy=c.policy
   AND NOT EXISTS (SELECT FROM sophia.project_members x WHERE x.project_id=p.id AND x.active AND x.actor_id<>p_actor);
 IF NOT FOUND THEN RAISE EXCEPTION 'Finch Work must be open for its sole owner' USING ERRCODE='42501'; END IF;
 INSERT INTO sophia.conversation_finch_scope(project_id,conversation_id,actor_id,lineage_id,grant_revision,
  membership_revision,settings_revision,executor_digest)
 VALUES(p_project,p_conversation,p_actor,p_lineage,p_revision,mr,sr,p_executor);
END $$;

CREATE FUNCTION sophia.conversation_finch_scope_matches(g sophia.conversation_grants,p_work uuid,p_actor uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS (SELECT FROM sophia.conversation_finch_scope b
   JOIN sophia.projects p ON (p.id,p.created_by)=(b.project_id,b.actor_id)
   JOIN sophia.conversations c ON (c.project_id,c.id,c.created_by)=(b.project_id,b.conversation_id,b.actor_id)
   JOIN sophia.project_members m ON (m.project_id,m.actor_id,m.revision)=(b.project_id,b.actor_id,b.membership_revision)
   JOIN sophia.conversation_settings cfg ON (cfg.project_id,cfg.revision)=(b.project_id,b.settings_revision)
   JOIN sophia.conversation_grant_subjects s ON (s.project_id,s.lineage_id,s.actor_id)=(b.project_id,b.lineage_id,b.actor_id)
   WHERE (b.project_id,b.conversation_id,b.actor_id,b.lineage_id,b.grant_revision,b.executor_digest)=
     (g.project_id,p_work,p_actor,g.lineage_id,g.grant_revision,g.executor_artifact_digest)
    AND g.current AND g.execution='service' AND g.route_id='conversation-service-finch-sol-medium-v1'
    AND g.unit='usd' AND g.max_calls_per_reply=1 AND g.total_call_cap=1
    AND p.archived_at IS NULL AND c.state='open' AND c.policy='conversation-text-v1'
    AND m.active AND m.role='admin' AND cfg.policy=c.policy AND cfg.state='enabled'
    AND NOT EXISTS(SELECT FROM sophia.project_members x WHERE x.project_id=b.project_id AND x.active AND x.actor_id<>b.actor_id)
    AND NOT EXISTS(SELECT FROM sophia.conversation_grant_subjects x WHERE (x.project_id,x.lineage_id)=(b.project_id,b.lineage_id)
      AND x.actor_id<>b.actor_id))
$$;

-- Keep exact admission bound across ordinary grant replacement. For final execution also require
-- the stock immutable dispatch provenance. No check runs on a Stop, retirement or settled receipt.
CREATE FUNCTION sophia.conversation_finch_reply_current(r sophia.conversation_replies,p_stage text,p_command uuid) RETURNS boolean
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE g sophia.conversation_grants; bound uuid; sent sophia.conversation_dispatch_provenance;
BEGIN
 SELECT lineage_id INTO bound FROM sophia.conversation_finch_admissions WHERE (project_id,reply_id)=(r.project_id,r.id);
 SELECT * INTO g FROM sophia.conversation_grants WHERE project_id=r.project_id AND current;
 IF p_stage<>'dispatch' THEN
  SELECT * INTO sent FROM sophia.conversation_dispatch_provenance
  WHERE (project_id,reply_id)=(r.project_id,r.id) AND (p_command IS NULL OR runtime_command_id=p_command);
 END IF;
 IF bound IS NULL AND g.route_id IS DISTINCT FROM 'conversation-service-finch-sol-medium-v1'
     AND sent.route_id IS DISTINCT FROM 'conversation-service-finch-sol-medium-v1' THEN RETURN true; END IF;
 -- Dispatch and the runtime already hold the project lock. Lock the grant against concurrent retirement.
 SELECT * INTO g FROM sophia.conversation_grants WHERE project_id=r.project_id AND current FOR SHARE;
 RETURN (bound=g.lineage_id AND g.state='enabled' AND g.expires_at>clock_timestamp()
   AND sophia.conversation_finch_scope_matches(g,r.conversation_id,r.asked_by)
   AND (p_stage='dispatch' OR (sent.lineage_id,sent.execution,sent.route_id,sent.executor_artifact_digest)=
     (g.lineage_id,g.execution,g.route_id,g.executor_artifact_digest))) IS TRUE;
END $$;

-- This is the first-reservation seam, inside conversation_reserve's existing grant lock. The enrolled
-- grant is immutable and allows one ordinal, so existing reservation receipts can still replay as receipts.
CREATE FUNCTION sophia.conversation_finch_reservation_scope() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE r sophia.conversation_replies;
BEGIN
 SELECT * INTO STRICT r FROM sophia.conversation_replies WHERE (project_id,id)=(NEW.project_id,NEW.reply_id);
 IF NOT sophia.conversation_finch_reply_current(r,'reserve',NULL) THEN
  RAISE EXCEPTION 'Finch reply authority unavailable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER conversation_finch_reservation_scope BEFORE INSERT ON sophia.conversation_reply_allowances
 FOR EACH ROW EXECUTE FUNCTION sophia.conversation_finch_reservation_scope();

REVOKE ALL ON FUNCTION sophia.conversation_finch_binding_kept(),
 sophia.conversation_bind_finch_work(uuid,uuid,uuid,uuid,bigint,text),
 sophia.conversation_finch_scope_matches(sophia.conversation_grants,uuid,uuid),
 sophia.conversation_finch_reply_current(sophia.conversation_replies,text,uuid),
 sophia.conversation_finch_reservation_scope() FROM PUBLIC,sophia_api,sophia_worker;

-- Keep the existing readiness calculus in one private function. The project-only call cannot
-- advertise a Finch grant without a Work address. Existing callers retain the original ACL.
DO $$
DECLARE d text:=pg_get_functiondef('sophia.conversation_ask_capability(uuid)'::regprocedure);
 seam constant text:=' IF g.lineage_id IS NULL OR NOT EXISTS';
BEGIN
 IF md5(d)<>'f8c4cdcf095f1178869bfc0f1abaaf31' OR cardinality(string_to_array(d,seam))<>2 THEN
  RAISE EXCEPTION 'Finch Work capability predecessor changed'; END IF;
 d:=replace(d,'sophia.conversation_ask_capability(p_project uuid)',
   'sophia.conversation_reply_capability_for(p_project uuid, p_work uuid, p_finch_only boolean)');
 d:=replace(d,' THEN RAISE EXCEPTION ''Not permitted'' USING ERRCODE=''42501''; END IF;',
   ' THEN IF p_finch_only THEN RETURN ''replies_not_enabled''; END IF; RAISE EXCEPTION ''Not permitted'' USING ERRCODE=''42501''; END IF;');
 EXECUTE replace(d,seam,$code$ IF g.route_id='conversation-service-finch-sol-medium-v1' THEN
  IF NOT sophia.conversation_finch_scope_matches(g,p_work,actor) THEN RETURN 'replies_not_enabled'; END IF;
 ELSIF p_finch_only THEN RETURN 'replies_not_enabled'; END IF;
$code$||seam);
END $$;
CREATE OR REPLACE FUNCTION sophia.conversation_ask_capability(p_project uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.conversation_reply_capability_for(p_project,NULL,false)
$$;
CREATE FUNCTION sophia.conversation_finch_reply_capability(p_project uuid,p_conversation uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.conversation_reply_capability_for(p_project,p_conversation,true)
$$;

-- The API chooses this entry for the signed Finch Work. The stock writer still checks and replays
-- the original request before conversation_ask can inspect the fresh request's required route.
CREATE FUNCTION sophia.send_finch_conversation_message(p_conversation uuid,p_key text,p_text text,p_name text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE prior text:=current_setting('sophia.finch_reply_work',true); answer jsonb;
BEGIN
 IF p_conversation IS NULL THEN RAISE EXCEPTION 'Finch reply authority unavailable' USING ERRCODE='42501'; END IF;
 PERFORM set_config('sophia.finch_reply_work',p_conversation::text,true);
 answer:=sophia.send_conversation_message(p_conversation,p_key,p_text,true,p_name);
 PERFORM set_config('sophia.finch_reply_work',coalesce(prior,''),true);
 RETURN answer;
END $$;

-- Distinguish a Finch send from an ordinary Ask with the same key and text. The display name, as
-- with stock Send, is saved only for a new message and is never part of request equality.
CREATE FUNCTION sophia.conversation_finch_send_semantic(p_conversation uuid,p_body text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,sophia AS $$
 SELECT jsonb_build_object('operation','send','subject','conversation_finch_work.v1','conversationId',p_conversation,
   'textSha256',sophia.conversation_digest(p_body),'askSophia',true)
$$;

CREATE FUNCTION sophia.recover_finch_conversation_message(p_conversation uuid,p_key text,p_text text,p_name text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE actor uuid:=sophia.actor_id(); c sophia.conversations; answer jsonb;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'Not permitted' USING ERRCODE='42501'; END IF;
 -- Same project and Work locks as Send. A prior writer must finish before a key can be absent.
 c:=sophia.conversation_locked(p_conversation);
 PERFORM sophia.conversation_writer(c.project_id);
 IF NOT EXISTS(SELECT FROM sophia.conversation_finch_scope b
   JOIN sophia.projects p ON (p.id,p.created_by)=(b.project_id,b.actor_id)
   WHERE (b.project_id,b.conversation_id,b.actor_id)=(c.project_id,c.id,actor)
     AND p.archived_at IS NULL AND c.created_by=actor AND c.policy='conversation-text-v1') THEN
  RAISE EXCEPTION 'Finch reply authority unavailable' USING ERRCODE='42501'; END IF;
 -- Use the stock prior lookup for conflict and withdrawal behavior, even after the grant has
 -- expired, stopped or been replaced. A miss returns NULL and never continues into admission.
 answer:=sophia.conversation_prior(c.project_id,p_key,'send',
   sophia.conversation_finch_send_semantic(c.id,sophia.conversation_text(p_text,4000)));
 IF c.state<>'open' THEN RAISE EXCEPTION 'Conversation not found' USING ERRCODE='22023'; END IF;
 RETURN answer;
END $$;

REVOKE ALL ON FUNCTION sophia.conversation_reply_capability_for(uuid,uuid,boolean),
 sophia.conversation_finch_reply_capability(uuid,uuid),sophia.send_finch_conversation_message(uuid,text,text,text),
 sophia.conversation_finch_send_semantic(uuid,text),sophia.recover_finch_conversation_message(uuid,text,text,text)
 FROM PUBLIC,sophia_api,sophia_worker;
GRANT EXECUTE ON FUNCTION sophia.conversation_finch_reply_capability(uuid,uuid),
 sophia.send_finch_conversation_message(uuid,text,text,text),sophia.recover_finch_conversation_message(uuid,text,text,text)
 TO sophia_api;

-- Patch reviewed predecessor bodies without altering their ownership, grants or unrelated branches.
DO $$
DECLARE v record; d text;
BEGIN
 FOR v IN SELECT * FROM (VALUES
  ('sophia.send_conversation_message(uuid,text,text,boolean,text)','c93792c3ae8c6af37228dfb95740a870',
   ' prior:=sophia.conversation_prior(c.project_id,p_key,''send'',semantic);',$code$ IF p_ask AND
    current_setting('sophia.finch_reply_work',true)=c.id::text THEN
  semantic:=sophia.conversation_finch_send_semantic(c.id,body); END IF;
$code$),
  ('sophia.conversation_ask(uuid,uuid,sophia.conversation_messages)','85a62a417fac2ca7199b4b46a945878e',
   ' why:=CASE WHEN NOT EXISTS(SELECT 1 FROM sophia.conversation_settings',$code$ IF nullif(current_setting('sophia.finch_reply_work',true),'') IS NOT NULL
    OR g.route_id='conversation-service-finch-sol-medium-v1' THEN
  SELECT * INTO g FROM sophia.conversation_grants WHERE project_id=p_project AND current FOR SHARE;
  IF nullif(current_setting('sophia.finch_reply_work',true),'') IS NOT NULL AND
    (current_setting('sophia.finch_reply_work',true)=p_conversation::text
     AND sophia.actor_id()=m.actor_id AND sophia.conversation_finch_scope_matches(g,p_conversation,m.actor_id)) IS NOT TRUE THEN
   RAISE EXCEPTION 'Finch reply authority unavailable' USING ERRCODE='42501'; END IF;
 END IF;
$code$),
  ('sophia.conversation_dispatch(sophia.outbox)','ab82d034994a1184777cb1b13396deb7',
   ' -- 0071: a create whose only ineligibility',$code$ IF o.destination='native.create' AND NOT o.cleanup
    AND (why IS NULL OR why='recorded context unavailable') AND NOT sophia.conversation_finch_reply_current(r,'dispatch',NULL) THEN
  why:='Finch reply authority unavailable'; END IF;
$code$),
  ('sophia.conversation_set_grant(uuid,jsonb)','837e8305f62f44ad44db8131c1ca14c7',
   ' IF p_spec ? ''unit''',$code$ IF (g.route_id='conversation-service-finch-sol-medium-v1' AND
    (p_spec->>'state' IS DISTINCT FROM 'disabled' OR p_spec->>'approvalRef' IS NULL
     OR (p_spec-'state'-'approvalRef')<>'{}'::jsonb)) OR p_spec->>'routeId'='conversation-service-finch-sol-medium-v1' THEN
  RAISE EXCEPTION 'Finch Work grant only permits withdrawal' USING ERRCODE='42501'; END IF;
$code$),
  ('sophia.runtime_conversation_claim(bytea,text,text,jsonb)','3a571f157c89483641868307cf86c15c',
    ' RETURN sophia.conversation_execution_claim(',$code$ IF NOT sophia.conversation_finch_reply_current(r,'execute',rc.id) THEN
  RETURN jsonb_build_object('result','refused','code','not_pending'); END IF;
$code$),
  ('sophia.runtime_conversation_go(bytea,text,text,jsonb)','37d6db954f3a6655d4302feb63fef9c2',
    ' RETURN sophia.conversation_execution_go(',$code$ IF NOT sophia.conversation_finch_reply_current(r,'execute',rc.id) THEN
  RETURN jsonb_build_object('result','refused','code','not_pending'); END IF;
$code$)
 ) x(signature,digest,seam,inserted) LOOP
  d:=pg_get_functiondef(v.signature::regprocedure);
  IF md5(d)<>v.digest OR cardinality(string_to_array(d,v.seam))<>2 THEN
   RAISE EXCEPTION 'Finch Work predecessor changed: %',v.signature; END IF;
  IF v.signature='sophia.conversation_ask(uuid,uuid,sophia.conversation_messages)' THEN
   IF cardinality(string_to_array(d,' IF why IS NOT NULL THEN RETURN r; END IF;'))<>2
      OR cardinality(string_to_array(d,$seam$ IF why IS NULL THEN
  -- The grant binds$seam$))<>2 THEN
    RAISE EXCEPTION 'Finch Work admission anchor changed'; END IF;
   d:=replace(d,$seam$ IF why IS NULL THEN
  -- The grant binds$seam$,$code$ IF g.route_id='conversation-service-finch-sol-medium-v1' AND
    (sophia.actor_id()=m.actor_id AND sophia.conversation_finch_scope_matches(g,p_conversation,m.actor_id)) IS NOT TRUE THEN
  why:='replies_not_enabled'; END IF;
$code$||$seam$ IF why IS NULL THEN
  -- The grant binds$seam$);
   d:=replace(d,' IF why IS NOT NULL THEN RETURN r; END IF;',$code$ IF why IS NOT NULL THEN RETURN r; END IF;
 IF g.route_id='conversation-service-finch-sol-medium-v1' THEN
  INSERT INTO sophia.conversation_finch_admissions(project_id,reply_id,lineage_id) VALUES(p_project,r.id,g.lineage_id);
 END IF;$code$);
  END IF;
  EXECUTE replace(d,v.seam,v.inserted||v.seam);
 END LOOP;
END $$;

COMMIT;
