// What a person has under way in a project's conversations (docs/plans/project-conversation-follow-ups.md), kept per
// project and account while the Studio is open, whatever is on screen: the view goes on a trip to Work or the room,
// and coming back finds it all. Each draft; each message on its way, or sent with no reply (its key and its words);
// a refusal that answered one meanwhile; since when Sophia was asked; and the start's words and intent. Forgotten on
// signing out or switching identity (App), as the cached reads are. Each message on its way or sent with no reply is
// also kept in the tab (held-in-tab.ts), so a reload offers it again under its key (reliability-held-on-reload.md);
// each draft with words, and its «Ask Sophia», too, so a reload finds it in its composer (drafts-survive-reload.md).
import { useMemo, useSyncExternalStore } from 'react'
import type { KnowledgePassage } from '@sophia/contracts'
import type { ConversationAsk, ConversationStarted, ConversationSummary, MessageAsk } from '../../api/conversations.ts'
import { DRAFT_MOST, keepHeld, keepTabDrafts, readHeld, readTabDrafts, type HeldAt } from '../../app/held-in-tab.ts'
import type { DecisionAsk, ProposedMark } from './decide.ts'
import type { Held } from './held-write.ts'
import { plainFinchAsk } from './finch-work-reply.ts'
import { keptMentions } from '../conversation/mention-view.ts'

export interface Kept {
  drafts: Readonly<Record<string, string>>
  replyDrafts: Readonly<Record<string, ReplyDrafts>>
  mentionDrafts: Readonly<Record<string, MentionDrafts>>
  /** Whether each draft asks Sophia (on unless the person turned it off), kept with its words. */
  asks: Readonly<Record<string, boolean>>
  holds: Readonly<Record<string, Held<MessageAsk> | null>>
  /** The words of a refusal that answered a write, by conversation (or START for the form), until the next press. */
  refusals: Readonly<Record<string, string | null>>
  /** When Sophia was asked to answer there, by conversation. */
  asked: Readonly<Record<string, Asked | null>>
  startArtifact: StartArtifactDrafts
  start: {
    fields: ConversationAsk
    held: Held<ConversationAsk> | null
    /**
     * A start's receipt held back, with the form's words as they stood then: it came while an erasure of its
     * conversation pressed here was on its way, had no reply, or was in doubt (`doubted`; PR #199 r4238177970). Erased,
     * it goes (`retired`); its doubt cleared by a list read made since, it lands (list-data `standing`). Until then the
     * form starts nothing new.
     */
    heldBack: { receipt: ConversationStarted; fields: ConversationAsk } | null
  }
  /** A message's proposal on its way, or sent with no reply (its key and words), by message: never sent twice. */
  proposals: Readonly<Record<string, Held<string> | null>>
  /** The words of a refusal that answered a message's proposal, until its next press. */
  proposalRefusals: Readonly<Record<string, string | null>>
  /**
   * The proposal a message made, once recorded, until its form is opened again: whatever part is on screen says where
   * it stands in the brief (proposed-truth.md).
   */
  proposed: Readonly<Record<string, ProposedMark | null>>
  /** Still open's decision on its way, or sent with no reply (its key and intent): one at a time, never sent twice. */
  decision: Held<DecisionAsk> | null
  /** The words of a refusal that answered Still open's decision, until its next press. */
  decisionRefusal: string | null
  /**
   * A conversation's erasure on its way, or sent with no reply (its key), by conversation: kept here, not by the part
   * that pressed it, so opening another conversation and coming back sends it again under the same key, never anew.
   */
  erasures: Readonly<Record<string, Held<string> | null>>
  /**
   * The conversations known erased here (its erasure's reply, or the whole list read without it): nothing is kept for
   * them again, so a late answer to their erasure (a failure, or no reply) never brings its intent back.
   */
  erased: Readonly<Record<string, true>>
  /**
   * The conversations whose erasure here was let go without being known erased (refused, whatever the refusal: it
   * answers its own try only, never an earlier one that had no reply; PR #199 r4238256883, CX-0059, CX-0060), each
   * with this view's order then (withdrawn-purge `orderNow`): whether they stand is in doubt until a read set out since
   * finds them (a list read listing one, or its direct read answering: `withStanding`; PR #199 r4238311491), or they
   * are known erased. Kept whether or not a start's receipt for one has come yet: one that comes is held back
   * meanwhile.
   */
  doubted: Readonly<Record<string, number>>
  /** A message's withdrawal on its way, or sent with no reply (its key), by message: sent again under the same key. */
  withdrawals: Readonly<Record<string, Held<string> | null>>
  /** The conversation of each message that has something kept here (a withdrawal or a proposal), by message. */
  homes: Readonly<Record<string, string>>
  /**
   * Messages withdrawn here, or whose conversation is gone: nothing is kept for them again, whatever answers late (a
   * proposal's reply included): every change to what is kept leaves their part out (`retired`).
   */
  gone: Readonly<Record<string, true>>
  /**
   * The conversations this view has seen listed (any list read, the newest only included, a start just made too): one a
   * whole list read later no longer holds is gone. A list of the newest only leaving one out proves nothing.
   */
  listed: Readonly<Record<string, true>>
  /**
   * The row of each start held back that landed here (list-data `landed`), by its title only (no opening, no writer):
   * shown where a list of the newest only leaves it out, so it stays reachable and open across reads of it (list-data
   * `shownList`; PR #199 r4238533084). Gone once it is erased (`retired`): a whole list without it, or its direct
   * read's not found, settles it.
   */
  reached: Readonly<Record<string, ConversationSummary>>
  /**
   * A conversation's read within its project was refused (403: the reader not a current member of the project), at
   * this view's order then (withdrawn-purge `orderNow`), the latest such (PR #199 r4238709217, r4238826981; CX-0073,
   * CX-0074). Until a list read set out since answers, which only a current member gets, the view shows no
   * conversation's row, thread or summary, cached or not; a list read refused or failing keeps it so (`liftFence`).
   * Which conversations were refused is `denied`. Kept across trips to another view.
   */
  fence: { at: number } | null
  /**
   * The conversations whose read within the project was refused (403), each at this view's order then, the latest.
   * Nothing is settled or retired for one: its draft and anything held for it stay (r4238933255). Each is read again
   * once a list read set out since lifts the fence, and only a read set out after its refusal says what it is now:
   * answered, it stands (`withFound`; an older answer changes nothing, r4238933260); not found, it is gone; refused,
   * the view is fenced again. Its thread shows nothing it held from before until such a read answers.
   */
  denied: Readonly<Record<string, number>>
  /**
   * The latest refusal's order (the fence's `at`), kept after the fence lifts: what the project's context held from a
   * read set out before it never shows as current, nor its controls, until a read set out since answers (PR #199
   * r4239772110). Null: never refused here.
   */
  refusedAt: number | null
}

