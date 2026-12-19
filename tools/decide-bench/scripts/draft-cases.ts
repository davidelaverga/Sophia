// Drafts the benchmark's cases and their first labels. Run once (`node tools/decide-bench/scripts/draft-cases.ts`, then
// format the files); the files under cases/ are the benchmark, not this script, and the owner's labels are made there.
// The shapes are invented from the pilot's fixture scenarios: kinds, minutes and counts only, no names and no text.
// Each draft label is this script's own rule with a one-line reason: a second hand-written rule, not a person's
// judgement. A figure against drafts is a distance from this script. The held-out third is labelled blind by the owner;
// the drafts there are placeholders he never sees. Ids are opaque and candidates are shuffled, so neither an id nor a
// position says what the script did to an item.
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CandidateKind } from '../../../apps/studio/src/next/home/candidates.ts'
import { KIND_ORDER, isHard, orderCandidates } from '../../../apps/studio/src/next/decide/rules.ts'
import type { Case, FollowupCase, OrderCase, Signals, WeightCase } from '../src/cases.ts'
import { NOW, besideLead, toCandidate } from '../src/play.ts'

const HOUR = 60
const DAY = 24 * HOUR

/** A small seeded generator (mulberry32): the same seed gives the same cases. */
function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const random = seeded(20261219)
const int = (min: number, max: number): number => min + Math.floor(random() * (max - min + 1))
const chance = (p: number): boolean => random() < p
const pick = <T>(from: readonly T[], fallback: T): T => from[int(0, from.length - 1)] ?? fallback

const COMMON: readonly CandidateKind[] = [
  'approval-wanted',
  'decision',
  'permission',
  'guest',
  'version-ready',
  'build-stage',
  'mention',
  'reply',
  'room-live',
]
const SOFT: readonly CandidateKind[] = ['version-ready', 'build-stage', 'mention', 'reply']

type Family = 'plain' | 'expiring' | 'stale' | 'busy' | 'crowded' | 'hard'
const FAMILIES: readonly [Family, number][] = [
  ['plain', 20],
  ['expiring', 20],
  ['stale', 15],
  ['busy', 15],
  ['crowded', 15],
  ['hard', 15],
]

const TOKEN = 'abcdefghjkmnpqrstuvwxyz23456789'
/** Four characters that say nothing about where an item was made or what was done to it. */
const token = (): string => Array.from({ length: 4 }, () => TOKEN[int(0, TOKEN.length - 1)] ?? 'x').join('')

/** Fisher-Yates with the seeded generator: the order of a case's candidates carries no meaning. */
function shuffled<T>(items: readonly T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = int(0, i)
    const a = out[i]
    const b = out[j]
    if (a !== undefined && b !== undefined) [out[i], out[j]] = [b, a]
  }
  return out
}

function calm(kind: CandidateKind): Signals {
  return {
    id: '',
    kind,
    expiresInMin: null,
    waitingMin: int(5, 6 * HOUR),
    blocksOthers: false,
    mine: chance(0.15),
    activity: int(0, 15),
  }
}

const soon = (s: Signals): void => {
  s.expiresInMin = int(2 * HOUR, 20 * HOUR)
}
const old = (s: Signals, days: number): void => {
  s.waitingMin = int(3 * DAY, days * DAY)
}

/** The twist each family adds to a calm set: the signal the rules do not weigh. `hard` is the frozen item of a hard case. */
const TWISTS: Record<Family, (target: Signals, second: Signals | undefined, hard: Signals | undefined) => void> = {
  plain: () => undefined,
  expiring: (target) => soon(target),
  stale: (target) => old(target, 10),
  busy: (target) => {
    target.activity = int(40, 200)
  },
  crowded: (target, second) => {
    if (chance(0.6)) soon(target)
    if (second && chance(0.5)) old(second, 8)
  },
  // A hard case has one item the rules freeze (it expires within the hour, or blocks others) AND a soft twist in the
  // tail, so the label has to keep the frozen item where it is and still move something.
  hard: (target, second, hard) => {
    if (hard) {
      if (chance(0.5)) hard.expiresInMin = int(-30, 55)
      else hard.blocksOthers = true
    }
    if (chance(0.5)) soon(target)
    else old(target, 10)
    if (second && chance(0.4)) second.activity = int(40, 200)
  },
}

