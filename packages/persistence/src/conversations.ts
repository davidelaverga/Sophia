// Saved project conversations (CON-01; db/migrations/0063, contract amendment A33). Reads run under the calling member
// and see only the projects they belong to (RLS); a conversation or message they cannot see answers as one that does
// not exist. Writes are sophia.* functions that check the caller's current role before an earlier request under the
// key is read, are idempotent per project, actor and key, and answer with a receipt of ids, never text: the API reads
// the records back under the caller, so a replay of a since-withdrawn message comes back withdrawn.
import type pg from 'pg'
import type {
  ConversationCapability,
  ConversationList,
  ConversationMessage,
  ConversationMessagePage,
  ConversationPolicy,
  ConversationReply,
  ConversationSummary,
  ProjectionCoverage,
  WorkSourceReceipts,
} from '@sophia/contracts'
import { DomainError } from '@sophia/domain'
import { safeInt } from './bigint.ts'
import { onlyRow } from './rows.ts'

/** Conversations a list holds: the newest by activity (`more` says when there are others). */
export const CONVERSATION_LIST_LIMIT = 200
/** Messages a page holds. */
export const CONVERSATION_PAGE_LIMIT = 50
/** A row's opening: the newest message's first characters, as written. */
export const CONVERSATION_OPENING = 140

/**
 * The saved-text policy's notice (CON-01 binding map §5), shown before a first message and in the context's help. What
 * it says is Davide's decision 8 (D-1, for the test cohort): who reads, how long, who removes, and what removal can't
 * reach. What asking Sophia sends, and to whom, is added before Ask is enabled.
 */
export const CONVERSATION_NOTICE =
  'Titles and messages here are saved for this project, and its current members can read them. ' +
  'They’re kept for the life of the project until they’re withdrawn or erased, unless a stricter organization rule applies. ' +
  'You can withdraw your own messages; admins can remove any message or erase a conversation. ' +
  'Hosted backups keep their own retention, and what someone has already seen can’t be unseen. ' +
  'Live room audio is not saved here.'

/** The write receipt: ids only. */
export interface ConversationReceipt {
  conversationId: string
  messageId: string
  sophia: 'asked' | 'not_asked'
  replyId: string | null
}

export interface ConversationStartWrite {
  title: string
  text: string
  askSophia: boolean
}

export interface ConversationSendWrite {
  text: string
  askSophia: boolean
}

// ---------------------------------------------------------------------------------------------------------------------
// The page cursor: opaque to the client, bound to its conversation, never a permission.

const CURSOR = /^c1\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([1-9][0-9]{0,15})$/

export const conversationCursor = (conversationId: string, seq: number) =>
  Buffer.from(`c1.${conversationId}.${seq}`).toString('base64url')

/** The seq a cursor reads before, refused unless it is well-formed and names this conversation. */
export function cursorSeq(conversationId: string, cursor: string): number {
  const decoded = /^[A-Za-z0-9_-]{1,200}$/.test(cursor) ? Buffer.from(cursor, 'base64url').toString('utf8') : ''
  const m = CURSOR.exec(decoded)
  if (!m || m[1] !== conversationId)
    throw new DomainError('invalid_request', 'This cursor is not one of this conversation’s')
  const seq = Number(m[2])
  if (!Number.isSafeInteger(seq))
    throw new DomainError('invalid_request', 'This cursor is not one of this conversation’s')
  return seq
}

// ---------------------------------------------------------------------------------------------------------------------
// Reads.

const NOT_ASSESSED: ProjectionCoverage = {
  state: 'not_assessed',
  complete: false,
  fromSeq: null,
  throughSeq: null,
  newer: 0,
  generatedAt: null,
  replyId: null,
  eligibilityRevision: null,
  ledgerRevision: null,
}

interface SummaryRow {
  id: string
  title: string
  revision: string
  last_at: Date
  contributors: { actorId: string; name: string | null }[]
  sophia: boolean
  last_author: 'member' | 'sophia' | null
  last_actor: string | null
  last_name: string | null
  last_text: string | null
  last_at_message: Date | null
  last_seq: string | null
  message_seq: string
}

/** How many contributors a summary names: A33's `ConversationSummary.contributors` `maxItems`. */
const CONTRIBUTORS_NAMED = 200

