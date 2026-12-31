// Which specs become cards, pure (contract 04 sections 3 and 6): each passes the validator first, so this comes only where cards are drawn (SurfaceHost.tsx,
// docs/plans/home-lighter.md). No React and no json-render here, so a node test holds it.
import type { SurfaceCandidate } from './host-view.ts'
import { validateSpec } from './validate.ts'
import type { SurfaceSpec } from './validate.ts'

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
