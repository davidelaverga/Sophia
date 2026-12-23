// The personal space (db/migrations/0021, contract amendment A10). Reads run under the calling person and see only
// their own rows (owner-only RLS); writes are sophia.* functions that re-check the owner, are idempotent per owner and
// key, and answer with a receipt of ids, never text. Nothing here reads another person's space or a project's records,
// except the membership and titles a carried note needs.
import type pg from 'pg'
import type {
  PersonalEarlierTurns,
  PersonalExport,
  PersonalForgetPreview,
  PersonalNote,
  PersonalReceipt,
  PersonalRelease,
  PersonalSpace,
  PersonalTurn,
  PersonalTurnPage,
} from '@sophia/contracts'
import { personalAnswerControlsInstalled } from './personal-answer-controls.ts'
import { onlyRow } from './rows.ts'

/** The latest turns a space read returns; earlier ones are said to exist (`earlier`). */
export const PERSONAL_TURN_LIMIT = 500
/** Turns a waiting client receives per poll. */
export const PERSONAL_PAGE_LIMIT = 100

interface TurnRow {
  id: string
  seq: string
  author: 'person' | 'sophia'
  body: string
  created_at: Date
  reply_to: string | null
  reply: 'pending' | 'answered' | 'failed' | 'recorded' | null
  suggestion_id: string | null
  suggestion_body: string | null
  suggestion_state: 'open' | 'kept' | null
}

// A reply reads as it stands: one whose wait outlasted any answer reads as failed (0021, personal_reply_state).
const TURNS = `SELECT t.id, t.seq, t.author, t.body, t.created_at, t.reply_to,
    sophia.personal_reply_state(t.reply, t.asked_at, t.answering_since) AS reply,
    sg.id AS suggestion_id, sg.body AS suggestion_body, sg.state AS suggestion_state
  FROM sophia.personal_turns t
  LEFT JOIN sophia.personal_suggestions sg ON sg.owner_id = t.owner_id AND sg.turn_id = t.id
  WHERE t.owner_id = sophia.actor_id()`

/**
 * A turn that counts as activity, and that the companion may read: not a held person turn (0098's `recorded`, an
 * automatic_v1 input nobody asked about, or a replacement never admitted: 0103 keeps a cancelled one recorded). Held
 * words are kept and shown to their owner, but no answer or welcome is written from them, nor does one count as
 * activity, until a later, separate admission of the input by its id makes it eligible. 0099's
 * sophia.personal_welcome_due() applies the same rule in SQL. Applied before any LIMIT, so held turns never take the
 * place of the turns read.
 */
const NOT_HELD = (t: string) => `NOT (${t}.author = 'person' AND ${t}.reply IS NOT DISTINCT FROM 'recorded')`

/**
 * A turn the companion may read as context (0103 installed): activity (NOT_HELD), and neither an input its owner
 * withdrew (C1/C2) nor an answer to one (reply_to). A withdrawn original stays activity (WELCOME_DUE, 0099) and stays in
 * every owner read; it is only no longer an instruction. Applied before any LIMIT, as NOT_HELD.
 */
const PROMPT_ELIGIBLE = (t: string) =>
  `${NOT_HELD(t)} AND NOT EXISTS (SELECT 1 FROM sophia.personal_answer_controls w
     WHERE w.owner_id = ${t}.owner_id AND w.turn_id = coalesce(${t}.reply_to, ${t}.id) AND w.state = 'withdrawn')`

/** The context predicate: PROMPT_ELIGIBLE once 0103 is installed, NOT_HELD (b760's) while it is positively absent. */
const contextOf = (controlled: boolean) => (controlled ? PROMPT_ELIGIBLE : NOT_HELD)

/**
 * The conversation as the companion reads it to answer the turn at `$1`: each turn with the answer to it, up to that one
 * (an answer written after a later turn was said stays with its own), at most `$2` of them, newest first. Only the
 * newest `$2` turns up to it are read (by the conversation's order), and the answers written to them since: never the
 * whole conversation.
 */
const HISTORY = (controlled: boolean) => `WITH recent AS (
    SELECT id, seq, author, body, reply_to FROM sophia.personal_turns h
     WHERE owner_id = sophia.actor_id() AND seq <= $1 AND ${contextOf(controlled)('h')} ORDER BY seq DESC LIMIT $2
  ), later AS (
    SELECT id, seq, author, body, reply_to FROM sophia.personal_turns
     WHERE owner_id = sophia.actor_id() AND seq > $1 AND reply_to IN (SELECT id FROM recent)
  )
  SELECT c.author, c.body FROM (SELECT * FROM recent UNION ALL SELECT * FROM later) c
   ORDER BY coalesce((SELECT q.seq FROM sophia.personal_turns q
                       WHERE q.owner_id = sophia.actor_id() AND q.id = c.reply_to), c.seq) DESC, c.seq DESC
   LIMIT $2`