// Contributors: members whose messages are not withdrawn, in the order they first wrote, named as the project's members
// see them (0062's actor_label: their current display name, else the name their newest message kept when it isn't an
// address). At most CONTRIBUTORS_NAMED, so a summary never says more than A33 lets it: the first of them to write,
// except that the reader, whenever they wrote here, is always among them (in the last place kept, when they first wrote
// later), so «Mine» and «You» stay true for them. A writer beyond them is named on every message they wrote. Sophia: an
// answer of hers that is not withdrawn. The opening: the newest message not withdrawn.
const summaries = (sourceBoundWork: boolean) => `SELECT c.id, c.title, c.revision, c.last_at, c.message_seq,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('actorId', x.actor_id,
        'name', sophia.actor_label(c.project_id, x.actor_id, x.name)) ORDER BY x.first_seq), '[]')
       FROM (SELECT m.actor_id, min(m.seq) AS first_seq, (array_agg(m.author_name ORDER BY m.seq DESC))[1] AS name
               FROM sophia.conversation_messages m
              WHERE m.conversation_id = c.id AND m.author = 'member' AND m.withdrawn_at IS NULL
              GROUP BY m.actor_id
              ORDER BY (m.actor_id = sophia.actor_id()) DESC, min(m.seq)
              LIMIT ${CONTRIBUTORS_NAMED}) x) AS contributors,
    EXISTS (SELECT 1 FROM sophia.conversation_messages s
             WHERE s.conversation_id = c.id AND s.author = 'sophia' AND s.withdrawn_at IS NULL) AS sophia,
    l.author AS last_author, l.actor_id AS last_actor,
    CASE WHEN l.author = 'member' THEN sophia.actor_label(c.project_id, l.actor_id, l.author_name) END AS last_name,
    left(l.body, ${CONVERSATION_OPENING}) AS last_text, l.created_at AS last_at_message, l.seq AS last_seq
  FROM sophia.conversations c
  LEFT JOIN LATERAL (
    SELECT m.author, m.actor_id, m.author_name, ${projectedWorkBody(sourceBoundWork)} AS body, m.created_at, m.seq
      FROM sophia.conversation_messages m ${workEvidenceJoin(sourceBoundWork)}
     WHERE m.conversation_id = c.id AND m.withdrawn_at IS NULL
       ${sourceBoundWork ? 'AND (evidence.bound IS NULL OR evidence.body IS NOT NULL)' : ''}
     ORDER BY m.seq DESC LIMIT 1
  ) l ON true`

function workEvidenceJoin(enabled: boolean): string {
  return enabled
    ? `LEFT JOIN LATERAL (SELECT true AS bound, b.* FROM sophia.read_source_bound_work(m.project_id,m.reply_id) b) evidence ON true`
    : ''
}

function projectedWorkBody(enabled: boolean): string {
  return enabled ? 'CASE WHEN evidence.bound THEN evidence.body ELSE m.body END' : 'm.body'
}

function summaryOf(r: SummaryRow): ConversationSummary {
  return {
    id: r.id,
    title: r.title,
    revision: safeInt(r.revision, 'conversation.revision'),
    summary: null,
    summaryCoverage: NOT_ASSESSED,
    lastAt: r.last_at.toISOString(),
    // The highest place taken here, withdrawn messages included, read with this row: an order observed, not
    // eligibility (CON-01-CC-0023).
    messageSeq: safeInt(r.message_seq, 'conversation.messageSeq'),
    contributors: r.contributors.map((c) => ({ actorId: c.actorId, name: c.name ?? 'A member' })),
    sophia: r.sophia,
    openQuestions: 0,
    questionsCoverage: NOT_ASSESSED,
    // No CON-01 path associates an output with a conversation (binding map §10).
    output: null,
    lastMessage:
      r.last_author && r.last_text !== null && r.last_at_message && r.last_seq !== null
        ? {
            author: r.last_author,
            actorId: r.last_actor,
            name: r.last_author === 'sophia' ? 'Sophia' : r.last_name,
            text: r.last_text,
            at: r.last_at_message.toISOString(),
            seq: safeInt(r.last_seq, 'conversation.lastMessage.seq'),
          }
        : null,
  }
}

interface Access {
  member: boolean
  writer: boolean
  admin: boolean
  state: 'enabled' | 'read_only' | null
  policy: string | null
}

async function accessOf(c: pg.PoolClient, projectId: string): Promise<Access> {
  const { rows } = await c.query<{ access: Access }>('SELECT sophia.conversation_access($1) AS access', [projectId])
  return onlyRow(rows, 'conversation_access').access
}