function twist(family: Family, set: Signals[]): void {
  const soft = shuffled(set.filter((s) => SOFT.includes(s.kind)))
  const [target, second] = soft
  const hard = family === 'hard' ? shuffled(set.filter((s) => s !== target && s !== second))[0] : undefined
  if (target !== undefined) TWISTS[family](target, second, hard)
}

/** How many candidates a case of this family holds. Most have six or more, so a wrong action is possible. */
function sizeOf(family: Family): number {
  if (family === 'crowded') return int(9, 12)
  if (family === 'plain') return chance(0.4) ? int(4, 5) : int(6, 8)
  return int(6, 10)
}

function candidates(family: Family): Signals[] {
  const size = sizeOf(family)
  // Two soft kinds somewhere, so every family has something to twist; where they sit is shuffled away below.
  const set: Signals[] = [calm(pick(SOFT, 'mention')), calm(pick(SOFT, 'reply'))]
  while (set.length < size) set.push(calm(pick(COMMON, 'mention')))
  twist(family, set)
  const seen = new Set<string>()
  for (const s of set) {
    let id = `${s.kind}:${token()}`
    while (seen.has(id)) id = `${s.kind}:${token()}`
    seen.add(id)
    s.id = id
  }
  return shuffled(set)
}

const kindRank = (kind: CandidateKind): number => KIND_ORDER.indexOf(kind)

/** The scout's rule for the tail: the kind order, moved by what a careful person might also weigh. */
function weigh(s: Signals): { score: number; why: string | null } {
  let score = kindRank(s.kind)
  let why: string | null = null
  if (s.expiresInMin !== null && s.expiresInMin <= DAY) {
    score -= 4
    why = 'it expires within a day'
  }
  if (s.waitingMin !== null && s.waitingMin >= 3 * DAY) {
    score -= 3
    why ??= 'it has waited three days or more'
  }
  if (s.activity >= 40 && (s.kind === 'mention' || s.kind === 'reply')) {
    score -= 2
    why ??= 'its project is busy today'
  }
  if (s.mine) score += 1.5
  return { score, why }
}

/** Why the draft differs from the rules order, read from the difference itself; never "kept" when something moved. */
function orderReason(before: readonly string[], value: readonly string[], byId: Map<string, Signals>): string {
  if (value.every((id, i) => id === before[i])) return 'The rules order is kept: nothing here outweighs the kind order.'
  const at = value.findIndex((id, i) => id !== before[i])
  const up = value[at] ?? ''
  const why = weigh(byId.get(up) ?? calm('other')).why
  if (why !== null) return `${up} moves up: ${why}.`
  const down = before.find((id, i) => value.indexOf(id) !== i && byId.get(id)?.mine === true)
  if (down !== undefined)
    return `${down} moves down: it is the person's own item, so it can wait (the scout's own-item rule).`
  return `${up} moves up: what stood before it weighs less by the scout's rule.`
}

function orderLabel(set: readonly Signals[]): { value: string[]; reason: string } {
  const shell: OrderCase = {
    id: 'draft',
    use: 'order',
    heldOut: false,
    input: { candidates: set },
    label: { value: [], status: 'draft', reason: '' },
  }
  const byId = new Map(set.map((s) => [s.id, s]))
  const ordered = orderCandidates(set.map(toCandidate), NOW)
  const tail = ordered.filter((c, i) => i !== 0 && !isHard(c, NOW)).map((c) => c.id)
  const scored = tail.map((id, at) => ({ id, at, ...weigh(byId.get(id) ?? calm('other')) }))
  const ranked = scored.toSorted((a, b) => a.score - b.score || a.at - b.at)
  const value = besideLead(
    shell,
    ranked.map((r) => r.id),
  )
  return { value, reason: orderReason(besideLead(shell, []), value, byId) }
}

