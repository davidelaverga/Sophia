/** Ephemeral conversation transport. Identity comes from the signed participant, never the payload. Durable notes use
 * the canonical mission tools separately; nothing on this channel is stored or logged, by either side.
 *
 * SMC-M03 S6 adds two kinds, each ignored by a side that does not know it (an older parser returns null):
 * - `mode` (Studio → bridge, input topic): whether this person reads Sophia (text mode) or hears her. It is a packet,
 *   not a participant attribute: members cannot update their own LiveKit metadata or attributes, and granting that
 *   would let them rewrite their signed standing. Studio says it on every join, reconnect and switch, which is also
 *   the bridge's cue to send that member the cards the exchange has shown (CX-0022), at most once every few seconds
 *   per member (hellos in between are answered once, when that has passed).
 * - `notice` (bridge → Studio, reply topic): a finished result's card, for every member present, whether they hear
 *   Sophia say it or read her (CX-0022); sent again when their Studio says its mode, so the receiver keeps one per task
 *   (its newest revision) and ignores the repeats. A fixed template of ids and a bounded kind name, never text: Studio
 *   words it, and a report's own title or anything a web page said never travels in it.
 *
 * CX-0023 adds a third, `caption` (bridge → Studio, reply topic): live on-screen captions of what is said aloud, the
 * floor holder's words (Google transcribes only the holder's forwarded audio) and Sophia's spoken reply, sent as they
 * arrive to the members present (never a guest). Who spoke comes from the bridge's floor, never from Google or the
 * payload. The bridge keeps no text past the fragment it passes on; Studio keeps captions in memory for the page only.
 * They are display, never note provenance, and a typed request is never made of them. An end the bridge could not send
 * (its room link lost) goes to the session that replaces it; Studio shows a caption cut off when its end may never
 * reach the page (Sophia leaves or joins again, its own connection reconnects), until more of it comes.
 */
/*
 * Grounding with Google Search (Live 1, SOPHIA_LIVE_SEARCH) adds `sources` (bridge → Studio, reply topic): the web pages
 * an answer of Sophia's was grounded on, and what she searched for, sent once the answer is heard (or read, for a typed
 * turn, by its sender alone) to the members present, never a guest. Titles and site names are what Google's grounding
 * metadata gives: page text, so Studio shows them as plain text only, and links only https URLs. Nothing of it is
 * stored or logged by the bridge; Studio keeps it in memory for the page only, as captions.
 */
export const CHAT_INPUT_TOPIC = 'sophia.chat.input.v1'
export const CHAT_REPLY_TOPIC = 'sophia.chat.reply.v1'
export type ChatInput = { kind: 'input'; id: string; exchangeId: string; inputEpoch: number; text: string }
export type ChatReply = {
  kind: 'accepted' | 'delta' | 'complete' | 'refused'
  id: string
  exchangeId: string
  sequence: number
  text: string
}
export type ChatMode = { kind: 'mode'; textMode: boolean }
export type ChatNotice = {
  kind: 'notice'
  id: string
  exchangeId: string
  taskId: string
  /** The task's kind (A11's bounded kind name): Studio words the notice by it. */
  taskKind: string
  resultRevision: number
}
/**
 * One fragment of a caption, or its end. `sequence` counts every packet of the caption from 1, also those that never
 * reached this member (a gap shows); `final` or `interrupted` ends it, with the last words or none, for good.
 */
export type ChatCaption = {
  kind: 'caption'
  id: string
  exchangeId: string
  speaker: 'member' | 'sophia'
  /** Whose words: the floor holder the bridge forwarded them for. Null for Sophia. */
  actorId: string | null
  sequence: number
  state: 'partial' | 'final' | 'interrupted'
  /** At most 2000 characters; empty only on an end marker. */
  text: string
  /** The caption this one goes before: the holder's words, transcribed after Sophia's reply to them had begun. */
  before?: string
}
/** The most a caption packet's JSON takes, in bytes: under the 12000 every packet is read with, whatever its text. */
export const CAPTION_PACKET_BYTES = 9000
/** One web page an answer was grounded on. */
export interface ChatSource {
  /** https only, at most SOURCE_URL_CHARS. Google's grounding link, which redirects to the page. */
  url: string
  /** The page's title as Google gives it, at most SOURCE_TEXT_CHARS; plain text. */
  title: string
  /** The page's site (a domain), at most SOURCE_TEXT_CHARS; plain text, may be empty. */
  site: string
}
export type ChatSources = {
  kind: 'sources'
  id: string
  exchangeId: string
  /** What Sophia searched Google for, at most SOURCE_QUERIES, each at most SOURCE_TEXT_CHARS; shown with the sources. */
  queries: string[]
  /** One to SOURCES_KEPT pages. */
  sources: ChatSource[]
}
export const SOURCES_KEPT = 6
export const SOURCE_QUERIES = 4
export const SOURCE_URL_CHARS = 1000
export const SOURCE_TEXT_CHARS = 200
export type ChatPacket = ChatInput | ChatMode | ChatReply | ChatNotice | ChatCaption | ChatSources
const KIND_NAME = /^[a-z][a-z0-9_]{0,39}$/
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const whole = (n: unknown, min = 0): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= min
const record = (p: unknown): p is Record<string, unknown> => typeof p === 'object' && p !== null && !Array.isArray(p)