interface ReplyDrafts {
  selected: string | null
  artifactVersionId?: string
  drafts: Readonly<Record<string, string>>
}

interface StartArtifactDrafts {
  versionId: string | null
  drafts: Readonly<Record<string, ConversationAsk>>
}

type MentionDrafts = Readonly<Record<string, readonly string[]>>

/**
 * Sophia asked here: the reply request the API recorded and the message that asked (only that request's own state, or
 * her answer naming it, ends the wait), and this page's own time then (how long she has been waiting, by its clock).
 */
export interface Asked {
  replyId: string
  messageId: string
  here: number
  /**
   * Noted from a start's receipt held back (list-data `landed`), at this view's order then (withdrawn-purge
   * `orderNow`): its request may have ended meanwhile, so it is waited on only while a read of its thread set out after
   * that shows it still open; none such (none yet, one failing, one cached from before), no wait (PR #199 r4238533090,
   * r4238594445).
   */
  after?: number
}

/** The form's own place among the refusals. */
export const START = '#start'

export const NO_WORDS: ConversationAsk = { title: '', text: '', askSophia: true }

const EMPTY_ARTIFACT_DRAFTS: StartArtifactDrafts = { versionId: null, drafts: {} }

const EMPTY: Kept = {
  startArtifact: EMPTY_ARTIFACT_DRAFTS,
  drafts: {},
  replyDrafts: {},
  mentionDrafts: {},
  asks: {},
  holds: {},
  refusals: {},
  asked: {},
  start: { fields: NO_WORDS, held: null, heldBack: null },
  proposals: {},
  proposalRefusals: {},
  proposed: {},
  decision: null,
  decisionRefusal: null,
  erasures: {},
  erased: {},
  doubted: {},
  withdrawals: {},
  homes: {},
  gone: {},
  listed: {},
  reached: {},
  fence: null,
  denied: {},
  refusedAt: null,
}

const kept = new Map<string, Kept>()
/** The places whose messages held in the tab were read back since the last forgetting: each is read once. */
const looked = new Set<string>()
const listeners = new Set<() => void>()
/** Moves each time everything kept is forgotten: a write that began before never writes after. */
let generation = 0

