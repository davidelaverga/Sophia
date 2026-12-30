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
import { isHard, orderCandidates, outlived, VISIBLE_BESIDE_LEAD } from './rules.ts'

/** Guarantee 9: how many places beside the lead may differ from the last visit's. A proposal of the owner's to confirm. */
export const CHANGE_BOUND = 2
const VISIBLE_SLOTS = 1 + VISIBLE_BESIDE_LEAD

/** What the person did to the order, by candidate id. Ids only: never a word of a card. */
export interface Corrections {
  /** Pinned, in the order they were pinned: they stand first beside the lead. */
  readonly pinned: readonly string[]
  /** "Not this": set aside into "Everything waiting" until brought back. */
  readonly aside: readonly string[]
  /** Moves, oldest first: `[a, b]` says a stands before b. A later one wins over the earlier ones it contradicts. */
  readonly before: readonly Before[]
  /** The cards the person moved, as against those they were moved past. */
  readonly moved: readonly string[]
}

export type Before = readonly [string, string]

export const NO_CORRECTIONS: Corrections = { pinned: [], aside: [], before: [], moved: [] }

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
  /** Ids a decision lifted above where they stood without it: what "why this" may say of them. */
  suggested: string[]
  /**
   * What the order rests on, for the words under Home: a decision that changed it; one that left it as it was; the
   * calm default; or, with no decision in time, the last visit's order, moved towards the default by the bound.
   */
  basis: Basis
}

export type Basis = 'decision' | 'unchanged' | 'default' | 'last-visit'

/** The items no decision moves: the hard-rule ones, or the lead when none is hard (guarantee 3). */
function headOf(base: readonly Candidate[], now: number, lastVisit: readonly string[] | null): Candidate[] {
  const hard = base.filter((c) => isHard(c, now))
  if (hard.length > 0) return hard
  const was = base.find((c) => c.id === lastVisit?.[0] && !outlived(c, now))
  const lead = was ?? base.find((c) => !outlived(c, now)) ?? base[0]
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

/** Whether these words, followed one after another, put `from` before `to`. */
function leadsTo(pairs: readonly Before[], from: string, to: string): boolean {
  const seen = new Set([from])
  const queue = [from]
  for (let at = queue.pop(); at !== undefined; at = queue.pop()) {
    if (at === to) return true
    for (const [a, b] of pairs)
      if (a === at && !seen.has(b)) {
        seen.add(b)
        queue.push(b)
      }
  }
  return false
}

/** The words that can all hold at once: an earlier one that contradicts later ones, directly or through others, goes. */
export function consistent(pairs: readonly Before[]): Before[] {
  const kept: Before[] = []
  for (const pair of pairs.toReversed()) if (!leadsTo(kept, pair[1], pair[0])) kept.push(pair)
  return kept.toReversed()
}

/**
 * The person's moves and pins applied to a tail: the pinned first, in the order pinned, then the rest as they stood,
 * except that each card brings before it the cards the person put before it. Applied to its own result it changes
 * nothing, so an order settles at once.
 */
export function corrected<T extends { id: string }>(tail: readonly T[], corrections: Corrections): T[] {
  const pins = corrections.pinned.flatMap((id) => tail.filter((c) => c.id === id))
  const free = tail.filter((c) => !corrections.pinned.includes(c.id))
  const pairs = consistent(corrections.before)
  const placed = new Set<T>()
  const put = (c: T) => {
    if (placed.has(c)) return
    // The words hold together (`consistent`), so this never comes back to a card it is placing.
    for (const other of free) if (pairs.some(([a, b]) => b === c.id && a === other.id)) put(other)
    placed.add(c)
  }
  free.forEach(put)
  return [...pins, ...placed]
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

/** How many of the first `slots` places hold a different item. */
const differing = (a: readonly Candidate[], b: readonly Candidate[], slots: number): number =>
  Array.from({ length: slots }, (_, i) => a[i]?.id !== b[i]?.id).filter(Boolean).length

/**
 * From the last visit's tail towards the target, with the person's word applied: the furthest step whose result, as it
 * will be seen, changes no more than the bound. The person's own order is not a change here: both ends have it.
 */
function stepped(steady: Candidate[], target: Candidate[], slots: number, bound: number, corrections: Corrections) {
  const from = corrected(steady, corrections)
  const to = corrected(target, corrections)
  for (let most = bound; most > 0; most--) {
    const next = corrected(bounded(from, to, slots, most), corrections)
    if (differing(from, next, slots) <= bound) return next
  }
  return from
}

const sameIds = (a: readonly Candidate[], b: readonly Candidate[]): boolean =>
  a.length === b.length && a.every((c, i) => c.id === b[i]?.id)

/** The order Home opens on. A decision can only reorder the tail, by at most the bound; the person's word comes last. */
export function guardOrder(input: GuardInput): Guarded {
  const { now, lastVisit, corrections } = input
  const base = orderCandidates(input.candidates, now)
  const head = headOf(base, now, lastVisit)
  const tail = base.filter((c) => !head.some((h) => h.id === c.id))
  const proposal = Array.isArray(input.proposal) ? (input.proposal as readonly unknown[]) : null
  const steady = lastVisit ? steadyTail(tail, lastVisit) : null
  const standing = steady ?? tail
  const target = proposal ? proposedTail(standing, proposal) : tail
  const slots = Math.max(0, VISIBLE_SLOTS - head.length)
  const settled = steady
    ? stepped(steady, target, slots, input.bound ?? CHANGE_BOUND, corrections)
    : corrected(target, corrections)
  const reference = corrected(standing, corrections)
  const was = new Map(reference.map((c, i) => [c.id, i]))
  const suggested = proposal ? settled.filter((c, i) => i < (was.get(c.id) ?? 0)).map((c) => c.id) : []
  const order = [...head, ...settled]
  const decided = suggested.length > 0
  const asDefault = sameIds(order, applyCorrections(base, now, corrections))
  const basis: Basis = decided ? 'decision' : proposal ? 'unchanged' : asDefault ? 'default' : 'last-visit'
  return { order, source: decided ? 'decision' : 'default', suggested, basis }
}

/** The places beside the lead (by position) where two orders differ: what guarantee 9 counts. */
export function changedBeside(before: readonly string[], after: readonly string[]): number {
  let changed = 0
  for (let i = 1; i < VISIBLE_SLOTS; i++) if (before[i] !== after[i] && (before[i] ?? after[i]) !== undefined) changed++
  return changed
}