function turnOf(r: TurnRow): PersonalTurn {
  return {
    id: r.id,
    seq: Number(r.seq),
    author: r.author,
    text: r.body,
    createdAt: r.created_at.toISOString(),
    replyTo: r.reply_to,
    reply: r.reply,
    suggestion:
      r.suggestion_id && r.suggestion_body && r.suggestion_state
        ? { id: r.suggestion_id, text: r.suggestion_body, state: r.suggestion_state }
        : null,
  }
}

/** The calling person's revision and epoch: 1 and 0 for a space never written. */
async function readSpaceState(c: pg.PoolClient): Promise<{ revision: number; epoch: number }> {
  const { rows } = await c.query<{ revision: string; epoch: string }>(
    `SELECT revision, epoch FROM sophia.personal_spaces WHERE owner_id = sophia.actor_id()`,
  )
  const row = rows[0]
  return row ? { revision: Number(row.revision), epoch: Number(row.epoch) } : { revision: 1, epoch: 0 }
}

const readRevision = async (c: pg.PoolClient) => (await readSpaceState(c)).revision

/** The calling person's epoch: 0 until their space is first erased, one more with each erasure (0021). */
export const readPersonalEpoch = async (c: pg.PoolClient) => (await readSpaceState(c)).epoch

/**
 * In a personal write's transaction, before it: holds the space and refuses (request_erased) a write made against
 * another epoch than the space's, so one issued before an erasure writes nothing however late it arrives (0021).
 */
export async function fencePersonalWrite(c: pg.PoolClient, epoch: number): Promise<void> {
  await c.query('SELECT sophia.personal_fence($1)', [epoch])
}

/**
 * How many notes and carried notes a read lists (A10's maxItems). The writes keep a space within them (0021: 2000 notes,
 * 2000 carried per person), so these only stand guard: the newest are listed, in their order.
 */
export const PERSONAL_NOTE_LIMIT = 2000
export const PERSONAL_RELEASE_LIMIT = 2000

async function readNotes(c: pg.PoolClient): Promise<PersonalNote[]> {
  const { rows } = await c.query<{
    id: string
    body: string
    kept_by: 'person' | 'sophia'
    from_turn: string | null
    created_at: Date
  }>(
    `SELECT * FROM (SELECT id, body, kept_by, from_turn, created_at FROM sophia.personal_notes
      WHERE owner_id = sophia.actor_id() AND state = 'kept' ORDER BY created_at DESC, id DESC LIMIT $1) newest
      ORDER BY created_at, id`,
    [PERSONAL_NOTE_LIMIT],
  )
  return rows.map((r) => ({
    id: r.id,
    text: r.body,
    keptBy: r.kept_by,
    fromTurnId: r.from_turn,
    createdAt: r.created_at.toISOString(),
  }))
}

/** The person's carried notes; a project they can no longer read shows no title. */
async function readReleases(c: pg.PoolClient): Promise<PersonalRelease[]> {
  const { rows } = await c.query<{
    id: string
    note_id: string | null
    project_id: string
    title: string | null
    body: string
    created_at: Date
  }>(
    `SELECT * FROM (SELECT r.id, r.note_id, r.project_id, p.title, r.body, r.created_at
       FROM sophia.personal_releases r LEFT JOIN sophia.projects p ON p.id = r.project_id
      WHERE r.owner_id = sophia.actor_id() ORDER BY r.created_at DESC, r.id DESC LIMIT $1) newest
      ORDER BY created_at, id`,
    [PERSONAL_RELEASE_LIMIT],
  )
  return rows.map((r) => ({
    id: r.id,
    noteId: r.note_id,
    projectId: r.project_id,
    projectTitle: r.title,
    text: r.body,
    createdAt: r.created_at.toISOString(),
  }))
}

/** The days on which the person wrote, over the whole conversation, as `timeZone` counts them. */
async function readDays(c: pg.PoolClient, timeZone: string): Promise<number> {
  const { rows } = await c.query<{ days: string }>(
    `SELECT count(DISTINCT (created_at AT TIME ZONE $1)::date) AS days FROM sophia.personal_turns
      WHERE owner_id = sophia.actor_id() AND author = 'person'`,
    [timeZone],
  )
  return Number(onlyRow(rows, 'days').days)
}

