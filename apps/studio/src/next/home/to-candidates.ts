// Records to candidates (pilot contract 04 section 1), pure: no network, no clock of its own (`now` is given, on the
// service's clock as Home reads it), no guessing. One need is one candidate with an id that survives the record
// changing; a candidate whose scope cannot be read from its record is dropped and counted, never shown or invented.
import type { Need as WireNeed } from '@sophia/contracts'
import type { ProjectSummary } from '@sophia/contracts'
import { whereOf } from '../../api/needs.ts'
import { LIMITS } from '../surface/catalog.ts'
import { evidenceFor } from './evidence-view.ts'
import { actionsFor, cutText, SENTENCE_MAX, sentenceFor, stateFor } from './sentence-view.ts'
import type { Candidate, CandidateKind, CardWeight } from './candidates.ts'

/**
 * A need as the service sends it, but with its kinds left open: the Studio's validator refuses a kind it does not know,
 * so one reaches this module only past the types (a newer service, a fixture). It is read here without a cast.
 */
export interface NeedFacts {
  id: string
  kind: string
  title: string
  projectId: string | null
  projectTitle: string | null
  expiresAt: string | null
  detail: string | null
  at: string
  ref: { kind: string; id: string; within: string | null; resourceId: string | null }
}

export type Source = Candidate['source']

export interface Built {
  candidates: Candidate[]
  /** Needs whose scope the record does not give: not shown, and counted so Home can say so. */
  dropped: number
}

const WIRE_KINDS = ['decision', 'permission', 'guest', 'reply', 'mention'] as const
const REF_KINDS = ['work_decision', 'work_wait', 'lobby_entry', 'personal_turn', 'contribution'] as const

/** The kinds a need can have on the wire today (api/needs.ts). */
export type KnownNeedKind = (typeof WIRE_KINDS)[number]

export const isKnownKind = (kind: string): kind is KnownNeedKind => (WIRE_KINDS as readonly string[]).includes(kind)

/** A need whose kind and ref kind are both ones `api/needs.ts` knows: only then is `whereOf` asked where it lives. */
export function isWireNeed(need: NeedFacts): need is NeedFacts & WireNeed {
  return isKnownKind(need.kind) && (REF_KINDS as readonly string[]).includes(need.ref.kind)
}

const WEIGHT: Readonly<Record<KnownNeedKind | 'room-live' | 'other', CardWeight>> = {
  decision: 'action',
  permission: 'action',
  guest: 'action',
  mention: 'sentence',
  reply: 'pill',
  // A live room is the one card with a picture: her light, and the people in it.
  'room-live': 'media',
  other: 'sentence',
}

type Scope = Candidate['scope']

/** The scope the need's own record gives, or null when it gives none (or two that disagree). Never inferred. */
function scopeOf(need: NeedFacts, projects: readonly ProjectSummary[]): Scope | null {
  if (need.projectId === null) return need.projectTitle === null ? { kind: 'private' } : null
  const project = projects.find((p) => p.projectId === need.projectId)
  const title = need.projectTitle ?? project?.title ?? null
  if (!project || title === null || title === '') return null
  return { kind: 'project', title, sharedWith: project.members }
}

/** Where the need opens: `whereOf`'s answer for a need it knows; a project's front (or Home) for one it does not. */
function refOf(need: NeedFacts): Candidate['ref'] {
  const base = { recordId: need.id }
  if (!isWireNeed(need)) return { ...base, projectId: need.projectId, view: 'studio' }
  const where = whereOf(need)
  if ('place' in where) return { ...base, projectId: null, view: 'studio' }
  return { ...base, projectId: where.projectId, view: where.view, at: where.at }
}

/** What a candidate id may hold: it travels as a spec prop, so no space, quote, bracket or slash, and at most the catalog's limit. */
const SAFE_ID = /^[\w.:~-]+$/

/** FNV-1a, 32 bits, in hex: tells two ids apart that cut or cleaned to the same words. */
function hashOf(text: string): string {
  let hash = 0x811c9dc5
  for (const ch of text) hash = Math.imul(hash ^ (ch.codePointAt(0) ?? 0), 0x01000193) >>> 0
  return hash.toString(16).padStart(8, '0')
}

/**
 * `${kind}:${recordId}`, as the contract has it. A record id the service sends that would not travel as a spec prop (too
 * long, or with characters a prop may not hold) is cleaned and cut, with a hash of the whole id so two never meet.
 */