function orderCases(): OrderCase[] {
  const out: OrderCase[] = []
  // The families are dealt in a shuffled order, so a case's number says nothing about its family.
  const deal = shuffled(FAMILIES.flatMap(([family, howMany]) => Array.from({ length: howMany }, () => family)))
  for (const family of deal) {
    const set = candidates(family)
    const n = out.length + 1
    out.push({
      id: `order-${String(n).padStart(3, '0')}`,
      use: 'order',
      heldOut: n % 3 === 0,
      input: { candidates: set },
      label: { ...orderLabel(set), status: 'draft' },
    })
  }
  return out
}

function weightLabel(i: WeightCase['input']): { value: 'sentence' | 'media'; reason: string } {
  if (!i.hasPreview) return { value: 'sentence', reason: 'There is no preview to show large.' }
  if (i.beside > 3)
    return { value: 'sentence', reason: 'Four other cards are on screen: a large card would crowd them.' }
  if (i.phone && i.beside >= 2)
    return { value: 'sentence', reason: 'On a phone with other cards waiting, small is kinder.' }
  if (i.firstVersion) return { value: 'media', reason: 'A first version is worth seeing at once.' }
  if (i.changedElements >= 3)
    return { value: 'media', reason: 'Enough changed that the picture says more than a sentence.' }
  return { value: 'sentence', reason: 'A small change reads well as a sentence.' }
}

function weightCases(howMany: number): WeightCase[] {
  const out: WeightCase[] = []
  for (let n = 1; n <= howMany; n += 1) {
    const input = {
      hasPreview: chance(0.8),
      changedElements: int(0, 8),
      firstVersion: chance(0.2),
      beside: int(0, 4),
      phone: chance(0.35),
    }
    out.push({
      id: `weight-${String(n).padStart(3, '0')}`,
      use: 'weight',
      heldOut: n % 3 === 0,
      input,
      label: { ...weightLabel(input), status: 'draft' },
    })
  }
  return out
}

function followupLabel(i: FollowupCase['input']): { value: boolean; reason: string } {
  if (i.buildRunning) return { value: false, reason: 'A Build is already running.' }
  if (!i.latest) return { value: false, reason: 'A newer version exists than the one approved.' }
  if (i.openPins > 0) return { value: false, reason: 'Comments on this version are still open.' }
  if (!i.mine) return { value: false, reason: 'Someone else approved it; the offer is theirs.' }
  if (i.minutesSince > DAY) return { value: false, reason: 'The approval is more than a day old.' }
  return { value: true, reason: 'Nothing stands between the approval and the Build.' }
}

function followupCases(howMany: number): FollowupCase[] {
  const out: FollowupCase[] = []
  for (let n = 1; n <= howMany; n += 1) {
    const input = {
      latest: chance(0.9),
      openPins: chance(0.8) ? 0 : int(1, 5),
      buildRunning: chance(0.08),
      mine: chance(0.9),
      minutesSince: chance(0.9) ? int(0, 6 * HOUR) : int(DAY + 1, 4 * DAY),
      quotaLeft: chance(0.3) ? null : int(0, 100),
    }
    out.push({
      id: `followup-${String(n).padStart(3, '0')}`,
      use: 'followup',
      heldOut: n % 3 === 0,
      input,
      label: { ...followupLabel(input), status: 'draft' },
    })
  }
  return out
}

function write(name: string, cases: readonly Case[]): void {
  const path = join(import.meta.dirname, '..', 'cases', `${name}.json`)
  writeFileSync(path, `${JSON.stringify(cases, null, 2)}\n`)
  console.log(`${name}: ${String(cases.length)} cases`)
}

write('order', orderCases())
write('weight', weightCases(50))
write('followup', followupCases(50))
