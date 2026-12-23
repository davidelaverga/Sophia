-- PS-01 (contract amendment A115): forgetting a private note also forgets its words in the conversation. Until now a
-- note's Forget was the undo of keeping it (0021's forget_personal_note): the note went, while the message it came from
-- and Sophia's answer stayed, were read by the companion before each answer, and a note she had suggested was offered
-- again. That function is not changed: the "Kept" notice's Undo still uses it. Forget has an operation of its own here.
-- * What goes with a note (personal_forget_reach): the message it was kept from, the reply that suggested it, every
--   message of the person's or Sophia's that repeats its words by the project ledger's own rule (0018's
--   mission_repeats: six words in a row, or the whole of a note of three to five words; one or two words are too common
--   to count), and the rest of each of those exchanges: a question with its answers, an original with its replacement
--   (0103). An exchange goes whole, so no answer is left without its question nor a question without its answer.
-- * The person is shown that list first (preview_personal_forget) and the forgetting names it (its digest): if anything
--   else would go by then, it is refused and nothing goes. Both read the one function, so they cannot differ.
-- * Messages are deleted, not blanked, and what hangs on them goes by the cascades an erasure already relies on (kept,
--   withheld and staged answers, inputs, decisions, controls). Another note kept from the same message stays, with no
--   link to it. A kept or withheld answer to another message, and a suggestion not yet kept, that repeat the words go
--   too. Money already spent (personal_companion_usage) keeps its row: it holds no words.
-- * While Sophia is answering or welcoming, it is refused: what she is writing was asked from the old conversation, and
--   could bring the words back after they were forgotten.
-- * The requests that wrote what went keep only their key, as an erasure leaves them: a late retry writes nothing.
-- * Not reached, and said to the person: a message that says the same in other words.
-- 0001–0209 are not edited, and no existing function is replaced.
BEGIN;

-- The messages that go with a note, in the conversation's order: its source and every repeat, then what each belongs
-- with. Internal: the caller checks the note first. An unknown note reaches nothing.
CREATE FUNCTION sophia.personal_forget_reach(p_note uuid) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sophia AS $$
 WITH RECURSIVE note AS (
  SELECT n.owner_id, n.body, n.from_turn, sg.turn_id AS suggested_in FROM sophia.personal_notes n
  LEFT JOIN sophia.personal_suggestions sg ON sg.owner_id=n.owner_id AND sg.id=n.suggestion_id
  WHERE n.owner_id=sophia.personal_owner() AND n.id=p_note
 ), together(one, other) AS MATERIALIZED (
  SELECT t.id, t.reply_to FROM sophia.personal_turns t
  WHERE t.owner_id=sophia.personal_owner() AND t.reply_to IS NOT NULL
  UNION ALL
  SELECT c.turn_id, i.turn_id FROM sophia.personal_answer_controls c
  JOIN sophia.personal_inputs i ON i.owner_id=c.owner_id AND i.id=c.replaces_input_id
  WHERE c.owner_id=sophia.personal_owner()
 ), reach(id) AS (
  SELECT t.id FROM note n JOIN sophia.personal_turns t ON t.owner_id=n.owner_id
  WHERE t.id=n.from_turn OR t.id=n.suggested_in OR sophia.mission_repeats(n.body,t.body)
  UNION
  SELECT CASE WHEN g.one=r.id THEN g.other ELSE g.one END FROM reach r JOIN together g ON r.id IN (g.one,g.other)
 )
 SELECT coalesce(array_agg(t.id ORDER BY t.seq),'{}') FROM sophia.personal_turns t JOIN reach r ON r.id=t.id
 WHERE t.owner_id=sophia.personal_owner() $$;
REVOKE ALL ON FUNCTION sophia.personal_forget_reach(uuid) FROM PUBLIC;

-- What stands for that list between the preview and the forgetting: a digest of ids, never of words.
CREATE FUNCTION sophia.personal_reach_digest(p_note uuid, p_turns uuid[]) RETURNS text LANGUAGE sql IMMUTABLE
SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.personal_digest(p_note::text||':'||array_to_string(p_turns,',')) $$;
REVOKE ALL ON FUNCTION sophia.personal_reach_digest(uuid,uuid[]) FROM PUBLIC;

-- Whether Sophia is writing to the owner now, in any API process: a reply still waited for (personal_reply_state), a
-- call to the companion in flight, or a welcome being written. Each lapses after two minutes, as 0021 says.
CREATE FUNCTION sophia.personal_sophia_writing() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sophia AS $$
 SELECT EXISTS(SELECT 1 FROM sophia.personal_turns t WHERE t.owner_id=sophia.personal_owner() AND t.reply='pending'
   AND sophia.personal_reply_state(t.reply,t.asked_at,t.answering_since)='pending')
  OR EXISTS(SELECT 1 FROM sophia.personal_companion_calls c WHERE c.owner_id=sophia.personal_owner()
   AND c.started_at>now()-interval '2 minutes')
  OR EXISTS(SELECT 1 FROM sophia.personal_greeting_claims g WHERE g.owner_id=sophia.personal_owner()
   AND g.claim IS NOT NULL AND g.claimed_at>=now()-interval '2 minutes') $$;
REVOKE ALL ON FUNCTION sophia.personal_sophia_writing() FROM PUBLIC;