function base(p: Record<string, unknown>): { id: string; exchangeId: string; text: string } | null {
  if (
    typeof p.id !== 'string' ||
    !uuid.test(p.id) ||
    typeof p.exchangeId !== 'string' ||
    !uuid.test(p.exchangeId) ||
    typeof p.text !== 'string' ||
    p.text.length > 2000
  )
    return null
  return { id: p.id, exchangeId: p.exchangeId, text: p.text }
}

function notice(p: Record<string, unknown>): ChatNotice | null {
  const { id, exchangeId, taskId, taskKind, resultRevision } = p
  const ids = [id, exchangeId, taskId].every((v) => typeof v === 'string' && uuid.test(v))
  if (!ids || typeof taskKind !== 'string' || !KIND_NAME.test(taskKind) || !whole(resultRevision, 1)) return null
  return {
    kind: 'notice',
    id: String(id),
    exchangeId: String(exchangeId),
    taskId: String(taskId),
    taskKind,
    resultRevision,
  }
}

const mode = (p: Record<string, unknown>): ChatMode | null =>
  typeof p.textMode === 'boolean' ? { kind: 'mode', textMode: p.textMode } : null

type Fields = { id: string; exchangeId: string; text: string }

const input = (p: Record<string, unknown>, fields: Fields): ChatInput | null =>
  whole(p.inputEpoch, 1) && fields.text.trim() ? { ...fields, kind: 'input', inputEpoch: p.inputEpoch } : null

function reply(p: Record<string, unknown>, fields: Fields): ChatReply | null {
  if (p.kind !== 'accepted' && p.kind !== 'delta' && p.kind !== 'complete' && p.kind !== 'refused') return null
  return whole(p.sequence) ? { ...fields, kind: p.kind, sequence: p.sequence } : null
}

const captionState = (s: unknown): s is ChatCaption['state'] => s === 'partial' || s === 'final' || s === 'interrupted'

/** A member's words name the member; Sophia's name nobody. */
function captionWho(p: Record<string, unknown>): Pick<ChatCaption, 'speaker' | 'actorId'> | null {
  if (p.speaker === 'sophia' && p.actorId === null) return { speaker: 'sophia', actorId: null }
  if (p.speaker === 'member' && typeof p.actorId === 'string' && uuid.test(p.actorId))
    return { speaker: 'member', actorId: p.actorId }
  return null
}

function caption(p: Record<string, unknown>, fields: Fields): ChatCaption | null {
  const who = captionWho(p)
  const { sequence, state, before } = p
  if (!who || !whole(sequence, 1) || !captionState(state)) return null
  if (state === 'partial' && !fields.text) return null
  if (before !== undefined && (typeof before !== 'string' || !uuid.test(before))) return null
  return { ...fields, kind: 'caption', ...who, sequence, state, ...(before === undefined ? {} : { before }) }
}

const plain = (v: unknown, max = SOURCE_TEXT_CHARS): v is string => typeof v === 'string' && v.length <= max

/** An https URL, nothing else: no javascript:, data: or plain http link reaches a page. */
export function isSourceUrl(v: unknown): v is string {
  if (!plain(v, SOURCE_URL_CHARS)) return false
  try {
    return new URL(v).protocol === 'https:'
  } catch {
    return false
  }
}

function source(v: unknown): ChatSource | null {
  if (!record(v) || !isSourceUrl(v.url) || !plain(v.title) || !plain(v.site)) return null
  return { url: v.url, title: v.title, site: v.site }
}

const isQueries = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= SOURCE_QUERIES && v.every((q: unknown) => plain(q))

function sources(p: Record<string, unknown>): ChatSources | null {
  const { id, exchangeId, queries, sources: list } = p
  if (typeof id !== 'string' || !uuid.test(id) || typeof exchangeId !== 'string' || !uuid.test(exchangeId)) return null
  if (!isQueries(queries)) return null
  if (!Array.isArray(list) || list.length === 0 || list.length > SOURCES_KEPT) return null
  const read: ChatSource[] = []
  for (const item of list) {
    const s = source(item)
    if (!s) return null
    read.push(s)
  }
  return { kind: 'sources', id, exchangeId, queries, sources: read }
}

function packet(p: Record<string, unknown>): ChatPacket | null {
  if (p.kind === 'mode') return mode(p)
  if (p.kind === 'notice') return notice(p)
  if (p.kind === 'sources') return sources(p)
  const fields = base(p)
  if (!fields) return null
  if (p.kind === 'caption') return caption(p, fields)
  return p.kind === 'input' ? input(p, fields) : reply(p, fields)
}

export function parseChatPacket(bytes: Uint8Array): ChatPacket | null {
  if (bytes.byteLength > 12000) return null
  let p: unknown
  try {
    p = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    return null
  }
  return record(p) ? packet(p) : null
}
export const encodeChatPacket = (p: ChatPacket): Uint8Array<ArrayBuffer> => new TextEncoder().encode(JSON.stringify(p))
