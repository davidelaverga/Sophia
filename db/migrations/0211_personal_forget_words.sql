-- PS-01 (contract amendment A115): forgetting a private note also forgets its words in the conversation. Until now a
-- note's Forget was the undo of keeping it (0021's forget_personal_note): the note went, while the message it came from
-- and Sophia's answer stayed, were read by the companion before each answer, and a note she had suggested was offered
-- again. That function is not changed: the "Kept" notice's Undo still uses it. Forget has an operation of its own here.
-- * What goes with a note (personal_forget_reach): the message it was kept from, the reply that suggested it, every
--   message of the person's or Sophia's that repeats its words (personal_note_phrases: six in a row, as 0018's
--   mission_repeats counts them, or the whole of a shorter note, one word included), and the rest of each of those
--   exchanges: a question with its answers, an original with its replacement (0103). An exchange goes whole, so no
--   answer is left without its question nor a question without its answer. A short note can reach far; the person sees
--   how far first.
-- * What hangs on the conversation goes with it (personal_forget_copies): a suggestion not yet kept, and an answer kept
--   aside, that are under a message that goes or repeat the words; and every answer of hers that never reached the
--   person (kept for a retry, or staged), since each was asked from the old conversation and would arrive after it.
-- * The person is shown all of it first (preview_personal_forget), whole, however long, and the forgetting names it (its
--   digest): if anything else would go by then, it is refused and nothing goes. Both read the same functions, so they
--   cannot differ. Of an answer that never reached the person only the count is said: 0103 keeps its words off the wire.
-- * Messages are deleted, not blanked, by the cascades an erasure already relies on. Another note kept from the same
--   message stays, with no link to it. Money already spent (personal_companion_usage) keeps its row: it holds no words.
-- * While Sophia is answering or welcoming, it is refused: what she is writing was asked from the old conversation, and
--   could bring the words back after they were forgotten. A wait that lapsed (its process stalled or went away) loses
--   its claim here, so that process writes nothing if it comes back.
-- * The requests that wrote what went keep only their key, as an erasure leaves them: a late retry writes nothing.
-- * Not reached, and said to the person: a message that mentions the same thing without repeating it.
-- The space's epoch doesn't move: the decisions of the inputs that stay are bound to it (0102, 0103).
-- 0001–0209 are not edited, and no existing function is replaced.
BEGIN;

-- An answer is found by its question, here and by the foreign key that a deleted question checks: without it, forgetting
-- many messages of a long conversation reads all of it once for each.
CREATE INDEX personal_turns_answers ON sophia.personal_turns(owner_id,reply_to) WHERE reply_to IS NOT NULL;

