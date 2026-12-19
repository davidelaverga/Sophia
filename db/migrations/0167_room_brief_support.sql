-- A87: an explicit Studio save references one current, durable Room text source. The note
-- has its own ledger identity and saver; its words remain under the Room author's control.
BEGIN;

ALTER TABLE sophia.mission_entries
 ADD COLUMN room_contribution_id uuid,
 ADD COLUMN room_contribution_revision bigint CHECK(room_contribution_revision>0),
 ADD COLUMN room_author_id uuid,
 ADD COLUMN room_source_sha256 text CHECK(room_source_sha256 ~ '^[0-9a-f]{64}$'),
 ADD FOREIGN KEY(project_id,room_contribution_id) REFERENCES sophia.contributions(project_id,id),
 ADD CONSTRAINT mission_entry_room_origin CHECK (
  (room_contribution_id IS NULL AND room_contribution_revision IS NULL AND room_author_id IS NULL AND room_source_sha256 IS NULL)
  OR (room_contribution_id IS NOT NULL AND room_contribution_revision IS NOT NULL AND room_author_id IS NOT NULL
      AND origin='studio' AND authored_by='member' AND (room_source_sha256 IS NOT NULL OR state='withdrawn'))
 );
CREATE INDEX mission_entries_room_source ON sophia.mission_entries(project_id,source_id) WHERE room_contribution_id IS NOT NULL;

CREATE FUNCTION sophia.mission_room_text(p_project uuid, p_contribution uuid, p_revision bigint)
RETURNS sophia.source_objects LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE c sophia.contributions; src sophia.source_objects;
BEGIN
 SELECT * INTO c FROM sophia.contributions WHERE project_id=p_project AND id=p_contribution FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Room message not found' USING ERRCODE='22023'; END IF;
 IF c.state<>'current' OR c.revision IS DISTINCT FROM p_revision THEN
  RAISE EXCEPTION 'Stale Room message revision' USING ERRCODE='40001'; END IF;
 IF c.origin<>'composer' OR sophia.contribution_own_text(c) IS DISTINCT FROM true THEN
  RAISE EXCEPTION 'Only a written Room message can be saved' USING ERRCODE='22023'; END IF;
 SELECT s.* INTO src FROM sophia.source_objects s
  JOIN sophia.source_texts t ON (t.project_id,t.source_id)=(s.project_id,s.id)
  WHERE (s.project_id,s.id)=(p_project,c.source_id) AND s.scope='project' AND s.eligible AND s.state='ready'
   AND s.byte_length=octet_length(t.body) AND s.sha256=encode(sha256(convert_to(t.body,'UTF8')),'hex')
  FOR SHARE OF s,t;
 IF NOT FOUND THEN RAISE EXCEPTION 'Stale Room message source: it is unavailable' USING ERRCODE='40001'; END IF;
 RETURN src;
END $$;
REVOKE ALL ON FUNCTION sophia.mission_room_text(uuid,uuid,bigint) FROM PUBLIC;