/** A reason code as A33's askReason holds it. */
const ASK_REASON = /^[a-z][a-z_]{0,62}$/

/**
 * Whether Sophia would answer this caller's ask in the project now: null when she would, else why not (0089). Advisory:
 * the Ask itself is decided again when sent. Anything but null or a reason code is an error, never an answer.
 */
async function askReasonOf(c: pg.PoolClient, projectId: string): Promise<string | null> {
  const { rows } = await c.query<{ reason: unknown }>('SELECT sophia.conversation_ask_capability($1) AS reason', [
    projectId,
  ])
  const { reason } = onlyRow(rows, 'conversation_ask_capability')
  if (reason === null || (typeof reason === 'string' && ASK_REASON.test(reason))) return reason
  throw new Error('conversation_ask_capability returned no reason code')
}

function capabilityOf(a: Access, askReason: string | null): ConversationCapability {
  const write = a.writer && a.state === 'enabled'
  return {
    state: a.state ?? 'off',
    write,
    moderate: a.admin,
    // Available only on the database's own null, for a writer here now; otherwise its reason, which says nothing of a
    // grant to whoever is outside its cohort (0089).
    ...(askReason === null && write
      ? { ask: 'available' as const, askReason: null }
      : { ask: 'unavailable' as const, askReason: askReason ?? 'replies_not_enabled' }),
  }
}

const policyOf = (a: Access): ConversationPolicy | null =>
  a.policy === 'conversation-text-v1'
    ? {
        id: 'conversation-text-v1',
        notice: CONVERSATION_NOTICE,
        retention: 'until_withdrawn_or_erased',
        audience: 'project_members',
      }
    : null

/** The project's conversations as a member reads them, newest activity first; a non-member is refused. */
export async function readConversationList(
  c: pg.PoolClient,
  projectId: string,
  sourceBoundWork = false,
): Promise<ConversationList> {
  const access = await accessOf(c, projectId)
  if (!access.member) throw new DomainError('forbidden', 'Not permitted')
  const { rows } = await c.query<SummaryRow>(
    `${summaries(sourceBoundWork)} WHERE c.project_id = $1 ORDER BY c.last_at DESC, c.id DESC LIMIT $2`,
    [projectId, CONVERSATION_LIST_LIMIT + 1],
  )
  return {
    projectId,
    conversations: rows.slice(0, CONVERSATION_LIST_LIMIT).map(summaryOf),
    more: rows.length > CONVERSATION_LIST_LIMIT,
    policy: policyOf(access),
    capability: capabilityOf(access, await askReasonOf(c, projectId)),
  }
}

/**
 * The project's feed position now (its `event_sequence`, as the snapshot's cursor). Read in a writer's own transaction,
 * after its write and its read-back, under the project lock that writer holds until commit, it is the position the
 * receipt is current at: every later event has a higher one (PR #199 r4237924424).
 */
export async function readFeedPosition(c: pg.PoolClient, projectId: string): Promise<string> {
  const { rows } = await c.query<{ event_sequence: string }>(
    `SELECT event_sequence FROM sophia.projects WHERE id = $1`,
    [projectId],
  )
  const row = rows[0]
  if (!row) throw new DomainError('not_found', 'Project not found')
  return row.event_sequence
}

/** One conversation as listed, or not_found when the caller cannot see it. */
export async function readConversationSummary(c: pg.PoolClient, conversationId: string): Promise<ConversationSummary> {
  const { rows } = await c.query<SummaryRow>(`${summaries(false)} WHERE c.id = $1`, [conversationId])
  const row = rows[0]
  if (!row) throw new DomainError('not_found', 'Conversation not found')
  return summaryOf(row)
}

interface MessageRow {
  id: string
  conversation_id: string
  seq: string
  author: 'member' | 'sophia'
  actor_id: string | null
  author_name: string | null
  body: string | null
  created_at: Date
  withdrawn_at: Date | null
  ask_id: string | null
  ask_state: ConversationReply['state'] | null
  ask_reason: string | null
  ask_answer: string | null
  ask_at: Date | null
  ask_settled: Date | null
  reply_to_message: string | null
  reply_id: string | null
  source_receipts: WorkSourceReceipts | null
}