-- A text as two people may type it: without its accents (a phone's keyboard adds them, a quick message leaves them out).
CREATE FUNCTION sophia.personal_plain(p_text text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN octet_length(p_text)=length(p_text) THEN p_text
  ELSE regexp_replace(normalize(p_text,NFD),'[\u0300-\u036f]','','g') END $$;
REVOKE ALL ON FUNCTION sophia.personal_plain(text) FROM PUBLIC;

-- What to look for of a note, any of which counts: each six of its words in a row, or all of them when it has fewer,
-- between spaces, so a word never counts inside another. A script written without spaces (Thai, Lao, Burmese, Khmer,
-- Japanese, Chinese) has no words to count: the whole note, its spaces left out. A note of signs alone: as it is ('=').
CREATE FUNCTION sophia.personal_note_phrases(p_note text) RETURNS text[] LANGUAGE plpgsql IMMUTABLE
SET search_path=pg_catalog,sophia AS $$
DECLARE w text[]:=sophia.mission_words(sophia.personal_plain(p_note)); n integer:=cardinality(w);
BEGIN
 IF n=0 THEN RETURN ARRAY['='||btrim(p_note)]; END IF;
 IF p_note ~ '[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff]' THEN
  RETURN ARRAY[array_to_string(w,'')]; END IF;
 IF n<=6 THEN RETURN ARRAY[' '||array_to_string(w,' ')||' ']; END IF;
 RETURN (SELECT array_agg(DISTINCT ' '||array_to_string(w[i:i+5],' ')||' ') FROM generate_series(1,n-5) i);
END $$;
REVOKE ALL ON FUNCTION sophia.personal_note_phrases(text) FROM PUBLIC;

-- Whether a text repeats the note those phrases are of.
CREATE FUNCTION sophia.personal_text_says(p_phrases text[], p_text text) RETURNS boolean LANGUAGE plpgsql IMMUTABLE
SET search_path=pg_catalog,sophia AS $$
DECLARE kind text:=left(p_phrases[1],1); hay text;
BEGIN
 IF p_text IS NULL THEN RETURN false; END IF;
 IF kind='=' THEN RETURN strpos(p_text,substr(p_phrases[1],2))>0; END IF;
 hay:=' '||array_to_string(sophia.mission_words(sophia.personal_plain(p_text)),' ')||' ';
 IF kind<>' ' THEN RETURN strpos(replace(hay,' ',''),p_phrases[1])>0; END IF;
 RETURN EXISTS(SELECT 1 FROM unnest(p_phrases) p WHERE strpos(hay,p)>0);
END $$;
REVOKE ALL ON FUNCTION sophia.personal_text_says(text[],text) FROM PUBLIC;

-- The messages that go with a note, in the conversation's order: its source and every repeat, then what each belongs
-- with. Internal: the caller checks the note first. An unknown note reaches nothing.
CREATE FUNCTION sophia.personal_forget_reach(p_note uuid) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sophia AS $$
 WITH RECURSIVE note AS MATERIALIZED (
  SELECT n.owner_id, sophia.personal_note_phrases(n.body) AS phrases, n.from_turn, sg.turn_id AS suggested_in
  FROM sophia.personal_notes n
  LEFT JOIN sophia.personal_suggestions sg ON sg.owner_id=n.owner_id AND sg.id=n.suggestion_id
  WHERE n.owner_id=sophia.personal_owner() AND n.id=p_note
 ), pairs(one, other) AS MATERIALIZED (
  SELECT t.id, t.reply_to FROM sophia.personal_turns t
  WHERE t.owner_id=sophia.personal_owner() AND t.reply_to IS NOT NULL
  UNION ALL
  SELECT c.turn_id, i.turn_id FROM sophia.personal_answer_controls c
  JOIN sophia.personal_inputs i ON i.owner_id=c.owner_id AND i.id=c.replaces_input_id
  WHERE c.owner_id=sophia.personal_owner()
 ), together(one, other) AS MATERIALIZED (
  SELECT one, other FROM pairs UNION ALL SELECT other, one FROM pairs
 ), reach(id) AS (
  SELECT t.id FROM note n JOIN sophia.personal_turns t ON t.owner_id=n.owner_id
  WHERE t.id=n.from_turn OR t.id=n.suggested_in OR sophia.personal_text_says(n.phrases,t.body)
  UNION
  SELECT g.other FROM reach r JOIN together g ON g.one=r.id
 )
 SELECT coalesce(array_agg(t.id ORDER BY t.seq),'{}') FROM sophia.personal_turns t JOIN reach r ON r.id=t.id
 WHERE t.owner_id=sophia.personal_owner() $$;
REVOKE ALL ON FUNCTION sophia.personal_forget_reach(uuid) FROM PUBLIC;

-- What goes besides messages: suggestions not yet kept and answers kept aside (0103's withheld, which the person can
-- read), under a message that goes or repeating the note; and every answer that never reached the person ('unseen').
-- Internal, as personal_forget_reach.
CREATE FUNCTION sophia.personal_forget_copies(p_note uuid, p_turns uuid[]) RETURNS TABLE(kind text, id uuid,
 turn_id uuid, body text, created_at timestamptz) LANGUAGE sql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sophia AS $$
 WITH note AS MATERIALIZED (
  SELECT n.owner_id AS a, sophia.personal_note_phrases(n.body) AS phrases FROM sophia.personal_notes n
  WHERE n.owner_id=sophia.personal_owner() AND n.id=p_note
 )
 SELECT 'suggestion', sg.id, sg.turn_id, sg.body, sg.created_at FROM note JOIN sophia.personal_suggestions sg
  ON sg.owner_id=note.a WHERE sg.state='open' AND (sg.turn_id=ANY(p_turns) OR sophia.personal_text_says(note.phrases,sg.body))
 UNION ALL
 SELECT 'aside', w.call_id, w.turn_id, w.body||coalesce(E'\n'||w.suggestion,''), w.created_at
  FROM note JOIN sophia.personal_withheld_results w ON w.owner_id=note.a
  WHERE w.turn_id=ANY(p_turns) OR sophia.personal_text_says(note.phrases,w.body)
   OR sophia.personal_text_says(note.phrases,w.suggestion)
 UNION ALL
 SELECT 'unseen', k.call_id, k.turn_id, NULL, k.created_at
  FROM note JOIN sophia.personal_settled_answers k ON k.owner_id=note.a
 UNION ALL
 SELECT 'unseen', r.call_id, r.turn_id, NULL, r.staged_at
  FROM note JOIN sophia.personal_answer_staged_results r ON r.owner_id=note.a $$;
REVOKE ALL ON FUNCTION sophia.personal_forget_copies(uuid,uuid[]) FROM PUBLIC;

-- What stands for all of it between the preview and the forgetting: a digest of ids, never of words.
CREATE FUNCTION sophia.personal_reach_digest(p_note uuid, p_turns uuid[]) RETURNS text LANGUAGE sql STABLE
SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
 SELECT sophia.personal_digest(p_note::text||':'||array_to_string(p_turns,',')||':'||coalesce((SELECT
  string_agg(c.kind||' '||c.id::text,',' ORDER BY c.kind,c.id) FROM sophia.personal_forget_copies(p_note,p_turns) c),'')) $$;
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
CREATE FUNCTION sophia.personal_forgettable(p_note uuid) RETURNS void LANGUAGE plpgsql STABLE
SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE stands text;
BEGIN
 SELECT n.state INTO stands FROM sophia.personal_notes n WHERE n.owner_id=sophia.personal_owner() AND n.id=p_note;
 IF NOT FOUND THEN RAISE EXCEPTION 'Note not found' USING ERRCODE='22023'; END IF;
 IF stands<>'kept' THEN RAISE EXCEPTION 'Stale note: it is carried to a project' USING ERRCODE='40001'; END IF;
END $$;
REVOKE ALL ON FUNCTION sophia.personal_forgettable(uuid) FROM PUBLIC;

-- previewPersonalForget: what forgetting the note would delete, all of it, whole, in the conversation's order: each
-- message, then what hangs on it; how many answers that never reached the person go too; whether Sophia is writing now;
-- and the digest the forgetting must name. Reads only.
CREATE FUNCTION sophia.preview_personal_forget(p_note uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.personal_owner(); turns uuid[];
BEGIN
 PERFORM sophia.personal_forgettable(p_note);
 turns:=sophia.personal_forget_reach(p_note);
 RETURN jsonb_build_object('noteId',p_note,'reach',sophia.personal_reach_digest(p_note,turns),
  'writing',sophia.personal_sophia_writing(),
  'unseen',(SELECT count(*) FROM sophia.personal_forget_copies(p_note,turns) c WHERE c.kind='unseen'),
  'messages',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'kind',m.kind,'author',m.author,'text',m.body,
     'createdAt',m.created_at) ORDER BY m.seq,m.rank,m.created_at,m.id),'[]') FROM (
    SELECT t.id, 'message' AS kind, t.author, t.body, t.created_at, t.seq, 0 AS rank FROM sophia.personal_turns t
     WHERE t.owner_id=a AND t.id=ANY(turns)
    UNION ALL
    SELECT c.id, c.kind, 'sophia', c.body, c.created_at, t.seq, 1 FROM sophia.personal_forget_copies(p_note,turns) c
     JOIN sophia.personal_turns t ON t.owner_id=a AND t.id=c.turn_id WHERE c.kind<>'unseen') m));
