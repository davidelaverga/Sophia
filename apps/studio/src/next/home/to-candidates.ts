// Records to candidates (pilot contract 04 section 1), pure: no network, no clock of its own (`now` is given, on the
// service's clock as Home reads it), no guessing. One need is one candidate with an id that survives the record
// changing; a candidate whose scope cannot be read from its record is dropped and counted, never shown or invented.
import type { Need as WireNeed } from '@sophia/contracts'
import type { ProjectSummary } from '@sophia/contracts'
import { whereOf } from '../../api/needs.ts'
import { actionsFor, sentenceFor, stateFor } from './sentence-view.ts'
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

/**
 * The kind a plain candidate carries. CandidateKind is closed (04 section 1) and a need of a kind the Studio does not
 * know has none of its own, so it takes the kind that ranks near the end and offers only Open. Its id keeps the wire's
 * own kind, so it never collides with a known one and the rules adapter ranks it last.
 */
const PLAIN_KIND: CandidateKind = 'reply'

/** Whether a candidate is a plain one (a need of a kind this Studio does not know): its id does not start with its kind. */
export const isPlain = (c: Pick<Candidate, 'id' | 'kind'>): boolean => !c.id.startsWith(`${c.kind}:`)

const WEIGHT: Readonly<Record<KnownNeedKind | 'room-live' | 'plain', CardWeight>> = {
  decision: 'action',
  permission: 'action',
  guest: 'action',
  mention: 'sentence',
  reply: 'pill',
  'room-live': 'pill',
  plain: 'sentence',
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

const stable = (kind: string, id: string): string => `${kind}:${id}`

/** One need as a candidate; null when its scope cannot be read from the record. */
function fromNeed(need: NeedFacts, projects: readonly ProjectSummary[], now: number, source: Source): Candidate | null {
  const scope = scopeOf(need, projects)
  if (scope === null) return null
  const known = isKnownKind(need.kind) ? need.kind : null
  const kind = known ?? PLAIN_KIND
  const waits = need.kind === 'guest' || need.kind === 'permission'
  return {
    id: stable(known ?? (need.kind || 'plain'), need.id),
    kind,
    ref: refOf(need),
    scope,
    sentence: sentenceFor(need),
    weight: WEIGHT[known ?? 'plain'],
    state: stateFor(need, now),
    evidence: [],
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

const LIVE_ROOM_SENTENCE = (title: string, names: readonly string[]): Candidate['sentence'] => {
  const who = names.length === 0 ? 'Someone' : names.slice(0, 2).join(' and ')
  return [
    { text: `${who} ${names.length > 1 ? 'are' : 'is'} in the ` },
    { text: title, strong: true },
    { text: ' room.' },
  ]
}

/** A project whose room has people in it (`room` on today's project list), as a candidate. */
function fromRoom(project: ProjectSummary, source: Source): Candidate | null {
  const room = project.room
  if (!room) return null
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
    actions: [{ name: 'openRecord', label: `Open ${project.title}`, primary: true }],
    signals: { expiresAt: null, waitingSince: null, blocksOthers: false, mine: false },
    source,
  }
}

/**
 * The needs and the projects as candidates. One need, one candidate; a need of a kind not known becomes a plain one,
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