// A member's message is named as the project's members see its author (0062's actor_label); a withdrawn one by nobody,
// as 0063 keeps none: the label never names withdrawn text.
const messages = (sourceBoundWork: boolean) => `SELECT m.id, m.conversation_id, m.seq, m.author, m.actor_id,
    CASE WHEN m.author = 'member' AND m.withdrawn_at IS NULL
      THEN sophia.actor_label(m.project_id, m.actor_id, m.author_name) END AS author_name, ${projectedWorkBody(sourceBoundWork)} AS body, m.created_at,
    m.withdrawn_at, a.id AS ask_id,
    ${sourceBoundWork ? "CASE WHEN hidden.answered THEN 'blocked' ELSE a.state END" : 'a.state'} AS ask_state,
    ${sourceBoundWork ? "CASE WHEN hidden.answered THEN 'source_unavailable' ELSE a.reason END" : 'a.reason'} AS ask_reason,
    ${sourceBoundWork ? 'CASE WHEN hidden.answered THEN NULL ELSE a.answer_id END' : 'a.answer_id'} AS ask_answer,
    a.created_at AS ask_at, a.settled_at AS ask_settled, q.message_id AS reply_to_message, m.reply_id,
    ${sourceBoundWork ? 'evidence.receipts' : 'NULL'} AS source_receipts
  FROM sophia.conversation_messages m ${workEvidenceJoin(sourceBoundWork)}
  LEFT JOIN sophia.conversation_replies a ON a.project_id = m.project_id AND a.message_id = m.id
  LEFT JOIN sophia.conversation_replies q ON q.project_id = m.project_id AND q.id = m.reply_id
  ${
    sourceBoundWork
      ? `LEFT JOIN LATERAL (
    SELECT true AS answered FROM sophia.read_source_bound_work(a.project_id,a.id) b
    WHERE a.state='answered' AND b.body IS NULL
  ) hidden ON true`
      : ''
  }`

function messageOf(r: MessageRow): ConversationMessage {
  return {
    id: r.id,
    seq: safeInt(r.seq, 'message.seq'),
    author: r.author,
    actorId: r.actor_id,
    name: r.author === 'sophia' ? 'Sophia' : r.author_name,
    text: r.body,
    ...(r.source_receipts ? { sourceReceipts: r.source_receipts } : {}),
    at: r.created_at.toISOString(),
    withdrawn: r.withdrawn_at ? { at: r.withdrawn_at.toISOString() } : null,
    ask:
      r.ask_id && r.ask_state && r.ask_at
        ? {
            id: r.ask_id,
            messageId: r.id,
            state: r.ask_state,
            reason: r.ask_reason,
            answerId: r.ask_answer,
            askedAt: r.ask_at.toISOString(),
            settledAt: r.ask_settled?.toISOString() ?? null,
          }
        : null,
    replyTo: r.reply_id && r.reply_to_message ? { messageId: r.reply_to_message, replyId: r.reply_id } : null,
  }
}

/** A conversation the caller can see, else not_found (missing, erased, or another project's alike). */
async function visibleConversation(c: pg.PoolClient, conversationId: string): Promise<void> {
  const { rows } = await c.query('SELECT 1 FROM sophia.conversations WHERE id = $1', [conversationId])
  if (rows.length === 0) throw new DomainError('not_found', 'Conversation not found')
}

/**
 * A page of a conversation's messages in its order, oldest first: the newest, or those before `before`. A cursor is
 * checked against this conversation before anything is read.
 */
export async function readConversationPage(
  c: pg.PoolClient,
  conversationId: string,
  before: string | null,
  sourceBoundWork = false,
): Promise<ConversationMessagePage> {
  const below = before === null ? null : cursorSeq(conversationId, before)
  await visibleConversation(c, conversationId)
  return pageOf(c, conversationId, below, sourceBoundWork)
}

/**
 * A page of a conversation's messages read within its project, in the caller's one snapshot (PR #199 CX-0073, CX-0074;
 * CON-01-CC-0072), in this order:
 * 1. the caller's membership of the project (`conversation_access`): not a member, or no such project, is `forbidden`,
 *    whatever the conversation or the cursor, so nothing of any conversation is told to a non-member;
 * 2. the cursor against this conversation (`invalid_request`), read from nothing but itself;
 * 3. an open conversation with this id in this project, as the member sees it: none is `not_found`, to a member only.
 *    Erased, missing or another project's are alike: the server can't tell them apart, and doesn't say which;
 * 4. the page.
 */