/** Where the tab keeps a place's messages held: `${projectId} ${account}`, a project id holding no space. */
function tabOf(place: string): HeldAt {
  const at = place.indexOf(' ')
  return { account: place.slice(at + 1), part: 'talk', project: place.slice(0, at) }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/** A message held as the tab keeps it: its key and its words, whether Sophia is asked. */
function heldFrom(value: unknown): Held<MessageAsk> | null {
  if (!isRecord(value) || typeof value.key !== 'string' || value.key === '' || !isRecord(value.ask)) return null
  const ask = heldAskFrom(value.ask)
  return ask ? { key: value.key, ask, sending: false } : null
}

function heldAskFrom(value: Record<string, unknown>): MessageAsk | null {
  const { text, askSophia, addressingVersion, replyToMessageId, artifactVersionId } = value
  if (typeof text !== 'string' || typeof askSophia !== 'boolean') return null
  if (addressingVersion !== undefined && addressingVersion !== 1) return null
  const target = heldReplyTarget(addressingVersion, replyToMessageId)
  if (target === false) return null
  const ask: MessageAsk = { text, askSophia, ...(addressingVersion === 1 ? { addressingVersion } : {}) }
  if (target !== undefined) ask.replyToMessageId = target
  if (artifactVersionId !== undefined) {
    if (addressingVersion !== 1 || !isUuid(artifactVersionId)) return null
    ask.artifactVersionId = artifactVersionId
  }
  return restoreHeldDetails(ask, value)
}

function restoreHeldDetails(ask: MessageAsk, value: Record<string, unknown>): MessageAsk | null {
  return restoreHeldPassage(ask, value.knowledgePassage) &&
    restoreHeldMentions(ask, value.mentions) &&
    restoreHeldSimulation(ask, value.simulationSelection) &&
    restoreHeldLive(ask, value.liveSelection) &&
    restoreHeldFinch(ask, value.finchReplyScope)
    ? ask
    : null
}

function restoreHeldFinch(ask: MessageAsk, stored: unknown): boolean {
  if (stored === undefined) return true
  if (!isRecord(stored) || !plainFinchAsk(ask)) return false
  const { actorId, projectId, conversationId } = stored
  if (!isUuid(actorId) || !isUuid(projectId) || !isUuid(conversationId)) return false
  ask.finchReplyScope = { actorId, projectId, conversationId }
  return true
}

function restoreHeldLive(ask: MessageAsk, stored: unknown): boolean {
  if (stored === undefined) return true
  if (!isRecord(stored) || !ask.askSophia || ask.addressingVersion || ask.simulationSelection) return false
  const { projectId, resourceId, selectionRevision } = stored
  if (!isUuid(projectId) || !isUuid(resourceId) || typeof selectionRevision !== 'string') return false
  if (!/^[1-9][0-9]{0,18}:(0|[1-9][0-9]{0,18})$/.test(selectionRevision)) return false
  ask.liveSelection = { projectId, resourceId, selectionRevision }
  return true
}

function restoreHeldSimulation(ask: MessageAsk, stored: unknown): boolean {
  if (stored === undefined) return true
  const ordinaryAsk = ask.askSophia && ask.addressingVersion === undefined
  if (typeof stored !== 'string' || stored.length > 114 || (!ordinaryAsk && !ask.knowledgePassage)) return false
  ask.simulationSelection = stored
  return true
}

function restoreHeldPassage(ask: MessageAsk, stored: unknown): boolean {
  if (stored === undefined) return true
  const passage = readKnowledgePassage(stored)
  if (!passage || ask.addressingVersion !== 1 || ask.artifactVersionId || ask.replyToMessageId !== null) return false
  ask.knowledgePassage = passage
  return true
}

/** Restore exact passage coordinates without bringing the signed-in API client into the draft store. */
function readKnowledgePassage(value: unknown): KnowledgePassage | null {
  if (!isRecord(value) || value.version !== 1 || !isUuid(value.artifactId) || !isUuid(value.artifactVersionId))
    return null
  const at = value.locator
  if (
    !isRecord(at) ||
    !locatorIndex(at.block, 0, 9999) ||
    !locatorIndex(at.word, 0, 99999) ||
    !locatorIndex(at.count, 1, 60)
  )
    return null
  return {
    version: 1,
    artifactId: value.artifactId,
    artifactVersionId: value.artifactVersionId,
    locator: { block: at.block, word: at.word, count: at.count },
  }
}

const locatorIndex = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max

function restoreHeldMentions(ask: MessageAsk, stored: unknown): boolean {
  if (stored === undefined) return true
  if (ask.addressingVersion !== 1) return false
  const mentions = keptMentions(stored)
  if (!mentions) return false
  ask.mentions = mentions
  return true
}

function heldReplyTarget(version: unknown, target: unknown): string | null | undefined | false {
  if (target === undefined) return undefined
  if (version !== 1) return false
  return target === null || typeof target === 'string' ? target : false
}

/** A held addressed start also carries the exact question sent under its key. */
function heldStartFrom(value: unknown): Held<ConversationAsk> | null {
  if (!isRecord(value) || !isRecord(value.ask) || typeof value.ask.title !== 'string') return null
  const held = heldFrom(value)
  if (!held || held.ask.knowledgePassage || held.ask.liveSelection || held.ask.finchReplyScope) return null
  return { ...held, ask: { ...held.ask, title: value.ask.title } }
}

/**
 * The messages the tab keeps held for a place (a reload): each as sent with no reply, whether it was on its way when
 * the page went or not, since either way only its key can tell whether it landed. Null for none.
 */
function heldInTab(place: string): { holds: Kept['holds']; start: Held<ConversationAsk> | null } | null {
  const value = readHeld(tabOf(place))
  if (!isRecord(value)) return null
  const start = heldStartFrom(value[START])
  const holds = Object.entries(value).flatMap(([id, held]) => {
    if (id === START) return []
    const back = heldFrom(held)
    return back ? [[id, back] as const] : []
  })
  return start || holds.length > 0 ? { holds: Object.fromEntries(holds), start } : null
}

/** The messages held for a place, kept in the tab as they are now (their key and words); none, and the tab keeps none. */
function keepInTab(place: string, state: Kept): void {
  const now = Object.entries(state.holds).flatMap(([id, held]) =>
    held ? [[id, { key: held.key, ask: held.ask }]] : [],
  )
  const start = state.start.held
  if (start) now.push([START, { key: start.key, ask: start.ask }])
  keepHeld(tabOf(place), now.length > 0 ? Object.fromEntries(now) : null)
}

/** The most conversations whose drafts a place keeps in the tab: the first with words, in the order first written. */
const DRAFTS_MOST = 20
const REPLY_DRAFTS = '#replies'
const MENTION_DRAFTS = '#mentions'
const ARTIFACT_DRAFTS = '#start-artifact'
const GENERAL = '#general'

/** A draft as the tab keeps it: its words, and whether Sophia is asked. */
function tabDraftFrom(value: unknown): { text: string; askSophia: boolean } | null {
  if (!isRecord(value) || typeof value.text !== 'string' || value.text === '') return null
  return typeof value.askSophia === 'boolean' ? { text: value.text, askSophia: value.askSophia } : null
}

/** The drafts the tab keeps for a place (a reload), each with its «Ask Sophia»; null for none. */
function draftsInTab(
  place: string,
): Pick<Kept, 'drafts' | 'asks' | 'replyDrafts' | 'mentionDrafts' | 'startArtifact'> | null {
  const value = readTabDrafts(tabOf(place))
  if (!isRecord(value)) return null
  const back = Object.entries(value).flatMap(([id, draft]) => {
    const words = tabDraftFrom(draft)
    return words ? [[id, words] as const] : []
  })
  const replyDrafts = readReplyDrafts(value[REPLY_DRAFTS])
  const mentionDrafts = readMentionDrafts(value[MENTION_DRAFTS])
  const startArtifact = readStartArtifact(value[ARTIFACT_DRAFTS])
  const hasStartDraft = startArtifact.versionId !== null || Object.keys(startArtifact.drafts).length > 0
  if (
    !hasStartDraft &&
    back.length === 0 &&
    Object.keys(replyDrafts).length === 0 &&
    Object.keys(mentionDrafts).length === 0
  )
    return null
  return {
    drafts: Object.fromEntries(back.map(([id, d]) => [id, d.text])),
    asks: Object.fromEntries(back.map(([id, d]) => [id, d.askSophia])),
    replyDrafts,
    mentionDrafts,
    startArtifact,
  }
}

const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)