/**
 * The calling person's space, without the companion's state (the API adds it): the latest turns in order, whether
 * earlier ones exist, the days of the whole conversation in `timeZone` (an IANA name the database knows), the kept
 * notes and the carried ones. Call inside withActor(..., "read").
 */
export async function readPersonalSpace(
  c: pg.PoolClient,
  timeZone = 'UTC',
  limit = PERSONAL_TURN_LIMIT,
): Promise<Omit<PersonalSpace, 'companion'>> {
  const { rows } = await c.query<TurnRow>(`${TURNS} ORDER BY t.seq DESC LIMIT $1`, [limit + 1])
  return {
    ...(await readSpaceState(c)),
    days: await readDays(c, timeZone),
    turns: rows.slice(0, limit).map(turnOf).toReversed(),
    earlier: rows.length > limit,
    notes: await readNotes(c),
    releases: await readReleases(c),
  }
}

/** The newest page of turns before `before` (a seq), in order, and whether earlier ones exist: reading back. */
export async function readPersonalTurnsBefore(
  c: pg.PoolClient,
  before: number,
  limit = PERSONAL_PAGE_LIMIT,
): Promise<PersonalEarlierTurns> {
  const { rows } = await c.query<TurnRow>(`${TURNS} AND t.seq < $1 ORDER BY t.seq DESC LIMIT $2`, [before, limit + 1])
  return { turns: rows.slice(0, limit).map(turnOf).toReversed(), earlier: rows.length > limit }
}

/**
 * The turn a held input keeps (0098), read through the caller's own input row: the exact turn its receipt names, as
 * every Personal read shows it; null when the caller has no such input. For personal-inputs.ts; not in the index.
 */
export async function readPersonalInputTurn(c: pg.PoolClient, inputId: string): Promise<PersonalTurn | null> {
  const { rows } = await c.query<TurnRow>(
    `${TURNS} AND t.id = (SELECT i.turn_id FROM sophia.personal_inputs i
                           WHERE i.owner_id = sophia.actor_id() AND i.id = $1)`,
    [inputId],
  )
  const row = rows[0]
  return row ? turnOf(row) : null
}

