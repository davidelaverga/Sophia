// The host's words and decisions, pure (contract 04 sections 3 and 6): what shows when a spec cannot, what a press says
// while it is sent and after, and which specs become cards. No React and no json-render here, so a node test holds it.
import { ACTIONS } from './actions.ts'
import { EVIDENCE_WORDS } from './components/card-view.ts'
import { scopeWords, stateWords } from './components/scope-view.ts'
import type { Evidence } from './components/card-view.ts'
import type { Scope, StateFacts } from './components/scope-view.ts'
import type { ActionName } from './actions.ts'
import { validateSpec } from './validate.ts'
import type { SurfaceSpec } from './validate.ts'

/** What the host knows of one candidate; only `id` is required. Everything the plain list says comes from here. */
export interface SurfaceCandidate {
  readonly id: string
  /** What it is, for the sheet that dresses it. */
  readonly kind?: string
  readonly sentence?: readonly { readonly text: string; readonly strong?: true | undefined }[]
  readonly scope?: Scope
  readonly state?: StateFacts | null
  readonly source?: Evidence
  /** The candidate's evidence; the plain list says someone's own words (a `quote`), which no sentence holds. */
  readonly evidence?: readonly { readonly label: string; readonly kind?: string | undefined }[]
  /** The candidate's own actions: what the plain list offers as buttons, with the behaviour of the pills. */
  readonly actions?: readonly { readonly name: ActionName; readonly label: string; readonly primary?: boolean }[]
}

// ---- Words -----------------------------------------------------------------------------------------------------

export const FALLBACK_NOTE = 'This view could not be shown, so here is the plain list.'
export const FALLBACK_LABEL = 'Everything waiting, as a plain list'
export const CARD_FALLBACK_NOTE = 'This card could not be shown, so here is its plain row.'
export const SENDING = 'Sending…'
export const NO_SENTENCE = 'Something is waiting here.'
export const NO_SCOPE = 'Who can see this is not known.'
export const NOT_SERVED = 'This is not available in the pilot yet, so nothing was sent.'
export const NO_CANDIDATE = 'This card is no longer here, so nothing was sent.'
export const NO_FOCUS = 'There is no larger view for this card.'
export const UNKNOWN_OUTCOME = 'We could not tell whether that went through. You can try again.'
export const OPENED = 'Opened.'
export const CLOSED = 'Closed.'

/** The evidence label as it is shown: live, replayed or simulated; a candidate that says nothing is not called live. */
export const evidenceWords = (source: Evidence | undefined): string => EVIDENCE_WORDS[source ?? 'simulated']

// ---- The plain row ---------------------------------------------------------------------------------------------

export interface PlainRowFacts {
  readonly id: string
  readonly sentence: string
  readonly parts: readonly { readonly text: string; readonly strong?: true | undefined }[]
  readonly scope: string
  readonly state: string | null
  readonly evidence: string
  /** Someone's own words on this candidate, already in quotes, or null. */
  readonly quote: string | null
  readonly actions: readonly { readonly name: ActionName; readonly label: string; readonly primary: boolean }[]
}

/** One candidate as the plain list says it: only from the candidate, never from a spec. */
export function plainRow(candidate: SurfaceCandidate): PlainRowFacts {
  const parts = candidate.sentence && candidate.sentence.length > 0 ? candidate.sentence : [{ text: NO_SENTENCE }]
  return {
    id: candidate.id,
    sentence: parts.map((p) => p.text).join(''),
    parts,
    scope: candidate.scope ? scopeWords(candidate.scope) : NO_SCOPE,
    state: stateWords(candidate.state ?? null),
    evidence: evidenceWords(candidate.source),
    quote: candidate.evidence?.find((t) => t.kind === 'quote')?.label ?? null,
    actions: (candidate.actions ?? []).map((a) => ({ name: a.name, label: a.label, primary: a.primary === true })),
  }
}

// ---- The decision ----------------------------------------------------------------------------------------------

export type HostProblemCode =
  'spec_invalid' | 'renderer_refused' | 'candidate_unknown' | 'candidate_repeated' | 'focus_without_card'

export interface HostProblem {
  readonly code: HostProblemCode
  readonly specIndex: number
  /** The validator's stable codes, or the candidate id; never a spec's own words. */
  readonly detail: string
}