export async function readProjectConversationPage(
  c: pg.PoolClient,
  projectId: string,
  conversationId: string,
  before: string | null,
  sourceBoundWork = false,
): Promise<ConversationMessagePage> {
  const access = await accessOf(c, projectId)
  if (!access.member) throw new DomainError('forbidden', 'Not permitted')
  const below = before === null ? null : cursorSeq(conversationId, before)
  const { rows } = await c.query('SELECT 1 FROM sophia.conversations WHERE project_id = $1 AND id = $2', [
    projectId,
    conversationId,
  ])
  if (rows.length === 0) throw new DomainError('not_found', 'Conversation not found')
  return pageOf(c, conversationId, below, sourceBoundWork)
}

/** The page itself: the newest messages, or those below `below`, oldest first, with the cursor before them. */
async function pageOf(
  c: pg.PoolClient,
  conversationId: string,
  below: number | null,
  sourceBoundWork: boolean,
): Promise<ConversationMessagePage> {
  const { rows } = await c.query<MessageRow>(
    `${messages(sourceBoundWork)} WHERE m.conversation_id = $1 AND ($2::bigint IS NULL OR m.seq < $2) ORDER BY m.seq DESC LIMIT $3`,
    [conversationId, below, CONVERSATION_PAGE_LIMIT + 1],
  )
  const shown = rows.slice(0, CONVERSATION_PAGE_LIMIT).toReversed().map(messageOf)
  const oldest = shown[0]
  return {
    conversationId,
    messages: shown,
    before: rows.length > CONVERSATION_PAGE_LIMIT && oldest ? conversationCursor(conversationId, oldest.seq) : null,
  }
}

/** One message as a member reads it, or not_found. */
export async function readConversationMessage(
  c: pg.PoolClient,
  messageId: string,
  sourceBoundWork = false,
): Promise<ConversationMessage> {
  const { rows } = await c.query<MessageRow>(`${messages(sourceBoundWork)} WHERE m.id = $1`, [messageId])
  const row = rows[0]
  if (!row) throw new DomainError('not_found', 'Message not found')
  return messageOf(row)
}

/** A reply request as a member reads it, or null. */
export async function readConversationReply(c: pg.PoolClient, replyId: string): Promise<ConversationReply | null> {
  const { rows } = await c.query<MessageRow>(`${messages(false)} WHERE a.id = $1`, [replyId])
  return rows[0] ? messageOf(rows[0]).ask : null
}

// ---------------------------------------------------------------------------------------------------------------------
// Writes. Each is one sophia.* function; call inside withActor(..., "write"). `name` is the actor's display name
// (0062's nameActor: chosen, else seeded from the verified token; never an address), or null.

async function receipt<T>(c: pg.PoolClient, statement: string, sql: string, params: unknown[]): Promise<T> {
  const { rows } = await c.query<{ receipt: T }>(sql, params)
  return onlyRow(rows, statement).receipt
}

export const startConversation = (
  c: pg.PoolClient,
  projectId: string,
  key: string,
  write: ConversationStartWrite,
  name: string | null,
) =>
  receipt<ConversationReceipt>(
    c,
    'start_conversation',
    'SELECT sophia.start_conversation($1, $2, $3, $4, $5, $6) AS receipt',
    [projectId, key, write.title, write.text, write.askSophia, name],
  )

export const sendConversationMessage = (
  c: pg.PoolClient,
  conversationId: string,
  key: string,
  write: ConversationSendWrite,
  name: string | null,
) =>
  receipt<ConversationReceipt>(
    c,
    'send_conversation_message',
    'SELECT sophia.send_conversation_message($1, $2, $3, $4, $5) AS receipt',
    [conversationId, key, write.text, write.askSophia, name],
  )

export const withdrawConversationMessage = (c: pg.PoolClient, conversationId: string, messageId: string, key: string) =>
  receipt<{ conversationId: string; messageId: string }>(
    c,
    'withdraw_conversation_message',
    'SELECT sophia.withdraw_conversation_message($1, $2, $3) AS receipt',
    [conversationId, messageId, key],
  )

export const eraseConversation = (c: pg.PoolClient, conversationId: string, key: string) =>
  receipt<{ conversationId: string }>(c, 'erase_conversation', 'SELECT sophia.erase_conversation($1, $2) AS receipt', [
    conversationId,
    key,
  ])
