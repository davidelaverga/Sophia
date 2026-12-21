// The guarantee layer (docs/coordination/VIOLET-PILOT/GUARANTEES.md): what holds on Home whatever a decision says, and
// when it says nothing. Pure: candidates, a clock value, a proposal that may be anything, and the person's corrections
// in; an order out that always holds exactly the candidates given, each once.
//   1, 2  an item that expires within the hour or blocks others stays in front of anything a decision ranks
//   3     the lead changes only for such an item, or when the lead itself has gone
//   5, 14 a decision names ids and nothing else: it cannot drop, add or rewrite a candidate
//   6     an item past its deadline is not a candidate here (expired.ts keeps it aside), so no decision brings it back
//   9     between two visits with the same items at most `CHANGE_BOUND` places beside the lead change
//   11    pin, "not this" and a move by the person win over any decision
//   13    no proposal (late, unsure, invalid, absent) leaves the calm default order
// Rule 8 (nothing moves between reads) stays where it was: rules.ts `place`.
import type { Candidate } from '../home/candidates.ts'
import { isHard, orderCandidates, VISIBLE_BESIDE_LEAD } from './rules.ts'

/** Guarantee 9: how many places beside the lead may differ from the last visit's. A proposal of the owner's to confirm. */
export const CHANGE_BOUND = 2
const VISIBLE_SLOTS = 1 + VISIBLE_BESIDE_LEAD

/** What the person did to the order, by candidate id. Ids only: never a word of a card. */
export interface Corrections {
  /** Pinned, in the order they were pinned: they stand first beside the lead. */
  readonly pinned: readonly string[]
  /** "Not this": set aside into "Everything waiting" until brought back. */
  readonly aside: readonly string[]
  /** Moves, oldest first: `[a, b]` says a stands before b. A later one wins over an earlier one. */
  readonly before: readonly (readonly [string, string])[]
}

export const NO_CORRECTIONS: Corrections = { pinned: [], aside: [], before: [] }

export interface GuardInput {
  /** The candidates that may stand in front: not expired, not set aside. */
  candidates: readonly Candidate[]
  now: number
  /** Ids a decision ranked, best first; null when there is none to trust. Anything else in it is ignored. */
  proposal: readonly string[] | null
  /** The order the last visit ended on; null on a first visit, or where steadiness is not kept. */
  lastVisit: readonly string[] | null
  corrections: Corrections
  bound?: number
}

export interface Guarded {
  order: Candidate[]
  /** Whether a decision shaped this order, or the calm default stands. */
  source: 'decision' | 'default'
  /** Ids a decision put somewhere the default (or the last visit) would not have: what "why this" may say of them. */
  suggested: string[]
}

/** The items no decision moves: the hard-rule ones, or the lead when none is hard (guarantee 3). */
function headOf(base: readonly Candidate[], now: number, lastVisit: readonly string[] | null): Candidate[] {
  const hard = base.filter((c) => isHard(c, now))
  if (hard.length > 0) return hard
  const was = base.find((c) => c.id === lastVisit?.[0])
  const lead = was ?? base[0]
  return lead ? [lead] : []
}

/** The tail as the last visit had it; what was not there then comes after, in the default order. */
function steadyTail(tail: readonly Candidate[], lastVisit: readonly string[]): Candidate[] {
  const at = new Map(lastVisit.map((id, i) => [id, i]))
  const known = tail.filter((c) => at.has(c.id)).toSorted((a, b) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0))
  return [...known, ...tail.filter((c) => !at.has(c.id))]
}

/** The tail as a proposal has it: the ids it names that are in the tail, each once, then the rest as they stood. */
function proposedTail(tail: readonly Candidate[], proposal: readonly unknown[]): Candidate[] {
  const left = new Map(tail.map((c) => [c.id, c]))
  const named: Candidate[] = []
  for (const id of proposal) {
    const c = typeof id === 'string' ? left.get(id) : undefined
    if (c) {
      named.push(c)
      left.delete(c.id)
    }
  }
  return [...named, ...left.values()]
}

/**
 * From `steady` towards `target`, changing at most `bound` of the first `slots` places. A place taken from further down
 * costs one; two visible places swapped cost two. What is out of sight follows the target freely.
 */
