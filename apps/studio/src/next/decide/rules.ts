// The ordering rules of pilot contract 04 §4, as pure functions: the baseline that is always in force. They take
// `now` as an argument and never read a clock. A model's proposal (`applyRanking`) can only reorder the tail; it
// cannot drop a candidate or move a hard-rule item or the lead.
import type { Candidate, CandidateKind } from '../home/candidates.ts'

const HOUR = 3_600_000
/** The lead and the four beside it. */
export const VISIBLE_BESIDE_LEAD = 4

/**
 * Rule 3: the calm default order of kinds, the one that stands when no decision does (it is late, unsure or absent).
 * It is the owner's own order (19 December): someone waiting comes first, then a decision, then a permission, then a work
 * result. The kinds he did not name are placed from his 65 blind answers. The hard rules (rule 1) stay above it.
 */
export const KIND_ORDER: readonly CandidateKind[] = [
  'guest',
  'decision',
  'permission',
  'version-ready',
  'approval-wanted',
  'mention',
  'reply',
  'build-stage',
  'other',
  'room-live',
]

/** An unknown kind (from JSON, past the types) ranks after every known one, as in the rules adapter. */
const kindRank = (kind: CandidateKind): number => {
  const at = KIND_ORDER.indexOf(kind)
  return at === -1 ? KIND_ORDER.length : at
}

/** When the candidate stops waiting, in ms; null when it has no expiry or the time is not one. */
function expiry(c: Candidate): number | null {
  if (c.signals.expiresAt === null) return null
  const at = Date.parse(c.signals.expiresAt)
  return Number.isNaN(at) ? null : at
}

/**
 * Rule 1: expires within the hour (an expired one too), or blocks others. An `other` past its deadline is not: that kind
 * never leaves as the expired do (expired.ts), so it would hold the lead for good.
 */
export function isHard(c: Candidate, now: number): boolean {
  if (c.signals.blocksOthers) return true
  const at = expiry(c)
  return at !== null && at - now <= HOUR && !outlived(c, now)
}

/** An `other` past its deadline: it stays a card, but neither a hard rule nor its old place keeps it in the lead. */
export function outlived(c: Candidate, now: number): boolean {
  const at = expiry(c)
  return c.kind === 'other' && at !== null && at < now && !c.signals.blocksOthers
}

/** Soonest first; one without an expiry after one with. 0 when both are alike. */
const bySoonest = (a: Candidate, b: Candidate): number => {
  const x = expiry(a)
  const y = expiry(b)
  if (x === y) return 0
  if (x === null) return 1
  if (y === null) return -1
  return x - y
}

/** Rule 3 within a kind: as `needsOrder` sorts, the expiring ones first (soonest), then as given. */
const byKindThenExpiry = (a: Candidate, b: Candidate): number => kindRank(a.kind) - kindRank(b.kind) || bySoonest(a, b)

/** The same id seen twice is one candidate: the first stays. */
function unique(candidates: readonly Candidate[]): Candidate[] {
  const seen = new Set<string>()
  return candidates.filter((c) => {
    if (seen.has(c.id)) return false
    seen.add(c.id)
    return true
  })
}

/** Rule 1: the hard-rule candidates, soonest first (stable: ties keep the order given). */
export function hardOrder(candidates: readonly Candidate[], now: number): Candidate[] {
  return unique(candidates)
    .filter((c) => isHard(c, now))
    .toSorted(bySoonest)
}

/** Rules 1 and 3: the hard ones first, then everything else by kind and expiry. A fresh array; never drops one. */
export function orderCandidates(candidates: readonly Candidate[], now: number): Candidate[] {
  const all = unique(candidates)
  const hard = all.filter((c) => isHard(c, now)).toSorted(bySoonest)
  const rest = all.filter((c) => !isHard(c, now)).toSorted(byKindThenExpiry)
  return [...hard, ...rest]
}

/** Rule 2: the first of an ordered list, or null when it is empty. */
export const leadOf = (ordered: readonly Candidate[]): Candidate | null => ordered[0] ?? null

export interface Split {
  lead: Candidate | null
  /** Up to four beside the lead. */
  visible: Candidate[]
  /** "Everything waiting", in the same order. */
  waiting: Candidate[]
}