export interface CardEntry {
  readonly candidateId: string
  readonly card: SurfaceSpec
  /** The FocusView spec for the same candidate, when there is one: it replaces the card in place when opened. */
  readonly focus: SurfaceSpec | null
}

export type Decision =
  | { readonly kind: 'cards'; readonly cards: readonly CardEntry[] }
  | { readonly kind: 'list'; readonly problems: readonly HostProblem[] }

interface Judged {
  readonly spec: SurfaceSpec
  readonly rootType: string
  readonly candidateId: string
}

function judge(spec: unknown, index: number, accepts: (spec: SurfaceSpec) => boolean): Judged | HostProblem {
  const result = validateSpec(spec)
  if (!result.ok) {
    return {
      code: 'spec_invalid',
      specIndex: index,
      detail: [...new Set(result.problems.map((p) => p.code))].join(', '),
    }
  }
  if (!accepts(result.spec)) return { code: 'renderer_refused', specIndex: index, detail: 'json-render' }
  const root = result.spec.elements[result.spec.root]
  const candidateId = root?.props['candidateId']
  if (!root || typeof candidateId !== 'string')
    return { code: 'spec_invalid', specIndex: index, detail: 'root_missing' }
  return { spec: result.spec, rootType: root.type, candidateId }
}

const isProblem = (value: Judged | HostProblem): value is HostProblem => 'code' in value

/** The cards of a set of judged specs, and what is wrong with how they meet the candidates. */
function pair(judged: readonly (Judged & { index: number })[], candidates: readonly SurfaceCandidate[]) {
  const problems: HostProblem[] = []
  const known = new Set(candidates.map((c) => c.id))
  const cards = new Map<string, CardEntry>()
  for (const item of judged.filter((j) => j.rootType === 'Card')) {
    const problem = (code: HostProblemCode): void => {
      problems.push({ code, specIndex: item.index, detail: item.candidateId })
    }
    if (!known.has(item.candidateId)) problem('candidate_unknown')
    else if (cards.has(item.candidateId)) problem('candidate_repeated')
    else cards.set(item.candidateId, { candidateId: item.candidateId, card: item.spec, focus: null })
  }
  for (const item of judged.filter((j) => j.rootType === 'FocusView')) {
    const card = cards.get(item.candidateId)
    if (!card || card.focus) {
      problems.push({ code: 'focus_without_card', specIndex: item.index, detail: item.candidateId })
    } else cards.set(item.candidateId, { ...card, focus: item.spec })
  }
  return { cards: [...cards.values()], problems }
}

/**
 * Which specs become cards. Every spec passes the validator first, then the renderer's own check (`accepts`); a spec
 * that fails either, a card for a candidate the host does not have, or a focus view with no card shows nothing partial:
 * the whole surface is the plain list. A FocusView spec is not a card of its own; it is the open form of the card with
 * the same candidate id.
 */
export function decideSurface(
  specs: readonly unknown[],
  candidates: readonly SurfaceCandidate[],
  accepts: (spec: SurfaceSpec) => boolean,
): Decision {
  const results = specs.map((spec, index) => ({ index, result: judge(spec, index, accepts) }))
  const bad = results.map((r) => r.result).filter(isProblem)
  if (bad.length > 0) return { kind: 'list', problems: bad }
  const judged = results.flatMap(({ index, result }) => (isProblem(result) ? [] : [{ ...result, index }]))
  const { cards, problems } = pair(judged, candidates)
  return problems.length > 0 ? { kind: 'list', problems } : { kind: 'cards', cards }
}

// ---- What a press says -----------------------------------------------------------------------------------------

/** The words for an action that cannot run: unserved in the pilot. Null when it can be asked. */
export const unservedWords = (action: ActionName): string | null => (ACTIONS[action].served ? null : NOT_SERVED)

/** The evidence label a card's own spec says it has; a spec that says nothing readable is called simulated, never live. */
export function sourceOf(spec: SurfaceSpec): Evidence {
  const source = spec.elements[spec.root]?.props['source']
  return source === 'live' || source === 'replayed' || source === 'simulated' ? source : 'simulated'
}