-- The owner's own note, still kept. A carried one is taken back first, as in forget_personal_note.
CREATE FUNCTION sophia.personal_forgettable(p_note uuid) RETURNS sophia.personal_notes LANGUAGE plpgsql STABLE
SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE n sophia.personal_notes;
BEGIN
 SELECT * INTO n FROM sophia.personal_notes WHERE owner_id=sophia.personal_owner() AND id=p_note;
 IF NOT FOUND THEN RAISE EXCEPTION 'Note not found' USING ERRCODE='22023'; END IF;
 IF n.state<>'kept' THEN RAISE EXCEPTION 'Stale note: it is carried to a project' USING ERRCODE='40001'; END IF;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION sophia.personal_forgettable(uuid) FROM PUBLIC;

-- previewPersonalForget: what forgetting the note would delete, in the person's own conversation: how many messages,
-- the first 100 of them whole, whether Sophia is writing now, and the digest the forgetting must name. Reads only.
CREATE FUNCTION sophia.preview_personal_forget(p_note uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.personal_owner(); turns uuid[];
BEGIN
 PERFORM sophia.personal_forgettable(p_note);
 turns:=sophia.personal_forget_reach(p_note);
 RETURN jsonb_build_object('noteId',p_note,'reach',sophia.personal_reach_digest(p_note,turns),
  'writing',sophia.personal_sophia_writing(),'total',cardinality(turns),
  'messages',(SELECT coalesce(jsonb_agg(jsonb_build_object('turnId',t.id,'author',t.author,'text',t.body,
     'createdAt',t.created_at) ORDER BY t.seq),'[]')
    FROM sophia.personal_turns t WHERE t.owner_id=a AND t.id=ANY(turns[1:100])));
END $$;

-- forgetPersonalWords: the note and the messages it was shown to reach, deleted for good. Nothing is offered again: a
-- suggestion the note came from goes with its message.
CREATE FUNCTION sophia.forget_personal_words(p_key text, p_note uuid, p_reach text) RETURNS jsonb LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.personal_owner(); semantic jsonb:=jsonb_build_object('noteId',p_note,'reach',p_reach); prior jsonb;
 s sophia.personal_spaces; n sophia.personal_notes; turns uuid[]; gone bigint; suggestions bigint;
BEGIN
 IF p_reach IS NULL OR p_reach !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'Forgetting names what the preview showed' USING ERRCODE='22023'; END IF;
 PERFORM sophia.personal_hold();
 prior:=sophia.personal_prior(p_key,'forget_words',semantic);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 n:=sophia.personal_forgettable(p_note);
 IF sophia.personal_sophia_writing() THEN
  RAISE EXCEPTION 'Stale conversation: Sophia is writing' USING ERRCODE='40001'; END IF;
 turns:=sophia.personal_forget_reach(p_note);
 IF sophia.personal_reach_digest(p_note,turns)<>p_reach THEN
  RAISE EXCEPTION 'Stale preview: what goes with the note has changed' USING ERRCODE='40001'; END IF;
 s:=sophia.personal_touch();
 DELETE FROM sophia.personal_notes WHERE owner_id=a AND id=p_note;
 -- Notes kept from the same messages are the person's own choice, seen in their notes: they stay, unlinked.
 UPDATE sophia.personal_notes o SET suggestion_id=NULL WHERE o.owner_id=a AND o.suggestion_id IN
  (SELECT sg.id FROM sophia.personal_suggestions sg WHERE sg.owner_id=a AND sg.turn_id=ANY(turns));
 UPDATE sophia.personal_notes SET from_turn=NULL WHERE owner_id=a AND from_turn=ANY(turns);
 DELETE FROM sophia.personal_suggestions sg WHERE sg.owner_id=a AND (sg.turn_id=ANY(turns)
  OR (sg.state='open' AND sophia.mission_repeats(n.body,sg.body)));
 GET DIAGNOSTICS suggestions=ROW_COUNT;
 -- Copies out of sight, of an answer to a message that stays.
 DELETE FROM sophia.personal_settled_answers k WHERE k.owner_id=a
  AND (sophia.mission_repeats(n.body,k.body) OR sophia.mission_repeats(n.body,k.suggestion));
 DELETE FROM sophia.personal_withheld_results w WHERE w.owner_id=a
  AND (sophia.mission_repeats(n.body,w.body) OR sophia.mission_repeats(n.body,w.suggestion));
 DELETE FROM sophia.personal_answer_staged_results r WHERE r.owner_id=a
  AND (sophia.mission_repeats(n.body,r.body) OR sophia.mission_repeats(n.body,r.suggestion));
 -- A digest of a short text can be guessed, so the requests that sent these words, or kept them, keep none. A retry of
 -- a message is told it was erased, and one of the keep that the note was forgotten (personal_prior).
 UPDATE sophia.personal_requests SET semantic_request='{"redacted":true}', receipt='{}'
  WHERE owner_id=a AND receipt->>'turnId'=ANY(turns::text[]);
 UPDATE sophia.personal_requests SET semantic_request='{"forgotten":true}', receipt='{}'
  WHERE owner_id=a AND operation IN ('keep_note','decide_suggestion') AND receipt->>'noteId'=p_note::text;
 DELETE FROM sophia.personal_turns WHERE owner_id=a AND id=ANY(turns);
 GET DIAGNOSTICS gone=ROW_COUNT;
 RETURN sophia.personal_remember(p_key,'forget_words',semantic,sophia.personal_receipt('forget_words',s.revision,
  jsonb_build_object('noteId',p_note,
   'erased',jsonb_build_object('turns',gone,'notes',1,'suggestions',suggestions))));
END $$;

REVOKE ALL ON FUNCTION sophia.preview_personal_forget(uuid), sophia.forget_personal_words(text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION sophia.preview_personal_forget(uuid), sophia.forget_personal_words(text,uuid,text) TO sophia_api;

COMMIT;