function readStartArtifact(value: unknown): StartArtifactDrafts {
  if (!isRecord(value) || !isRecord(value.drafts)) return EMPTY_ARTIFACT_DRAFTS
  const drafts = Object.entries(value.drafts).flatMap(([scope, fields]) => {
    if ((scope !== GENERAL && !isUuid(scope)) || !isRecord(fields)) return []
    const { title, text, askSophia } = fields
    if (typeof title !== 'string' || typeof text !== 'string' || typeof askSophia !== 'boolean') return []
    if (title.length > DRAFT_MOST || text.length > DRAFT_MOST) return []
    return [[scope, { title, text, askSophia }] as const]
  })
  return {
    versionId: isUuid(value.versionId) ? value.versionId : null,
    drafts: Object.fromEntries(drafts.slice(0, DRAFTS_MOST)),
  }
}

function readMentionDrafts(value: unknown): Kept['mentionDrafts'] {
  if (!isRecord(value)) return {}
  return Object.fromEntries(
    Object.entries(value).flatMap(([conversation, drafts]) => {
      if (!isRecord(drafts)) return []
      const scoped = Object.entries(drafts).flatMap(([target, stored]) => {
        const ids = keptMentions(stored)
        return ids?.length ? [[target, ids]] : []
      })
      return scoped.length ? [[conversation, Object.fromEntries(scoped)]] : []
    }),
  )
}

function readReplyDrafts(value: unknown): Kept['replyDrafts'] {
  if (!isRecord(value)) return {}
  return Object.fromEntries(
    Object.entries(value).flatMap(([id, state]) => {
      if (!isRecord(state) || !isRecord(state.drafts)) return []
      const drafts = Object.fromEntries(
        Object.entries(state.drafts).flatMap(([target, text]) => (typeof text === 'string' ? [[target, text]] : [])),
      )
      const artifact = state.artifactVersionId
      const selected = typeof state.selected === 'string' ? state.selected : null
      return [[id, { selected, drafts, ...(isUuid(artifact) ? { artifactVersionId: artifact } : {}) }]]
    }),
  )
}

function keptReplyDrafts(k: Kept): Kept['replyDrafts'] {
  let remaining = DRAFTS_MOST
  return Object.fromEntries(
    Object.entries(k.replyDrafts)
      .slice(0, DRAFTS_MOST)
      .map(([id, state]) => {
        const drafts = Object.entries(state.drafts)
          .filter(([, text]) => text.trim() !== '' && text.length <= DRAFT_MOST)
          .slice(0, remaining)
        remaining -= drafts.length
        return [id, { ...state, drafts: Object.fromEntries(drafts) }]
      }),
  )
}

/** A place's drafts with words, none too long, kept in the tab with their «Ask Sophia»; none, and the tab keeps none. */
function keepDraftsInTab(place: string, k: Kept): void {
  const now = Object.entries(k.drafts)
    .filter(([, text]) => text.trim() !== '' && text.length <= DRAFT_MOST)
    .slice(0, DRAFTS_MOST)
    .map(([id, text]) => [id, { text, askSophia: k.asks[id] ?? true }] as const)
  const replies = keptReplyDrafts(k)
  const mentions = Object.fromEntries(
    Object.entries(k.mentionDrafts)
      .slice(0, DRAFTS_MOST)
      .map(([id, scopes]) => [id, Object.fromEntries(Object.entries(scopes).slice(0, DRAFTS_MOST))]),
  )
  const scope = k.startArtifact.versionId
  const artifactDrafts = k.startArtifact.drafts
  const stored = {
    ...Object.fromEntries(now),
    ...(scope || Object.keys(artifactDrafts).length
      ? {
          [ARTIFACT_DRAFTS]: {
            versionId: scope,
            drafts: Object.fromEntries(
              [
                [scope ?? GENERAL, k.start.fields] as const,
                ...Object.entries(withoutEntry(artifactDrafts, scope ?? GENERAL)),
              ]
                .filter(([, fields]) => fields.title.length <= DRAFT_MOST && fields.text.length <= DRAFT_MOST)
                .slice(0, DRAFTS_MOST),
            ),
          },
        }
      : {}),
    ...(Object.keys(replies).length ? { [REPLY_DRAFTS]: replies } : {}),
    ...(Object.keys(mentions).length ? { [MENTION_DRAFTS]: mentions } : {}),
  }
  keepTabDrafts(tabOf(place), Object.keys(stored).length ? stored : null)
}

function restoreStart(stored: StartArtifactDrafts, held: Held<ConversationAsk> | null) {
  const selected = held ? (held.ask.artifactVersionId ?? null) : stored.versionId
  const fields = held?.ask ?? stored.drafts[selected ?? GENERAL] ?? NO_WORDS
  return {
    start: { fields, held, heldBack: null },
    startArtifact: { ...stored, versionId: selected },
  }
}