END $$;

-- forgetPersonalWords: the note and everything it was shown to reach, deleted for good. Nothing is offered again: a
-- suggestion the note came from goes with its message.
CREATE FUNCTION sophia.forget_personal_words(p_key text, p_note uuid, p_reach text) RETURNS jsonb LANGUAGE plpgsql
SECURITY DEFINER SET search_path=pg_catalog,sophia AS $$
DECLARE a uuid:=sophia.personal_owner(); semantic jsonb:=jsonb_build_object('noteId',p_note,'reach',p_reach); prior jsonb;
 s sophia.personal_spaces; turns uuid[]; copies uuid[]; gone bigint; suggestions bigint;
BEGIN
 IF p_reach IS NULL OR p_reach !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'Forgetting names what the preview showed' USING ERRCODE='22023'; END IF;
 PERFORM sophia.personal_hold();
 prior:=sophia.personal_prior(p_key,'forget_words',semantic);
 IF prior IS NOT NULL THEN RETURN prior; END IF;
 PERFORM sophia.personal_forgettable(p_note);
 IF sophia.personal_sophia_writing() THEN
  RAISE EXCEPTION 'Stale conversation: Sophia is writing' USING ERRCODE='40001'; END IF;
 turns:=sophia.personal_forget_reach(p_note);
 IF sophia.personal_reach_digest(p_note,turns)<>p_reach THEN
  RAISE EXCEPTION 'Stale preview: what goes with the note has changed' USING ERRCODE='40001'; END IF;
 copies:=ARRAY(SELECT c.id FROM sophia.personal_forget_copies(p_note,turns) c);
 s:=sophia.personal_touch();
 -- Nobody is writing: a wait still marked is one that lapsed. It reads as failed already; without its claim, a process
 -- that comes back is refused (renew_personal_reply, record_personal_reply and the greeting's own).
 UPDATE sophia.personal_turns SET reply='failed', answering_claim=NULL WHERE owner_id=a AND reply='pending';
 UPDATE sophia.personal_greeting_claims SET claim=NULL WHERE owner_id=a AND claim IS NOT NULL;
 DELETE FROM sophia.personal_notes WHERE owner_id=a AND id=p_note;
 -- Notes kept from the same messages are the person's own choice, seen in their notes: they stay, unlinked.
 UPDATE sophia.personal_notes o SET suggestion_id=NULL WHERE o.owner_id=a AND o.suggestion_id IN
  (SELECT sg.id FROM sophia.personal_suggestions sg WHERE sg.owner_id=a AND sg.turn_id=ANY(turns));
 UPDATE sophia.personal_notes SET from_turn=NULL WHERE owner_id=a AND from_turn=ANY(turns);
 DELETE FROM sophia.personal_suggestions sg WHERE sg.owner_id=a AND (sg.turn_id=ANY(turns) OR sg.id=ANY(copies));
 GET DIAGNOSTICS suggestions=ROW_COUNT;
 DELETE FROM sophia.personal_withheld_results WHERE owner_id=a AND call_id=ANY(copies);
 DELETE FROM sophia.personal_settled_answers WHERE owner_id=a AND call_id=ANY(copies);
 DELETE FROM sophia.personal_answer_staged_results WHERE owner_id=a AND call_id=ANY(copies);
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