CREATE FUNCTION sophia.save_room_mission_entry(p_project uuid, p_contribution uuid, p_revision bigint, p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.actor_id(); c sophia.contributions; src sophia.source_objects;
 eid uuid:=gen_random_uuid(); prior jsonb; result jsonb;
 semantic jsonb:=jsonb_build_object('contributionId',p_contribution,'expectedRevision',p_revision);
BEGIN
 IF a IS NULL OR NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 IF p_revision IS NULL OR p_revision<1 THEN RAISE EXCEPTION 'Invalid Room message revision' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 IF NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 prior:=sophia.mission_prior(p_project,p_key,'save_room_note',semantic);
 src:=sophia.mission_room_text(p_project,p_contribution,p_revision);
 IF prior IS NOT NULL THEN
  IF prior->>'sourceId' IS DISTINCT FROM src.id::text OR prior->>'sha256' IS DISTINCT FROM src.sha256 THEN
   RAISE EXCEPTION 'Stale Room message source' USING ERRCODE='40001'; END IF;
  RETURN prior;
 END IF;
 SELECT * INTO STRICT c FROM sophia.contributions WHERE project_id=p_project AND id=p_contribution;
 -- The generic Updates note projection treats the saver as the author of the words.
 -- Use a ledger event without a generic note summary for the Studio reference.
 result:=sophia.mission_commit(p_project,'mission.room_note_saved','mission_entry',eid,'mission.room_note_saved');
 INSERT INTO sophia.mission_entries(project_id,id,kind,epistemic,source_id,authored_by,actor_id,origin,
  ledger_revision,observed_at,room_contribution_id,room_contribution_revision,room_author_id,room_source_sha256)
 VALUES(p_project,eid,'observation','reported',src.id,'member',a,'studio',(result->>'ledgerRevision')::bigint,
  c.created_at,c.id,c.revision,c.actor_id,src.sha256);
 result:=result||jsonb_build_object('status','committed','operation','save_room_note','entryId',eid,'decisionId',NULL,
  'decisionRevision',NULL,'decision',NULL,'sourceId',src.id,'sha256',src.sha256,'affected','[]'::jsonb);
 INSERT INTO sophia.mission_requests(project_id,actor_id,idempotency_key,operation,semantic_request,receipt)
 VALUES(p_project,a,p_key,'save_room_note',semantic,result);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION sophia.save_room_mission_entry(uuid,uuid,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.save_room_mission_entry(uuid,uuid,bigint,text) TO sophia_api;

-- The note is a reference. The note saver cannot correct or use Forget to erase Room words.
CREATE FUNCTION sophia.guard_room_note_correction() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
BEGIN
 RAISE EXCEPTION 'Correct the original Room message' USING ERRCODE='22023';
END $$;
REVOKE ALL ON FUNCTION sophia.guard_room_note_correction() FROM PUBLIC;
CREATE TRIGGER mission_entries_room_correction BEFORE UPDATE OF state ON sophia.mission_entries
 FOR EACH ROW WHEN (OLD.room_contribution_id IS NOT NULL AND NEW.state='superseded')
 EXECUTE FUNCTION sophia.guard_room_note_correction();

-- Retire the reference when the exact original leaves eligible project scope. The historical IDs remain
-- available for attribution. 0068 leaves accepted decision bodies and published work in place.
CREATE FUNCTION sophia.retire_room_brief_source() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,sophia AS $$
DECLARE e uuid;
BEGIN
 WITH retired AS (
  UPDATE sophia.mission_entries SET state='withdrawn', room_source_sha256=NULL, changed_at=now(), changed_by=sophia.actor_id()
   WHERE project_id=NEW.project_id AND source_id=NEW.id AND room_contribution_id IS NOT NULL
     AND room_source_sha256 IS NOT NULL RETURNING id
 )
 SELECT id INTO e FROM retired ORDER BY id LIMIT 1;
 IF FOUND THEN
  UPDATE sophia.mission_requests SET semantic_request='{"redacted":true}', receipt=receipt||'{"sha256":null}'
   WHERE project_id=NEW.project_id AND operation='save_room_note' AND receipt->>'sourceId'=NEW.id::text;
  PERFORM sophia.mission_commit(NEW.project_id,'mission.entry_withdrawn','mission_entry',e,'mission.entry_withdrawn');
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION sophia.retire_room_brief_source() FROM PUBLIC;
CREATE TRIGGER source_objects_retire_room_brief AFTER UPDATE OF scope, eligible, state ON sophia.source_objects
 FOR EACH ROW WHEN (OLD.scope='project' AND OLD.eligible AND OLD.state='ready'
  AND NOT (NEW.scope='project' AND NEW.eligible AND NEW.state='ready'))
 EXECUTE FUNCTION sophia.retire_room_brief_source();

CREATE FUNCTION sophia.check_room_brief_support(p_project uuid, p_entries uuid[]) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,sophia AS $$
DECLARE e sophia.mission_entries; src sophia.source_objects;
BEGIN
 FOR e IN SELECT * FROM sophia.mission_entries WHERE project_id=p_project AND id=ANY(p_entries)
  AND room_contribution_id IS NOT NULL ORDER BY room_contribution_id, id LOOP
  IF e.state<>'current' THEN RAISE EXCEPTION 'Stale Room support: a supporting Room message is unavailable' USING ERRCODE='40001'; END IF;
  src:=sophia.mission_room_text(p_project,e.room_contribution_id,e.room_contribution_revision);
  IF (src.id,src.sha256,src.owner_id) IS DISTINCT FROM (e.source_id,e.room_source_sha256,e.room_author_id) THEN
   RAISE EXCEPTION 'Stale Room support: a supporting Room message changed' USING ERRCODE='40001'; END IF;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION sophia.check_room_brief_support(uuid,uuid[]) FROM PUBLIC;

CREATE FUNCTION sophia.guard_room_brief_acceptance() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,sophia AS $$
BEGIN
 PERFORM sophia.check_room_brief_support(NEW.project_id,NEW.supporting_entry_ids);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION sophia.guard_room_brief_acceptance() FROM PUBLIC;
CREATE TRIGGER decisions_room_support_acceptance BEFORE UPDATE OF state ON sophia.decisions
 FOR EACH ROW WHEN (OLD.state='proposed' AND NEW.state='accepted')
 EXECUTE FUNCTION sophia.guard_room_brief_acceptance();

-- Forgetting a saved reference still follows the signed note preview and removes decisions it reaches.
CREATE OR REPLACE FUNCTION sophia.withdraw_mission_entry(p_project uuid, p_entry uuid, p_key text, p_expected jsonb, p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.actor_id();
 semantic jsonb:=jsonb_build_object('entryId',p_entry,'expected',p_expected,'previewToken',p_token);
 prior jsonb; e sophia.mission_entries; shown record; expires bigint;
 v sophia.mission_entries; d sophia.decisions; receipt_value jsonb; r record; affected jsonb:='[]';
BEGIN
 IF a IS NULL OR NOT sophia.is_member(p_project) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 IF p_expected IS NULL OR jsonb_typeof(p_expected->'entryIds') IS DISTINCT FROM 'array'
   OR jsonb_typeof(p_expected->'decisions') IS DISTINCT FROM 'array' THEN
  RAISE EXCEPTION 'Invalid withdrawal: it must name what the member was shown' USING ERRCODE='22023'; END IF;
 IF p_token IS NULL OR p_token !~ '^v1\.[0-9]{1,12}\.[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'Invalid withdrawal: it must carry the preview shown to the member' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM sophia.projects WHERE id=p_project FOR UPDATE;
 prior:=sophia.mission_prior(p_project,p_key,'withdraw_note',semantic);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 e:=sophia.mission_forgettable(p_project,p_entry);
 SELECT * INTO r FROM sophia.mission_forget_reach(p_project,p_entry,a,sophia.is_admin(p_project));
 SELECT * INTO shown FROM sophia.mission_reach_shown(p_project,r.entry_ids,r.decision_ids);
 IF ARRAY(SELECT lower(x #>> '{}') FROM jsonb_array_elements(p_expected->'entryIds') WITH ORDINALITY AS s(x,o) ORDER BY o)
    IS DISTINCT FROM shown.entries
  OR ARRAY(SELECT lower(x->>'id')||'@'||(x->>'revision')
    FROM jsonb_array_elements(p_expected->'decisions') WITH ORDINALITY AS s(x,o) ORDER BY o)
    IS DISTINCT FROM shown.decisions THEN
  RAISE EXCEPTION 'Stale withdrawal: what it would erase changed since it was shown' USING ERRCODE='40001'; END IF;
 -- The list is the current reach; the proof must be the server's, for this member, note and list.
 expires:=split_part(p_token,'.',2)::bigint;
 IF split_part(p_token,'.',3) IS DISTINCT FROM
   sophia.mission_preview_tag(p_project,p_entry,a,expires,shown.entries,shown.decisions) THEN
  RAISE EXCEPTION 'Invalid withdrawal: this list was not shown to this member for this note' USING ERRCODE='22023'; END IF;
 IF expires<extract(epoch FROM now()) THEN
  RAISE EXCEPTION 'Stale withdrawal: the list shown has expired' USING ERRCODE='40001'; END IF;
 FOR v IN SELECT m.* FROM unnest(r.entry_ids) WITH ORDINALITY AS x(id,ord)
   JOIN sophia.mission_entries m ON m.project_id=p_project AND m.id=x.id ORDER BY x.ord LOOP
  UPDATE sophia.mission_entries SET state='withdrawn', room_source_sha256=NULL, changed_by=a, changed_at=now()
   WHERE project_id=p_project AND id=v.id;
  IF v.room_contribution_id IS NULL THEN
   PERFORM sophia.mission_erase_source(p_project,v.source_id);
  ELSE
   -- The saved reference belongs to this note; the Room source belongs to its original author.
   UPDATE sophia.mission_requests SET semantic_request='{"redacted":true}', receipt=receipt||'{"sha256":null}'
    WHERE project_id=p_project AND operation='save_room_note' AND receipt->>'entryId'=v.id::text;
  END IF;
  affected:=affected||to_jsonb(v.id);
 END LOOP;
 FOR d IN SELECT m.* FROM unnest(r.decision_ids) WITH ORDINALITY AS x(id,ord)
   JOIN sophia.decisions m ON m.project_id=p_project AND m.id=x.id ORDER BY x.ord LOOP
  UPDATE sophia.decisions SET state='withdrawn', proposal=NULL, revision=revision+1 WHERE project_id=p_project AND id=d.id;
  PERFORM sophia.mission_erase_source(p_project,d.body_source_id);
  DELETE FROM sophia.mission_confirmation_targets WHERE project_id=p_project AND decision_id=d.id;
  IF d.kind='mission' THEN
   UPDATE sophia.project_revisions SET frame=jsonb_build_object('decisionId',d.id,'withdrawn',true)
    WHERE project_id=p_project AND frame->>'decisionId'=d.id::text;
  END IF;
  affected:=affected||to_jsonb(d.id);
 END LOOP;
 UPDATE sophia.projects SET eligibility_revision=eligibility_revision+1 WHERE id=p_project;
 receipt_value:=sophia.mission_commit(p_project,'mission.entry_withdrawn','mission_entry',p_entry,'mission.entry_withdrawn');
 receipt_value:=receipt_value||jsonb_build_object('status','committed','operation','withdraw_note','entryId',p_entry,'decisionId',NULL,
  'decisionRevision',NULL,'decision',NULL,'sourceId',e.source_id,'sha256',NULL,'affected',affected);
 INSERT INTO sophia.mission_requests(project_id,actor_id,idempotency_key,operation,semantic_request,receipt)
 VALUES(p_project,a,p_key,'withdraw_note',semantic,receipt_value);
 RETURN receipt_value;
END $$;

-- Keep the proposal's entry-ID contract. Room provenance comes only from explicitly selected notes.
CREATE OR REPLACE FUNCTION sophia.propose_mission_change(p_project uuid, p_key text, p_request jsonb) RETURNS jsonb LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.actor_id(); kind text:=p_request->>'kind'; turn jsonb:=p_request->'turn'; proposal jsonb; semantic jsonb;
 prior jsonb; pr sophia.projects; src sophia.source_objects; did uuid:=gen_random_uuid(); d sophia.decisions; receipt_value jsonb;
 supersedes uuid:=(p_request->>'supersedesDecisionId')::uuid; supporting uuid[]; cited uuid[]; bad uuid;
BEGIN
 IF a IS NULL OR NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 IF kind IS NULL OR kind NOT IN ('mission','constraint','lesson') THEN RAISE EXCEPTION 'Invalid proposal kind' USING ERRCODE='22023'; END IF;
 proposal:=jsonb_strip_nulls(jsonb_build_object('statement',sophia.mission_text(p_request->'statement',2000,true),
  'purpose',sophia.mission_text(p_request->'purpose',1000,false),'destination',sophia.mission_text(p_request->'destination',1000,false),
  'origin',sophia.mission_text(p_request->'origin',1000,false)));
 SELECT coalesce(array_agg(DISTINCT v::uuid),'{}') INTO supporting FROM jsonb_array_elements_text(coalesce(p_request->'supportingEntryIds','[]')) AS x(v);
 IF cardinality(supporting)>8 THEN RAISE EXCEPTION 'At most 8 supporting notes' USING ERRCODE='22023'; END IF;
 SELECT * INTO pr FROM sophia.projects WHERE id=p_project FOR UPDATE;
 IF NOT sophia.can_edit(p_project) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
 semantic:=jsonb_build_object('kind',kind,'proposal',encode(sha256(convert_to(proposal::text,'UTF8')),'hex'),
  'supersedesDecisionId',supersedes,'supportingEntryIds',to_jsonb((SELECT coalesce(array_agg(x ORDER BY x),'{}') FROM unnest(supporting) x)),'turn',turn);
 prior:=sophia.mission_prior(p_project,p_key,'propose',semantic);
 PERFORM sophia.check_room_brief_support(p_project,supporting);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 IF turn IS NOT NULL THEN
  PERFORM sophia.mission_turn(p_project,turn);
  IF sophia.mission_consent(p_project)<>'accepted' THEN
   RAISE EXCEPTION 'Consent to keep proposals from this speaker is not given' USING ERRCODE='42501'; END IF;
 END IF;
 -- A proposal replaces only an accepted decision of its own kind: a constraint or a lesson never retires the mission,
 -- whose projection only a mission acceptance moves.
 IF supersedes IS NOT NULL AND NOT EXISTS(SELECT 1 FROM sophia.decisions s WHERE s.project_id=p_project AND s.id=supersedes
   AND s.state='accepted' AND s.kind=(p_request->>'kind')) THEN
  RAISE EXCEPTION 'A proposal can replace only an accepted decision of its own kind' USING ERRCODE='22023'; END IF;
 SELECT x INTO bad FROM unnest(supporting) x WHERE NOT EXISTS(
  SELECT 1 FROM sophia.mission_entries e WHERE e.project_id=p_project AND e.id=x AND e.state<>'withdrawn') LIMIT 1;
 IF bad IS NOT NULL THEN RAISE EXCEPTION 'Supporting note not found' USING ERRCODE='22023'; END IF;
 -- Room withdrawal erases the original but retains independently written accepted decisions (0068).
 -- Keep linked Room words in the revocable source rather than copying them into that durable body.
 IF EXISTS (
  SELECT 1 FROM sophia.mission_entries e
  JOIN sophia.source_texts t ON (t.project_id,t.source_id)=(e.project_id,e.source_id)
  CROSS JOIN LATERAL jsonb_each_text(proposal) AS field(key,words)
  WHERE e.project_id=p_project AND e.id=ANY(supporting) AND e.room_contribution_id IS NOT NULL
   AND (btrim(t.body)=field.words OR sophia.mission_repeats(t.body,field.words))
 ) THEN RAISE EXCEPTION 'Use your own words in the Brief and cite the Room note for the original' USING ERRCODE='22023'; END IF;
 -- It cites the notes it names, and every note whose words one of its fields repeats, named or not (mission_repeats):
 -- forgetting any of them forgets it too. A run split across two fields is not a repeat, and a paraphrase that names
 -- nothing cites nothing.
 SELECT supporting||coalesce(array_agg(e.id ORDER BY e.recorded_at),'{}') INTO cited
  FROM sophia.mission_entries e JOIN sophia.source_texts t ON t.project_id=e.project_id AND t.source_id=e.source_id
  WHERE e.project_id=p_project AND e.state<>'withdrawn' AND NOT e.id=ANY(supporting)
   AND e.room_contribution_id IS NULL
   AND (sophia.mission_repeats(t.body,proposal->>'statement') OR sophia.mission_repeats(t.body,proposal->>'purpose')
    OR sophia.mission_repeats(t.body,proposal->>'destination') OR sophia.mission_repeats(t.body,proposal->>'origin'));
 IF cardinality(cited)>64 THEN RAISE EXCEPTION 'A proposal can rest on at most 64 notes' USING ERRCODE='22023'; END IF;
 src:=sophia.put_text_source(p_project,a,'text/plain; charset=utf-8',sophia.proposal_text(kind,proposal));
 INSERT INTO sophia.source_dependencies(project_id,source_id,derived_source_id)
  SELECT DISTINCT p_project,e.source_id,src.id FROM sophia.mission_entries e WHERE e.project_id=p_project AND e.id=ANY(cited);
 receipt_value:=sophia.mission_commit(p_project,'mission.proposal_created','decision',did,'mission.proposal_'||kind);
 INSERT INTO sophia.decisions(project_id,id,revision,kind,state,body_source_id,proposal,proposed_by,origin,exchange_id,input_epoch,
  base_mission_revision,supersedes_decision_id,supporting_entry_ids,ledger_revision)
 VALUES(p_project,did,1,kind,'proposed',src.id,proposal,a,sophia.mission_turn_origin(turn),
  (turn->>'exchangeId')::uuid,(turn->>'inputEpoch')::bigint,CASE WHEN kind='mission' THEN pr.mission_revision END,supersedes,cited,
  (receipt_value->>'ledgerRevision')::bigint) RETURNING * INTO d;
 IF turn IS NOT NULL THEN PERFORM sophia.mission_present(p_project,d,turn); END IF;
 receipt_value:=receipt_value||jsonb_build_object('status','proposed','operation','propose','entryId',NULL,'decisionId',did,
  'decisionRevision',1,'decision',NULL,'sourceId',src.id,'sha256',src.sha256,'affected','[]'::jsonb);
 INSERT INTO sophia.mission_requests(project_id,actor_id,idempotency_key,operation,semantic_request,receipt)
 VALUES(p_project,a,p_key,'propose',semantic,receipt_value);
 RETURN receipt_value;
END $$;

-- Only the upgraded signed Studio read opts in. Older API reads and the assembler cannot see these rows.
CREATE POLICY mission_room_reference_read ON sophia.mission_entries AS RESTRICTIVE
 FOR SELECT TO sophia_api, sophia_conversation_assembler USING (
  room_contribution_id IS NULL OR (
   pg_has_role(current_user,'sophia_api','USAGE') AND current_setting('sophia.mission_room_origins',true)='1'
  )
 );

-- A Room citation never becomes an eligible Managed Explore seed, even for its own author.
CREATE OR REPLACE FUNCTION sophia.managed_explore_seed(p_project uuid, p_actor uuid, p_entry uuid)
RETURNS TABLE(entry_id uuid, revision bigint, source_id uuid, body text, sha256 text)
LANGUAGE sql STABLE SET search_path=pg_catalog,sophia AS $$
 SELECT e.id,e.ledger_revision,s.id,t.body,s.sha256
 FROM sophia.mission_entries e JOIN sophia.source_objects s ON s.project_id=e.project_id AND s.id=e.source_id
 JOIN sophia.source_texts t ON t.project_id=s.project_id AND t.source_id=s.id
 WHERE e.project_id=p_project AND e.id=p_entry AND e.actor_id=p_actor AND e.state='current' AND e.room_contribution_id IS NULL
   AND s.owner_id=p_actor AND s.scope='project' AND s.eligible AND s.state='ready'
   AND s.mime='text/plain; charset=utf-8' AND s.byte_length=octet_length(t.body)
   AND s.sha256=encode(pg_catalog.sha256(convert_to(t.body,'UTF8')),'hex')
$$;

COMMIT;