/** What is kept for a place: in this page's memory, or what the tab kept for it (held messages, drafts), read once. */
function placeAt(place: string): Kept | undefined {
  const was = kept.get(place)
  if (was || looked.has(place)) return was
  looked.add(place)
  const writes = heldInTab(place)
  const drafts = draftsInTab(place)
  if (!writes && !drafts) return undefined
  const savedStart = restoreStart(drafts?.startArtifact ?? EMPTY_ARTIFACT_DRAFTS, writes?.start ?? null)
  const back = { ...EMPTY, ...drafts, ...savedStart, holds: writes?.holds ?? EMPTY.holds }
  kept.set(place, back)
  return back
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Changes what is kept for one project and account (never anything for a conversation erased or a message gone, a late
 * answer's write included: `retired`); everyone reading it reads it again.
 */
export function changeKept(place: string, change: (was: Kept) => Kept): void {
  const was = placeAt(place) ?? EMPTY
  const now = retired(change(was))
  kept.set(place, now)
  if (now.holds !== was.holds || now.start.held !== was.start.held) keepInTab(place, now)
  if (draftsChanged(was, now)) keepDraftsInTab(place, now)
  for (const listener of listeners) listener()
}

const draftsChanged = (was: Kept, now: Kept): boolean =>
  now.drafts !== was.drafts ||
  now.asks !== was.asks ||
  now.replyDrafts !== was.replyDrafts ||
  now.mentionDrafts !== was.mentionDrafts ||
  now.startArtifact !== was.startArtifact ||
  (now.startArtifact !== EMPTY_ARTIFACT_DRAFTS && now.start.fields !== was.start.fields)

/** The forgetting this reader was born after: a change it makes counts only while no forgetting came since. */
export const currentGeneration = (): number => generation

/** A change made by a reader born at `born`: dropped if everything was forgotten since (a write that outlived it). */
export function changeIfCurrent(place: string, born: number, change: (was: Kept) => Kept): void {
  if (born === generation) changeKept(place, change)
}

/** What is kept for one project and account, read outside React (a check, a test). */
export const keptAt = (place: string): Kept | undefined => placeAt(place)

/**
 * Everything kept in this page's memory goes (signing out, another identity). The tab's messages held and drafts stay:
 * the App forgets them itself (heldOnlyOf, tabDraftsOnlyOf), since this runs too as every page load finds out who is
 * in, and there it would lose exactly what a reload must find.
 */
export function forgetKept(): void {
  generation += 1
  kept.clear()
  looked.clear()
  for (const listener of listeners) listener()
}

/**
 * What is kept for one project and account (`place`) as a reader born at `born` changes and reads it: a write still on
 * its way when the account was forgotten answers into nothing, never back into the store, and reads nothing kept since.
 */
export function keptFor(place: string, born: number) {
  return {
    change: (f: (was: Kept) => Kept) => changeIfCurrent(place, born, f),
    /** What is kept now (not as a render read it): for an answer that comes late. */
    latest: (): Kept => (born === generation ? (placeAt(place) ?? EMPTY) : EMPTY),
  }
}

/** What is kept for this project and account, and how to change it. */
export function useKept(projectId: string, name: string) {
  const place = `${projectId} ${name}`
  const value = useSyncExternalStore(subscribe, () => placeAt(place) ?? EMPTY)
  const born = useSyncExternalStore(subscribe, currentGeneration)
  const { change, latest } = useMemo(() => keptFor(place, born), [place, born])
  return { kept: value, change, latest }
}

/** A record with one entry changed. */
export const withEntry = <T>(was: Readonly<Record<string, T>>, key: string, value: T): Readonly<Record<string, T>> => ({
  ...was,
  [key]: value,
})

/** Keep the confirmed Team default with this draft as soon as it has words. */
export function withConversationDraft(k: Kept, id: string, text: string, teamDefault: boolean): Kept {
  const next = { ...k, drafts: withEntry(k.drafts, id, text) }
  if (!teamDefault || !text.trim() || k.drafts[id]?.trim() || k.asks[id] !== undefined || k.holds[id]) return next
  return { ...next, asks: withEntry(k.asks, id, false) }
}

/** Selecting a version puts aside the current words and restores only that version's draft. */
export function withStartArtifact(k: Kept, version: string | null): Kept {
  const current = k.startArtifact.versionId
  if (current === version || k.start.held || k.start.heldBack) return k
  const drafts = k.startArtifact.drafts
  const chosen = version ?? GENERAL
  const previous = current ?? GENERAL
  const fields = k.start.fields
  const archived =
    fields.title || fields.text || !fields.askSophia
      ? withEntry(drafts, previous, fields)
      : withoutEntry(drafts, previous)
  return {
    ...k,
    startArtifact: { versionId: version, drafts: withoutEntry(archived, chosen) },
    start: { ...k.start, fields: drafts[chosen] ?? NO_WORDS },
    refusals: withoutEntry(k.refusals, START),
  }
}

const EMPTY_REPLIES: ReplyDrafts = { selected: null, drafts: {} }
const NO_MENTIONS: readonly string[] = []

export const mentionsAt = (k: Kept, conversation: string, target: string | null): readonly string[] =>
  k.mentionDrafts[conversation]?.[target ?? GENERAL] ?? NO_MENTIONS

export function withDraftMentions(k: Kept, conversation: string, target: string | null, ids: readonly string[]): Kept {
  const prior = k.mentionDrafts[conversation] ?? {}
  const slot = target ?? GENERAL
  const scopes = ids.length ? withEntry(prior, slot, ids) : withoutEntry(prior, slot)
  const mentionDrafts = Object.keys(scopes).length
    ? withEntry(k.mentionDrafts, conversation, scopes)
    : withoutEntry(k.mentionDrafts, conversation)
  return { ...k, mentionDrafts }
}

export function withReplyTarget(k: Kept, conversationId: string, selected: string | null): Kept {
  const prior = k.replyDrafts[conversationId] ?? EMPTY_REPLIES
  return { ...k, replyDrafts: withEntry(k.replyDrafts, conversationId, { ...prior, selected }) }
}

/** A report attachment is independent of the message being replied to. */
export function replySlot(target: string | null, artifact: string | null): string | null {
  return artifact ? `#artifact/${artifact}/${target ?? GENERAL}` : target
}

export function withReplyArtifact(k: Kept, conversationId: string, version: string | null): Kept {
  if (k.holds[conversationId]) return k
  const prior = k.replyDrafts[conversationId] ?? EMPTY_REPLIES
  const { selected, drafts } = prior
  const state = { selected, drafts, ...(version ? { artifactVersionId: version } : {}) }
  const refusals = withoutEntry(k.refusals, conversationId)
  return { ...k, replyDrafts: withEntry(k.replyDrafts, conversationId, state), refusals }
}

export function withReplyDraft(k: Kept, conversationId: string, slot: string, text: string): Kept {
  const prior = k.replyDrafts[conversationId] ?? EMPTY_REPLIES
  const drafts = text ? withEntry(prior.drafts, slot, text) : withoutEntry(prior.drafts, slot)
  return { ...k, replyDrafts: withEntry(k.replyDrafts, conversationId, { ...prior, drafts }) }
}

/** A record without one entry. */
const withoutEntry = <T>(was: Readonly<Record<string, T>>, key: string): Readonly<Record<string, T>> =>
  Object.fromEntries(Object.entries(was).filter(([k]) => k !== key))

/** A record without the entries `out` names. */
const without = <T>(
  was: Readonly<Record<string, T>>,
  out: Readonly<Record<string, true>>,
): Readonly<Record<string, T>> => Object.fromEntries(Object.entries(was).filter(([k]) => out[k] !== true))

/** Whether a record holds an entry `out` names. */
const holdsAny = (out: Readonly<Record<string, true>>) => (r: Readonly<Record<string, unknown>>) =>
  Object.keys(r).some((id) => out[id])

/**
 * What is kept with no part for a conversation erased (its draft, intent, message held, refusal, wait, erasure, seen
 * listed, a start's receipt held back for it) or a message gone (its proposal held, refused or recorded, its withdrawal
 * held). A late answer that wrote one back (a send with no reply, main's ProposeHere writing its own) is left out here,
 * at every change.
 */
export function retired(k: Kept): Kept {
  const { gone, erased } = k
  const replyDrafts = retireReplyDrafts(k.replyDrafts, erased, gone)
  const mentionDrafts = retireMentionDrafts(k.mentionDrafts, erased, gone)
  const messages = [k.proposals, k.proposalRefusals, k.proposed, k.withdrawals, k.homes]
  const conversations = [
    k.drafts,
    k.asks,
    k.holds,
    k.refusals,
    k.asked,
    k.erasures,
    k.doubted,
    k.listed,
    k.reached,
    k.denied,
  ]
  const back = k.start.heldBack
  const backErased = back !== null && erased[back.receipt.conversation.id] === true
  if (!messages.some(holdsAny(gone)) && !conversations.some(holdsAny(erased)) && !backErased)
    return replyDrafts === k.replyDrafts && mentionDrafts === k.mentionDrafts ? k : { ...k, replyDrafts, mentionDrafts }
  return {
    ...k,
    start: backErased ? { ...k.start, heldBack: null } : k.start,
    drafts: without(k.drafts, erased),
    replyDrafts,
    mentionDrafts,
    asks: without(k.asks, erased),
    holds: without(k.holds, erased),
    refusals: without(k.refusals, erased),
    asked: without(k.asked, erased),
    erasures: without(k.erasures, erased),
    doubted: without(k.doubted, erased),
    listed: without(k.listed, erased),
    reached: without(k.reached, erased),
    denied: without(k.denied, erased),
    proposals: without(k.proposals, gone),
    proposalRefusals: without(k.proposalRefusals, gone),
    proposed: without(k.proposed, gone),
    withdrawals: without(k.withdrawals, gone),
    homes: without(k.homes, gone),
  }
}

const targetOfSlot = (slot: string): string =>
  slot.startsWith('#artifact/') ? slot.slice(slot.lastIndexOf('/') + 1) : slot

const holdsGoneTarget = (gone: Kept['gone']) => (drafts: Readonly<Record<string, unknown>>) =>
  Object.keys(drafts).some((slot) => gone[targetOfSlot(slot)])

function withoutGoneTarget<T>(drafts: Readonly<Record<string, T>>, gone: Kept['gone']): Readonly<Record<string, T>> {
  return Object.fromEntries(Object.entries(drafts).filter(([slot]) => !gone[targetOfSlot(slot)]))
}

function retireMentionDrafts(
  state: Kept['mentionDrafts'],
  erased: Kept['erased'],
  gone: Kept['gone'],
): Kept['mentionDrafts'] {
  const remaining = holdsAny(erased)(state) ? without(state, erased) : state
  if (!Object.values(remaining).some(holdsGoneTarget(gone))) return remaining
  return Object.fromEntries(
    Object.entries(remaining).flatMap(([id, drafts]) => {
      const scoped = withoutGoneTarget(drafts, gone)
      return Object.keys(scoped).length ? [[id, scoped]] : []
    }),
  )
}

function retireReplyDrafts(
  state: Kept['replyDrafts'],
  erased: Kept['erased'],
  gone: Kept['gone'],
): Kept['replyDrafts'] {
  const remaining = holdsAny(erased)(state) ? without(state, erased) : state
  if (!Object.values(remaining).some((reply) => holdsGoneTarget(gone)(reply.drafts))) return remaining
  return Object.fromEntries(
    Object.entries(remaining).map(([id, reply]) => [id, { ...reply, drafts: withoutGoneTarget(reply.drafts, gone) }]),
  )
}

/** What is kept with these messages gone (withdrawn, or their conversation erased): nothing of theirs, ever again. */
const withGone = (k: Kept, messages: readonly string[]): Kept =>
  retired({ ...k, gone: { ...k.gone, ...Object.fromEntries(messages.map((m) => [m, true as const])) } })

/** What is kept once a message is withdrawn here: its proposal and its withdrawal held go, and never come back. */
export const withoutMessage = (k: Kept, messageId: string): Kept => withGone(k, [messageId])

const hasTarget = (drafts: Readonly<Record<string, unknown>>, id: string): boolean =>
  Object.keys(drafts).some((slot) => targetOfSlot(slot) === id)

/** Whether something is kept for this message: its own activity or a draft or mention scoped to it. */
const keepsMessage = (k: Kept, messageId: string) =>
  [k.proposals, k.proposalRefusals, k.proposed, k.withdrawals, k.homes].some((r) => messageId in r) ||
  Object.values(k.replyDrafts).some((reply) => reply.selected === messageId || hasTarget(reply.drafts, messageId)) ||
  Object.values(k.mentionDrafts).some((drafts) => hasTarget(drafts, messageId))

/**
 * Messages a thread read of this account's holds withdrawn, whoever withdrew them (another tab, an admin): gone, as
 * withoutMessage leaves one withdrawn here, in each of this account's projects that keeps something for one, and
 * nothing of theirs is kept again there, a late answer's write included (`retired`; PR #199 r4237767988). Another
 * account's part, another message's, and each conversation's own (its draft, its message held) stay. A proposal already
 * recorded stays recorded: only what this view keeps of it goes.
 */
export function retireWithdrawn(account: string, messages: readonly string[]): void {
  for (const [place, k] of kept) {
    // `${projectId} ${name}`: a project id holds no space, so the account is all after the first.
    if (place.slice(place.indexOf(' ') + 1) !== account) continue
    const out = messages.filter((m) => k.gone[m] !== true && keepsMessage(k, m))
    if (out.length > 0) changeKept(place, (was) => withGone(was, out))
  }
}

/**
 * What is kept without one erased conversation's part: its draft, intent, message held, refusal and wait, its
 * messages' proposals and withdrawals (never brought back: `retired`), and its erasure, settled (never brought back:
 * withErasure). Another conversation's part, and Still open's decision, stay.
 */
export function withoutConversation(k: Kept, id: string, read: readonly string[] = []): Kept {
  // Its messages: those with a home here, and those its thread was read with (PR #199 r4237298613: a proposal pressed
  // just before the erasure settled may not have its home yet). Gone, so a late answer for one keeps nothing either.
  const messages = [...new Set([...Object.keys(k.homes).filter((m) => k.homes[m] === id), ...read])]
  return withGone(
    {
      ...k,
      drafts: withoutEntry(k.drafts, id),
      asks: withoutEntry(k.asks, id),
      holds: withoutEntry(k.holds, id),
      refusals: withoutEntry(k.refusals, id),
      asked: withoutEntry(k.asked, id),
      erasures: withoutEntry(k.erasures, id),
      erased: withEntry(k.erased, id, true),
      listed: withoutEntry(k.listed, id),
    },
    messages,
  )
}

/** The message's conversation known, for a message with something kept here (its erasure takes that too). */
export const withHome = (k: Kept, messageId: string, conversationId: string): Kept =>
  k.homes[messageId] === conversationId ? k : { ...k, homes: withEntry(k.homes, messageId, conversationId) }

/** The conversation a start's receipt is held back for (talk-store `heldBack`), if any. */
const heldBackFor = (k: Kept): string[] => (k.start.heldBack ? [k.start.heldBack.receipt.conversation.id] : [])

/** A conversation can have only scoped draft state after a reload. Start has its own scope. */
function hasDraftFor(k: Kept, id: string): boolean {
  if (id === START) return false
  const reply = k.replyDrafts[id]
  return (
    (k.drafts[id] ?? '').trim() !== '' ||
    Boolean(reply?.selected || reply?.artifactVersionId) ||
    Object.values(reply?.drafts ?? {}).some((words) => words.trim() !== '') ||
    Object.values(k.mentionDrafts[id] ?? {}).some((ids) => ids.length > 0)
  )
}

function draftConversations(k: Kept): string[] {
  const ids = new Set([...Object.keys(k.drafts), ...Object.keys(k.replyDrafts), ...Object.keys(k.mentionDrafts)])
  return [...ids].filter((id) => hasDraftFor(k, id))
}

/**
 * The conversations a whole list read now no longer holds, of those seen listed here or with a draft, with an erasure
 * held here or in doubt, with a start's receipt held back for them or landed after it (`reached`): gone (erased, here
 * or by anyone else). Only a whole list says so: call it with nothing else.
 */
export function goneFrom(k: Kept, now: readonly string[]): string[] {
  const here = new Set(now)
  const knew = new Set([
    ...Object.keys(k.listed),
    ...draftConversations(k),
    ...Object.keys(k.erasures),
    ...Object.keys(k.doubted),
    ...Object.keys(k.reached),
    ...heldBackFor(k),
  ])
  return [...knew].filter((id) => !here.has(id))
}

/** Fenced (`fence`) by a read refused at `at` (403): until a list read set out after the latest such. */
export const withFence = (k: Kept, at: number): Kept =>
  k.fence && k.fence.at >= at ? k : { ...k, fence: { at }, refusedAt: Math.max(k.refusedAt ?? 0, at) }

/** Whether a list read set out at `readFrom` (this view's order) is since the fence, and so lifts it (`liftFence`). */
export const fenceLifts = (k: Kept, readFrom: number): boolean => k.fence !== null && readFrom > k.fence.at

/**
 * What is kept once a list read set out at `readFrom` answered: the reader is still in the project, so a fence from
 * before it goes. A read from before the fence, or from the same moment, changes nothing.
 */
export const liftFence = (k: Kept, readFrom: number): Kept => (fenceLifts(k, readFrom) ? { ...k, fence: null } : k)

/** Refused at `at` (`denied`): fenced from then, and this conversation kept as it is, until a read since says. */
export const withDenied = (k: Kept, id: string, at: number): Kept =>
  k.erased[id] || (k.denied[id] ?? 0) >= at
    ? withFence(k, at)
    : withFence({ ...k, denied: withEntry(k.denied, id, at) }, at)

/**
 * A read within the project set out at `from` answered: it stands, refused no more, unless it set out before the
 * refusal (an older answer changes nothing: PR #199 r4238933260).
 */
export function withFound(k: Kept, id: string, from: number): Kept {
  const at = k.denied[id]
  return at !== undefined && from > at ? { ...k, denied: withoutEntry(k.denied, id) } : k
}

/** The conversations in doubt (`doubted`) with no erasure of them held here now: a list read made since says. */
export const awaiting = (k: Kept): string[] => Object.keys(k.doubted).filter((id) => (k.erasures[id] ?? null) === null)

/**
 * What is kept once a read set out at `readFrom` (this view's order) found these conversations (a list read listing
 * them, or a direct read answering): those in doubt since before it, with no erasure of them held now, stand.
 */
export function withStanding(k: Kept, ids: readonly string[], readFrom: number): Kept {
  const stood = new Set(awaiting(k).filter((id) => ids.includes(id) && (k.doubted[id] ?? readFrom) < readFrom))
  if (stood.size === 0) return k
  return { ...k, doubted: Object.fromEntries(Object.entries(k.doubted).filter(([id]) => !stood.has(id))) }
}

/** An entry that holds something (not left empty, not cleared). */
const held = (v: unknown) => v !== null && v !== undefined

/**
 * Whether anything is kept here for this conversation, by what is kept, not by an entry left empty (PR #199
 * r4235731017): a draft with words or selected context; a message held, its refusal or its wait; its erasure held or in doubt; a
 * start's receipt held back for it, or landed after it (`reached`); or a message of it with a proposal held, refused or
 * recorded, or a withdrawal held.
 */
export function keepsFor(k: Kept, id: string): boolean {
  if (hasDraftFor(k, id) || id in k.doubted || id in k.reached || id in k.denied) return true
  if (heldBackFor(k).includes(id)) return true
  if ([k.holds[id], k.refusals[id], k.asked[id], k.erasures[id]].some(held)) return true
  const messages = Object.keys(k.homes).filter((m) => k.homes[m] === id)
  return messages.some((m) => [k.proposals[m], k.proposalRefusals[m], k.proposed[m], k.withdrawals[m]].some(held))
}

/**
 * What is kept with the conversations a list read now holds seen: a whole list's are the ones seen from now on (what it
 * left out was settled before: goneFrom); a list of the newest only adds its own, and forgets none it left out.
 */
export function withListed(k: Kept, listedNow: readonly string[], whole: boolean): Kept {
  // One erased here is never noted seen again (`retired` would take it back out, at every change: CX-0071).
  const now = listedNow.filter((id) => !k.erased[id])
  const added = now.filter((id) => !k.listed[id])
  const dropped = whole ? Object.keys(k.listed).filter((id) => !now.includes(id)) : []
  if (added.length === 0 && dropped.length === 0) return k
  const base = whole ? {} : k.listed
  return { ...k, listed: { ...base, ...Object.fromEntries(now.map((id) => [id, true as const])) } }
}

/** A message's withdrawal intent, changed, and its conversation known (so its erasure takes it too). */
export function withWithdrawal(k: Kept, messageId: string, conversationId: string, next: Held<string> | null): Kept {
  if (k.gone[messageId]) return k
  const withdrawals = next ? withEntry(k.withdrawals, messageId, next) : withoutEntry(k.withdrawals, messageId)
  return withHome({ ...k, withdrawals }, messageId, conversationId)
}

/**
 * One conversation's erasure intent, changed (on its way, with no reply, or answered): unless it was settled already,
 * when a late answer to it changes nothing. Answered (let go), it is in doubt (`doubted`, at `at`: this view's order
 * now) until known erased (its reply settles it next) or found by a read set out since (PR #199 r4238256883, CX-0059,
 * CX-0060, r4238311491).
 */
export function withErasure(k: Kept, id: string, next: Held<string> | null, at: number): Kept {
  if (k.erased[id]) return k
  if (next) return { ...k, erasures: withEntry(k.erasures, id, next) }
  return { ...k, erasures: withoutEntry(k.erasures, id), doubted: withEntry(k.doubted, id, at) }
}