export function stable(kind: CandidateKind, id: string): string {
  const raw = `${kind}:${id}`
  if (raw.length <= LIMITS.candidateId && SAFE_ID.test(raw)) return raw
  const room = LIMITS.candidateId - kind.length - 10
  return `${kind}:${id.replace(/[^\w.-]+/g, '_').slice(0, room)}~${hashOf(id)}`
}

/** What a need goes by, once it is a candidate. */
export const idOf = ({ kind, id }: Pick<NeedFacts, 'kind' | 'id'>): string =>
  stable(isKnownKind(kind) ? kind : 'other', id)

/** One need as a candidate; null when its scope cannot be read from the record. */
function fromNeed(need: NeedFacts, projects: readonly ProjectSummary[], now: number, source: Source): Candidate | null {
  const scope = scopeOf(need, projects)
  if (scope === null) return null
  const known = isKnownKind(need.kind) ? need.kind : null
  const kind: CandidateKind = known ?? 'other'
  const waits = need.kind === 'guest' || need.kind === 'permission'
  return {
    id: idOf(need),
    kind,
    ref: refOf(need),
    scope,
    sentence: sentenceFor(need),
    weight: WEIGHT[known ?? 'other'],
    state: stateFor(need, now),
    evidence: evidenceFor(need, now),
    actions: actionsFor(need),
    signals: {
      expiresAt: need.expiresAt,
      waitingSince: waits ? need.at : null,
      // Nothing in a need says it holds others up, and Home does not guess: only a record that says so sets it.
      blocksOthers: false,
      mine: true,
    },
    source,
  }
}

/** The most of a title and of a name the room sentence holds: three parts that always fit the sentence's limit. */
const ROOM_TITLE_MAX = 60
const ROOM_NAME_MAX = 24

const LIVE_ROOM_SENTENCE = (title: string, names: readonly string[]): Candidate['sentence'] => {
  const named = names.slice(0, 2).map((n) => cutText(n, ROOM_NAME_MAX))
  const rest = names.length - named.length
  const who = names.length === 0 ? 'Someone' : rest > 0 ? `${named.join(', ')} and ${rest} more` : named.join(' and ')
  const parts = [
    { text: `${who} ${names.length > 1 ? 'are' : 'is'} in the ` },
    { text: cutText(title, ROOM_TITLE_MAX), strong: true as const },
    { text: ' room.' },
  ]
  return parts.map((p) => ({ ...p, text: cutText(p.text, SENTENCE_MAX) }))
}

/** A project whose room has people in it (`room` on today's project list), as a candidate. */
function fromRoom(project: ProjectSummary, source: Source): Candidate | null {
  // An empty room is one that was looked into: nobody is there, and there is nothing to say of it.
  const room = project.room
  if (!room || room.people.length === 0) return null
  const names = room.people.filter((name) => name !== '')
  return {
    id: stable('room-live', project.projectId),
    kind: 'room-live',
    ref: { projectId: project.projectId, recordId: project.projectId, view: 'studio' },
    scope: { kind: 'project', title: project.title, sharedWith: project.members },
    sentence: LIVE_ROOM_SENTENCE(project.title, names),
    weight: WEIGHT['room-live'],
    state: { tone: 'ok', words: 'Live now' },
    evidence: [],
    ...(names.length > 0
      ? {
          people: {
            names: names.slice(0, LIMITS.peopleShown).map((n) => cutText(n, LIMITS.personName)),
            more: Math.max(0, names.length - LIMITS.peopleShown),
          },
        }
      : {}),
    actions: [{ name: 'openRecord', label: cutText(`Open ${project.title}`, LIMITS.pillLabel), primary: true }],
    signals: { expiresAt: null, waitingSince: null, blocksOthers: false, mine: false },
    source,
  }
}

/**
 * The needs and the projects as candidates. One need, one candidate; a need of a kind not known becomes an `other` one,
 * never dropped; one whose scope cannot be read is dropped and counted. `source` is the caller's word on how real the
 * data is. `now` is the service's clock in ms.
 */
export function toCandidates(
  needs: readonly NeedFacts[],
  projects: readonly ProjectSummary[],
  now: number,
  source: Source,
): Built {
  const candidates: Candidate[] = []
  let dropped = 0
  for (const need of needs) {
    const candidate = fromNeed(need, projects, now, source)
    if (candidate) candidates.push(candidate)
    else dropped += 1
  }
  for (const project of projects) {
    const live = fromRoom(project, source)
    if (live) candidates.push(live)
  }
  return { candidates, dropped }
}