export function bounded<T extends { id: string }>(
  steady: readonly T[],
  target: readonly T[],
  slots: number,
  bound: number,
): T[] {
  const work = [...steady]
  const seen = Math.min(slots, work.length)
  let changed = 0
  for (let i = 0; i < seen; i++) {
    const want = target[i]
    const j = want ? work.findIndex((c) => c.id === want.id) : -1
    if (!want || j === -1 || j === i) continue
    const cost = j < seen ? 2 : 1
    if (changed + cost > bound) continue
    const here = work[i]
    if (here === undefined) continue
    work[i] = want
    work[j] = here
    changed += cost
  }
  const rank = new Map(target.map((c, i) => [c.id, i]))
  const rest = work.slice(seen).toSorted((a, b) => (rank.get(a.id) ?? 0) - (rank.get(b.id) ?? 0))
  return [...work.slice(0, seen), ...rest]
}

/** The person's moves and pins applied to a tail: each `[a, b]` puts a just before b; the pinned then stand first. */
export function corrected<T extends { id: string }>(tail: readonly T[], corrections: Corrections): T[] {
  const work = [...tail]
  for (const [a, b] of corrections.before) {
    const from = work.findIndex((c) => c.id === a)
    const to = work.findIndex((c) => c.id === b)
    if (from === -1 || to === -1 || from < to) continue
    const [moved] = work.splice(from, 1)
    if (moved) work.splice(to, 0, moved)
  }
  const pins = corrections.pinned.flatMap((id) => work.filter((c) => c.id === id))
  return [...pins, ...work.filter((c) => !corrections.pinned.includes(c.id))]
}

/** How many items at the front no correction moves: the hard-rule ones, or the lead alone. */
export function headLength(order: readonly Candidate[], now: number): number {
  const firstSoft = order.findIndex((c) => !isHard(c, now))
  return firstSoft === -1 ? order.length : Math.max(1, firstSoft)
}

/** An order with the person's corrections applied behind its fixed head (the hard-rule items, or the lead). */
export function applyCorrections(order: readonly Candidate[], now: number, corrections: Corrections): Candidate[] {
  const head = order.slice(0, headLength(order, now))
  return [...head, ...corrected(order.slice(head.length), corrections)]
}

/** What a decision may be asked to order: the tail as it stands without one, and how many of its places are in sight. */
export function movableOf(
  candidates: readonly Candidate[],
  now: number,
  lastVisit: readonly string[] | null,
): { movable: Candidate[]; places: number } {
  const base = orderCandidates(candidates, now)
  const head = headOf(base, now, lastVisit)
  const tail = base.filter((c) => !head.includes(c))
  return { movable: lastVisit ? steadyTail(tail, lastVisit) : tail, places: Math.max(0, VISIBLE_SLOTS - head.length) }
}

/** The order Home opens on. A decision can only reorder the tail, by at most the bound; the person's word comes last. */
export function guardOrder(input: GuardInput): Guarded {
  const { now, lastVisit, corrections } = input
  const base = orderCandidates(input.candidates, now)
  const head = headOf(base, now, lastVisit)
  const inHead = new Set(head.map((c) => c.id))
  const tail = base.filter((c) => !inHead.has(c.id))
  const proposal = Array.isArray(input.proposal) ? (input.proposal as readonly unknown[]) : null
  const steady = lastVisit ? steadyTail(tail, lastVisit) : null
  const target = proposal ? proposedTail(steady ?? tail, proposal) : tail
  const slots = Math.max(0, VISIBLE_SLOTS - head.length)
  const settled = steady ? bounded(steady, target, slots, input.bound ?? CHANGE_BOUND) : target
  const reference = steady ?? tail
  const suggested = proposal ? settled.filter((c, i) => reference[i]?.id !== c.id).map((c) => c.id) : []
  return {
    order: [...head, ...corrected(settled, corrections)],
    source: proposal && suggested.length > 0 ? 'decision' : 'default',
    suggested,
  }
}

/** The places beside the lead (by position) where two orders differ: what guarantee 9 counts. */
export function changedBeside(before: readonly string[], after: readonly string[]): number {
  let changed = 0
  for (let i = 1; i < VISIBLE_SLOTS; i++) if (before[i] !== after[i] && (before[i] ?? after[i]) !== undefined) changed++
  return changed
}