/** Turns after `after`, and whether any reply is still pending: what a waiting client polls. */
export async function readPersonalTurnsAfter(c: pg.PoolClient, after: number): Promise<PersonalTurnPage> {
  const { rows } = await c.query<TurnRow>(`${TURNS} AND t.seq > $1 ORDER BY t.seq LIMIT $2`, [
    after,
    PERSONAL_PAGE_LIMIT,
  ])
  const pending = await c.query<{ pending: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM sophia.personal_turns WHERE owner_id = sophia.actor_id() AND reply = 'pending'
       AND sophia.personal_reply_state(reply, asked_at, answering_since) = 'pending') AS pending`,
  )
  return { revision: await readRevision(c), turns: rows.map(turnOf), pending: onlyRow(pending.rows, 'pending').pending }
}

/** Everything kept for the calling person: every turn, the notes, the carried notes. */
/** How many turns one page of the export holds (A10's maxItems). */
export const PERSONAL_EXPORT_PAGE = 1000

/**
 * Everything the personal space keeps, a page of turns at a time: the turns after `after` (a seq), in order, and where
 * the next page starts (null on the last); the notes and the carried notes, bounded, on every page.
 */
export async function readPersonalExport(
  c: pg.PoolClient,
  after = 0,
  limit = PERSONAL_EXPORT_PAGE,
): Promise<Omit<PersonalExport, 'exportedAt'>> {
  const { rows } = await c.query<TurnRow>(`${TURNS} AND t.seq > $1 ORDER BY t.seq LIMIT $2`, [after, limit + 1])
  const turns = rows.slice(0, limit).map(turnOf)
  const next = rows.length > limit ? (turns.at(-1)?.seq ?? null) : null
  return { turns, next, notes: await readNotes(c), releases: await readReleases(c) }
}

/** What the companion answers from: the pending turn, the conversation up to it, and the notes the person keeps. */
export interface CompanionContext {
  asked: PersonalTurn
  history: Array<{ author: 'person' | 'sophia'; text: string }>
  notes: string[]
}

/**
 * The context for answering `turnId` under `claim` (claimPersonalReply), its lease renewed as it goes to the companion;
 * or null when that turn is not the caller's, no longer waits, or is held by another attempt (this process stalled
 * past its claim): only one attempt asks the companion, so the person's words go to it once. Call inside
 * withActor(..., "write").
 */
export async function readCompanionContext(
  c: pg.PoolClient,
  turnId: string,
  claim: string,
  depth = 20,
): Promise<CompanionContext | null> {
  const held = await c.query<{ held: boolean }>('SELECT sophia.renew_personal_reply($1, $2) AS held', [turnId, claim])
  if (!onlyRow(held.rows, 'renew_personal_reply').held) return null
  const asked = (await c.query<TurnRow>(`${TURNS} AND t.id = $1`, [turnId])).rows[0]
  if (!asked || asked.author !== 'person' || asked.reply !== 'pending') return null
  const controlled = await personalAnswerControlsInstalled(c)
  const { rows } = await c.query<{ author: 'person' | 'sophia'; body: string }>(HISTORY(controlled), [asked.seq, depth])
  const notes = await readNotes(c)
  return {
    asked: turnOf(asked),
    history: rows.toReversed().map((r) => ({ author: r.author, text: r.body })),
    notes: notes.map((n) => n.text),
  }
}

/**
 * A welcome is due: the last turn, held person turns aside (NOT_HELD, as 0099), is more than an hour old and is not
 * already one. None is due in a space with no other turn.
 */
const WELCOME_DUE = `SELECT (t.created_at < now() - interval '1 hour' AND NOT (t.author = 'sophia' AND t.reply_to IS NULL)) AS due
  FROM sophia.personal_turns t WHERE t.owner_id = sophia.actor_id() AND ${NOT_HELD('t')} ORDER BY t.seq DESC LIMIT 1`

/**
 * What Sophia's welcome back is written from, for the attempt holding the welcome's `claim` (beginPersonalGreeting), its
 * lease renewed as it goes to the companion; or null when none is due or another attempt holds it (this process stalled
 * past its claim): no companion is asked then. Call inside withActor(..., "write").
 */
export async function readWelcomeContext(
  c: pg.PoolClient,
  claim: string,
  depth = 20,
): Promise<Omit<CompanionContext, 'asked'> | null> {
  const held = await c.query<{ held: boolean }>('SELECT sophia.renew_personal_greeting($1) AS held', [claim])
  if (!onlyRow(held.rows, 'renew_personal_greeting').held) return null
  const due = (await c.query<{ due: boolean }>(WELCOME_DUE)).rows[0]?.due ?? false
  if (!due) return null
  const controlled = await personalAnswerControlsInstalled(c)
  const { rows } = await c.query<TurnRow>(`${TURNS} AND ${contextOf(controlled)('t')} ORDER BY t.seq DESC LIMIT $1`, [
    depth,
  ])
  const notes = await readNotes(c)
  return {
    history: rows.toReversed().map((r) => ({ author: r.author, text: r.body })),
    notes: notes.map((n) => n.text),
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Writes. Each is one sophia.* function; call inside withActor(..., "write").

async function receipt(c: pg.PoolClient, statement: string, sql: string, params: unknown[]): Promise<PersonalReceipt> {
  const { rows } = await c.query<{ receipt: PersonalReceipt }>(sql, params)
  return onlyRow(rows, statement).receipt
}

/** A keyed write asked only to replay (no companion runs here): the receipt its key keeps, or null; nothing is written. */
async function replay(
  c: pg.PoolClient,
  statement: string,
  sql: string,
  params: unknown[],
): Promise<PersonalReceipt | null> {
  const { rows } = await c.query<{ receipt: PersonalReceipt | null }>(sql, params)
  return onlyRow(rows, statement).receipt
}

export const replayPersonalTurn = (c: pg.PoolClient, key: string, text: string) =>
  replay(c, 'send_personal_turn', 'SELECT sophia.send_personal_turn($1, $2, true) AS receipt', [key, text])

export const replayPersonalRetry = (c: pg.PoolClient, key: string, turnId: string) =>
  replay(c, 'retry_personal_turn', 'SELECT sophia.retry_personal_turn($1, $2, true) AS receipt', [key, turnId])

export const replayPersonalGreeting = (c: pg.PoolClient, key: string, name: string | null) =>
  replay(c, 'begin_personal_greeting', 'SELECT sophia.begin_personal_greeting($1, $2, true) AS receipt', [key, name])

export const sendPersonalTurn = (c: pg.PoolClient, key: string, text: string) =>
  receipt(c, 'send_personal_turn', 'SELECT sophia.send_personal_turn($1, $2) AS receipt', [key, text])

export const retryPersonalTurn = (c: pg.PoolClient, key: string, turnId: string) =>
  receipt(c, 'retry_personal_turn', 'SELECT sophia.retry_personal_turn($1, $2) AS receipt', [key, turnId])

export const decidePersonalSuggestion = (
  c: pg.PoolClient,
  key: string,
  suggestionId: string,
  decision: 'keep' | 'dismiss',
) =>
  receipt(c, 'decide_personal_suggestion', 'SELECT sophia.decide_personal_suggestion($1, $2, $3) AS receipt', [
    key,
    suggestionId,
    decision,
  ])

export const keepPersonalNote = (
  c: pg.PoolClient,
  key: string,
  note: { text: string; fromTurnId?: string; suggestionId?: string },
) =>
  receipt(c, 'keep_personal_note', 'SELECT sophia.keep_personal_note($1, $2, $3, $4) AS receipt', [
    key,
    note.text,
    note.fromTurnId ?? null,
    note.suggestionId ?? null,
  ])

/** The undo of keeping a note: its message stays, and a suggestion it kept is offered again. */
export const forgetPersonalNote = (c: pg.PoolClient, key: string, noteId: string) =>
  receipt(c, 'forget_personal_note', 'SELECT sophia.forget_personal_note($1, $2) AS receipt', [key, noteId])

/** What forgetting a note's words would delete (0210), for the person to see first. Call inside withActor(…, "read"). */
export async function previewPersonalForget(c: pg.PoolClient, noteId: string): Promise<PersonalForgetPreview> {
  const { rows } = await c.query<{ preview: PersonalForgetPreview }>(
    'SELECT sophia.preview_personal_forget($1) AS preview',
    [noteId],
  )
  return onlyRow(rows, 'preview_personal_forget').preview
}

/** Forget a note and exactly the messages its preview listed (`reach`), for good. */
export const forgetPersonalWords = (c: pg.PoolClient, key: string, noteId: string, reach: string) =>
  receipt(c, 'forget_personal_words', 'SELECT sophia.forget_personal_words($1, $2, $3) AS receipt', [
    key,
    noteId,
    reach,
  ])

/** `shownName` is how the note is attributed in the project: the name the person shows, never an id. */
export const carryPersonalNote = (
  c: pg.PoolClient,
  key: string,
  noteId: string,
  projectId: string,
  shownName: string | null,
) =>
  receipt(c, 'carry_personal_note', 'SELECT sophia.carry_personal_note($1, $2, $3, $4) AS receipt', [
    key,
    noteId,
    projectId,
    shownName,
  ])

export const takeBackPersonalRelease = (c: pg.PoolClient, key: string, releaseId: string) =>
  receipt(c, 'take_back_personal_release', 'SELECT sophia.take_back_personal_release($1, $2) AS receipt', [
    key,
    releaseId,
  ])

export const erasePersonalSpace = (c: pg.PoolClient, key: string, confirm: string) =>
  receipt(c, 'erase_personal_space', 'SELECT sophia.erase_personal_space($1, $2) AS receipt', [key, confirm])

/** The companion's reply to a pending turn, and at most one note it suggests. A turn already answered keeps its reply. */
export async function recordPersonalReply(
  c: pg.PoolClient,
  turnId: string,
  claim: string,
  text: string,
  suggestion: string | null,
): Promise<void> {
  await c.query('SELECT sophia.record_personal_reply($1, $2, $3, $4)', [turnId, claim, text, suggestion])
}

/**
 * The claim under which this process may answer the pending turn, or null while another process is answering it. The
 * reply or the failure is written only under it (0021).
 */
/** The person's next turn for the companion to answer (one at a time, in order), or null. */
export async function nextPersonalReply(c: pg.PoolClient): Promise<string | null> {
  const { rows } = await c.query<{ turn: string | null }>('SELECT sophia.next_personal_reply() AS turn')
  return onlyRow(rows, 'next_personal_reply').turn
}

export async function claimPersonalReply(c: pg.PoolClient, turnId: string): Promise<string | null> {
  const { rows } = await c.query<{ claim: string | null }>('SELECT sophia.claim_personal_reply($1) AS claim', [turnId])
  return onlyRow(rows, 'claim_personal_reply').claim
}

/** What a welcome request writes or waits for: the key's receipt, or 'writing' while another attempt of it holds it. */
type Greeting = PersonalReceipt | 'writing'

const greeting = <T extends object>(answer: T | { writing: true }): T | 'writing' =>
  'writing' in answer ? 'writing' : answer

/**
 * A welcome back asked for under `key`: its receipt when the key has one, or nothing is due, or another request is
 * getting it; the claim to write it under when this request may ask the companion (then recordPersonalGreeting, or
 * releasePersonalGreeting when it couldn't); 'writing' while an earlier attempt of the same request still is.
 */
export async function beginPersonalGreeting(
  c: pg.PoolClient,
  key: string,
  name: string | null,
): Promise<Greeting | { claim: string }> {
  const { rows } = await c.query<{ receipt: PersonalReceipt | { claim: string } | { writing: true } }>(
    'SELECT sophia.begin_personal_greeting($1, $2) AS receipt',
    [key, name],
  )
  return greeting(onlyRow(rows, 'begin_personal_greeting').receipt)
}

/**
 * Sophia's welcome back under `key` and the claim the first step gave; written only while that claim holds and one is
 * still due. 'writing' when a later attempt of the same request took the claim over: that one settles the key.
 */
export async function recordPersonalGreeting(
  c: pg.PoolClient,
  key: string,
  claim: string,
  name: string | null,
  text: string,
): Promise<Greeting> {
  const { rows } = await c.query<{ receipt: PersonalReceipt | { writing: true } }>(
    'SELECT sophia.record_personal_greeting($1, $2, $3, $4) AS receipt',
    [key, claim, name, text],
  )
  return greeting(onlyRow(rows, 'record_personal_greeting').receipt)
}

/** Whether this process still holds the turn's claim, renewing it: a call to the companion watches it (0021). */
export async function renewPersonalReply(c: pg.PoolClient, turnId: string, claim: string): Promise<boolean> {
  const { rows } = await c.query<{ held: boolean }>('SELECT sophia.renew_personal_reply($1, $2) AS held', [
    turnId,
    claim,
  ])
  return onlyRow(rows, 'renew_personal_reply').held
}

/** Whether this attempt still holds the welcome's claim, renewing it: a call to the companion watches it (0021). */
export async function renewPersonalGreeting(c: pg.PoolClient, claim: string): Promise<boolean> {
  const { rows } = await c.query<{ held: boolean }>('SELECT sophia.renew_personal_greeting($1) AS held', [claim])
  return onlyRow(rows, 'renew_personal_greeting').held
}

/**
 * A call to the companion begins (an erasure anywhere waits for it to end): an id, nothing of the words. It returns the
 * space's epoch it began in.
 */
export async function beginCompanionCall(c: pg.PoolClient, callId: string): Promise<number> {
  const { rows } = await c.query<{ epoch: string }>('SELECT sophia.begin_companion_call($1) AS epoch', [callId])
  return Number(onlyRow(rows, 'begin_companion_call').epoch)
}

export async function endCompanionCall(c: pg.PoolClient, callId: string): Promise<void> {
  await c.query('SELECT sophia.end_companion_call($1)', [callId])
}

/** How many of the caller's calls to the companion begun before the latest erasure are in flight, in any process. */
export async function erasedCompanionCalls(c: pg.PoolClient): Promise<number> {
  const { rows } = await c.query<{ running: number }>('SELECT sophia.erased_companion_calls() AS running')
  return onlyRow(rows, 'erased_companion_calls').running
}

/** Every call to the companion begun before the latest erasure is let go: the erasure waited for them. */
export async function forgetErasedCompanionCalls(c: pg.PoolClient): Promise<void> {
  await c.query('SELECT sophia.forget_erased_companion_calls()')
}

/** The companion couldn't write the welcome: its claim goes, so the same request may ask again at once. */
export async function releasePersonalGreeting(c: pg.PoolClient, claim: string): Promise<void> {
  await c.query('SELECT sophia.release_personal_greeting($1)', [claim])
}

/** The companion could not answer: the turn says so, under this process's claim, and the person may ask again. */
export async function failPersonalReply(c: pg.PoolClient, turnId: string, claim: string): Promise<void> {
  await c.query('SELECT sophia.fail_personal_reply($1, $2)', [turnId, claim])
}

// ---------------------------------------------------------------------------------------------------------------
// INC03-CC-003 A3 (0103, A54): the versioned owner reads of a conversation with controlled inputs. Each turn as it is
// kept (its reply may be `withdrawn`), with its automatic input's control, and whether it is activity and model context.
// Old unversioned reads refuse an owner with controlled inputs (routes/personal.ts); these are the only ones that
// represent them. Call inside withActor(..., "read") with 0103 installed.

interface ControlledTurnRow {
  id: string
  seq: string
  author: 'person' | 'sophia'
  body: string
  created_at: Date
  reply_to: string | null
  reply: 'pending' | 'answered' | 'failed' | 'recorded' | 'withdrawn' | null
  suggestion_id: string | null
  suggestion_body: string | null
  suggestion_state: 'open' | 'kept' | null
  input_id: string | null
  control_state: 'active' | 'held' | 'withdrawn' | null
  control_revision: number | null
  prompt: boolean
  activity: boolean
}

/** One turn of a controlled read (A54 PersonalControlledTurn). */
export interface PersonalControlledTurn {
  id: string
  seq: number
  author: 'person' | 'sophia'
  text: string
  createdAt: string
  replyTo: string | null
  reply: 'pending' | 'answered' | 'failed' | 'recorded' | 'withdrawn' | null
  suggestion: { id: string; text: string; state: 'open' | 'kept' } | null
  input: { inputId: string; control: 'active' | 'held' | 'withdrawn'; revision: number } | null
  prompt: 'eligible' | 'excluded'
  activity: boolean
}

const CONTROLLED_TURNS = `SELECT t.id, t.seq, t.author, t.body, t.created_at, t.reply_to,
    sophia.personal_reply_state(t.reply, t.asked_at, t.answering_since) AS reply,
    sg.id AS suggestion_id, sg.body AS suggestion_body, sg.state AS suggestion_state,
    i.id AS input_id, CASE WHEN i.id IS NULL THEN NULL ELSE coalesce(k.state, 'active') END AS control_state,
    CASE WHEN i.id IS NULL THEN NULL ELSE coalesce(k.revision, 0) END AS control_revision,
    (${PROMPT_ELIGIBLE('t')}) AS prompt, (${NOT_HELD('t')}) AS activity
  FROM sophia.personal_turns t
  LEFT JOIN sophia.personal_suggestions sg ON sg.owner_id = t.owner_id AND sg.turn_id = t.id
  LEFT JOIN sophia.personal_inputs i ON i.owner_id = t.owner_id AND i.turn_id = t.id
  LEFT JOIN sophia.personal_answer_controls k ON k.owner_id = i.owner_id AND k.input_id = i.id
  WHERE t.owner_id = sophia.actor_id()`

function controlledTurnOf(r: ControlledTurnRow): PersonalControlledTurn {
  return {
    id: r.id,
    seq: Number(r.seq),
    author: r.author,
    text: r.body,
    createdAt: r.created_at.toISOString(),
    replyTo: r.reply_to,
    reply: r.reply,
    suggestion:
      r.suggestion_id && r.suggestion_body && r.suggestion_state
        ? { id: r.suggestion_id, text: r.suggestion_body, state: r.suggestion_state }
        : null,
    input:
      r.input_id && r.control_state
        ? { inputId: r.input_id, control: r.control_state, revision: r.control_revision ?? 0 }
        : null,
    prompt: r.prompt ? 'eligible' : 'excluded',
    activity: r.activity,
  }
}

/** How many turns one controlled page or export page holds. */
export const PERSONAL_CONTROLLED_PAGE = 100

/** A page of the controlled conversation (A54 PersonalControlledTurnPage). */
export interface PersonalControlledTurnPage {
  revision: number
  epoch: number
  turns: PersonalControlledTurn[]
  /** Whether turns older than the first one here exist. */
  earlier: boolean
  /** Whether any reply is still pending, as the old poll says. */
  pending: boolean
}

/**
 * The controlled conversation, a page at a time: the newest turns (no cursor), those after `after` (polling, oldest
 * first) or those before `before` (reading back). One read transaction; no cross-stream snapshot is claimed.
 */
export async function readPersonalControlledTurns(
  c: pg.PoolClient,
  cursor: { after?: number; before?: number },
  limit = PERSONAL_CONTROLLED_PAGE,
): Promise<PersonalControlledTurnPage> {
  let turns: PersonalControlledTurn[]
  let earlier: boolean
  if (cursor.after !== undefined) {
    const { rows } = await c.query<ControlledTurnRow>(`${CONTROLLED_TURNS} AND t.seq > $1 ORDER BY t.seq LIMIT $2`, [
      cursor.after,
      limit,
    ])
    turns = rows.map(controlledTurnOf)
    const first = turns[0]?.seq ?? cursor.after + 1
    earlier =
      (
        await c.query<{ earlier: boolean }>(
          'SELECT EXISTS(SELECT 1 FROM sophia.personal_turns WHERE owner_id = sophia.actor_id() AND seq < $1) AS earlier',
          [first],
        )
      ).rows[0]?.earlier ?? false
  } else {
    const before = cursor.before ?? Number.MAX_SAFE_INTEGER
    const { rows } = await c.query<ControlledTurnRow>(
      `${CONTROLLED_TURNS} AND t.seq < $1 ORDER BY t.seq DESC LIMIT $2`,
      [before, limit + 1],
    )
    turns = rows.slice(0, limit).map(controlledTurnOf).toReversed()
    earlier = rows.length > limit
  }
  const pending = await c.query<{ pending: boolean }>(
    `SELECT EXISTS(SELECT 1 FROM sophia.personal_turns WHERE owner_id = sophia.actor_id() AND reply = 'pending'
       AND sophia.personal_reply_state(reply, asked_at, answering_since) = 'pending') AS pending`,
  )
  const { revision, epoch } = await readSpaceState(c)
  return { revision, epoch, turns, earlier, pending: onlyRow(pending.rows, 'pending').pending }
}

/** One page of the versioned export (A54 PersonalControlledExport, without exportedAt). */
export interface PersonalControlledExportPage {
  epoch: number
  turns: PersonalControlledTurn[]
  next: number | null
  /** Each automatic input whose turn is on this page, as it stands (personal_answer_control_view). */
  inputs: Array<Record<string, unknown>>
  notes: PersonalNote[]
  releases: PersonalRelease[]
}

/**
 * Everything the controlled space keeps, a page of turns at a time after `after` (a seq): the turns, every automatic
 * input on the page with its whole admission history, control, calls and withheld answers, and the notes and carried
 * notes, bounded, on every page.
 */
export async function readPersonalControlledExport(
  c: pg.PoolClient,
  after = 0,
  limit = PERSONAL_CONTROLLED_PAGE,
): Promise<PersonalControlledExportPage> {
  const { rows } = await c.query<ControlledTurnRow>(`${CONTROLLED_TURNS} AND t.seq > $1 ORDER BY t.seq LIMIT $2`, [
    after,
    limit + 1,
  ])
  const turns = rows.slice(0, limit).map(controlledTurnOf)
  const next = rows.length > limit ? (turns.at(-1)?.seq ?? null) : null
  const inputs = await inputViewsOf(c, turns)
  const { epoch } = await readSpaceState(c)
  return { epoch, turns, next, inputs, notes: await readNotes(c), releases: await readReleases(c) }
}

/** Each automatic input whose turn is among `turns`, in turn order, as it stands (personal_answer_control_view). */
async function inputViewsOf(
  c: pg.PoolClient,
  turns: PersonalControlledTurn[],
): Promise<Array<Record<string, unknown>>> {
  const inputs: Array<Record<string, unknown>> = []
  for (const turn of turns) {
    if (!turn.input) continue
    const view = await c.query<{ view: Record<string, unknown> }>(
      'SELECT sophia.personal_answer_control_view($1) AS view',
      [turn.input.inputId],
    )
    inputs.push(onlyRow(view.rows, 'personal_answer_control_view').view)
  }
  return inputs
}

/** The whole initial read of a controlled space (A55), without the companion's state (the API adds it). */
export interface PersonalControlledSpaceRead {
  revision: number
  epoch: number
  /** The days on which the person wrote, over the whole conversation, as `timeZone` counts them (readDays). */
  days: number
  turns: PersonalControlledTurn[]
  earlier: boolean
  pending: boolean
  /** Each automatic input whose turn is on this page, as it stands (personal_answer_control_view). */
  inputs: Array<Record<string, unknown>>
  notes: PersonalNote[]
  releases: PersonalRelease[]
}

/**
 * The calling person's space with controlled inputs, read whole (A55): the newest controlled page with its pending
 * and earlier flags and the views of its inputs, the days of the whole conversation in `timeZone` (the same count as
 * readPersonalSpace), and the notes and carried notes. Call inside one withActor(..., "read"): one snapshot.
 */
export async function readPersonalControlledSpace(
  c: pg.PoolClient,
  timeZone = 'UTC',
): Promise<PersonalControlledSpaceRead> {
  const days = await readDays(c, timeZone)
  const page = await readPersonalControlledTurns(c, {})
  return {
    revision: page.revision,
    epoch: page.epoch,
    days,
    turns: page.turns,
    earlier: page.earlier,
    pending: page.pending,
    inputs: await inputViewsOf(c, page.turns),
    notes: await readNotes(c),
    releases: await readReleases(c),
  }
}