/** Rule 4: the lead, four beside it, the rest waiting. */
export function split(ordered: readonly Candidate[]): Split {
  return {
    lead: ordered[0] ?? null,
    visible: ordered.slice(1, 1 + VISIBLE_BESIDE_LEAD),
    waiting: ordered.slice(1 + VISIBLE_BESIDE_LEAD),
  }
}

export interface Placed {
  order: Candidate[]
  /** Ids that arrived since `previousOrder` and are marked "new" until the next recompute. Hard-rule arrivals are not. */
  fresh: string[]
}

/** The lead and the four beside it: the slots a person sees without opening "Everything waiting". */
const VISIBLE_SLOTS = 1 + VISIBLE_BESIDE_LEAD

/**
 * Where new arrivals go (04 §4 rule 5): at the end of the visible set, so their "new" mark is seen. When the visible set
 * is full they take its last slots and what was there moves down into "Everything waiting". Never above the leading
 * hard-rule items, and never above the lead however many arrive. To put arrivals at the end of the whole list instead,
 * return `placed`.
 */
function arrivalIndex(placed: number, hardLead: number, arrivals: number): number {
  return Math.max(hardLead, Math.min(placed, 1), Math.min(placed, VISIBLE_SLOTS - arrivals))
}

/**
 * Rule 5, between recomputes: candidates already placed keep their positions (resolved ones leave); those that arrived
 * go to the end of the visible set, marked new, in the default kind order. One that rule 1 holds, arrived or turned hard
 * since it was placed, takes its place among the leading hard-rule items, so none is left out of sight.
 */
export function place(previousOrder: readonly string[], candidates: readonly Candidate[], now: number): Placed {
  const byId = new Map(unique(candidates).map((c) => [c.id, c]))
  const kept: Candidate[] = []
  for (const id of new Set(previousOrder)) {
    const c = byId.get(id)
    if (c) kept.push(c)
  }
  // A lead that has outlived its deadline gives its place up; anywhere else it stays where it is.
  const first = kept[0]
  if (first && outlived(first, now)) kept.push(...kept.splice(0, 1))
  const known = new Set(kept.map((c) => c.id))
  const arrived = [...byId.values()].filter((c) => !known.has(c.id))
  const firstSoft = kept.findIndex((c) => !isHard(c, now))
  const head = kept.slice(0, firstSoft === -1 ? kept.length : firstSoft)
  const tail = kept.slice(head.length).filter((c) => !isHard(c, now))
  const hardNew = [...kept.slice(head.length), ...arrived].filter((c) => isHard(c, now))
  const fresh = arrived.filter((c) => !isHard(c, now)).toSorted(byKindThenExpiry)
  // The leading hard items keep their order; each newly hard one goes in before the first of them that expires later.
  const lead = [...head]
  for (const c of hardNew.toSorted(bySoonest)) {
    const at = lead.findIndex((p) => bySoonest(c, p) < 0)
    lead.splice(at === -1 ? lead.length : at, 0, c)
  }
  const placed = [...lead, ...tail]
  const at = arrivalIndex(placed.length, lead.length, fresh.length)
  return {
    order: [...placed.slice(0, at), ...fresh, ...placed.slice(at)],
    fresh: fresh.map((c) => c.id),
  }
}

/**
 * Applies a model's proposed order to the tail only. Hard-rule items and the lead (the first item when none is hard)
 * keep their places; unknown and repeated ids are ignored; every candidate not named keeps its relative place after the
 * named ones. The result always holds exactly the candidates given, each once.
 */
export function applyRanking(given: readonly Candidate[], rankedIds: readonly string[], now: number): Candidate[] {
  // One id given twice counts once, as in `orderCandidates`; otherwise a slot would be filled twice.
  const ordered = given.filter((c, i) => given.findIndex((o) => o.id === c.id) === i)
  const frozen = (c: Candidate, i: number) => i === 0 || isHard(c, now)
  const movable = ordered.filter((c, i) => !frozen(c, i))
  const byId = new Map(movable.map((c) => [c.id, c]))
  const named: Candidate[] = []
  for (const id of rankedIds) {
    const c = byId.get(id)
    if (c) {
      named.push(c)
      byId.delete(id)
    }
  }
  const queue = [...named, ...byId.values()][Symbol.iterator]()
  return ordered.map((c, i) => (frozen(c, i) ? c : (queue.next().value ?? c)))
}
