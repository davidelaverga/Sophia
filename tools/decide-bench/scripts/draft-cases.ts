// Drafts the benchmark's cases and their first labels. Run once (`node tools/decide-bench/scripts/draft-cases.ts`, then
// format the files); the files under cases/ are the benchmark, not this script, and the owner's corrections are made
// there. The shapes are invented from the pilot's fixture scenarios: kinds, minutes and counts only, no names and no
// text. Each draft label is a scout's guess from the plain rule written beside it, with a one-line reason. It is not the
// owner's judgement, and it deliberately uses signals the ordering rules ignore, so that the drafts can disagree with
// the rules where a careful person might.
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

function calm(kind: CandidateKind, n: number): Signals {
  return {
    id: `${kind}:${String(n)}`,
    kind,
    expiresInMin: null,
    waitingMin: int(5, 6 * HOUR),
    blocksOthers: false,
    mine: chance(0.15),
    activity: int(0, 15),
  }
}

/** The twist each family adds to a calm set: the signal the rules do not weigh. */
const TWISTS: Record<Family, (target: Signals, second: Signals | undefined, first: Signals | undefined) => void> = {
  plain: () => undefined,
  expiring: (target) => {
    target.expiresInMin = int(2 * HOUR, 20 * HOUR)
  },
  stale: (target) => {
    target.waitingMin = int(3 * DAY, 10 * DAY)
  },
  busy: (target) => {
    target.activity = int(40, 200)
  },
  crowded: (target, second) => {
    if (chance(0.6)) target.expiresInMin = int(2 * HOUR, 20 * HOUR)
    if (second && chance(0.5)) second.waitingMin = int(3 * DAY, 8 * DAY)
  },
  hard: (target, _second, first) => {
    target.expiresInMin = int(-30, 55)
    if (first && first !== target && chance(0.5)) first.blocksOthers = true
  },
}

function twist(family: Family, set: Signals[]): void {
  const soft = set.filter((s) => SOFT.includes(s.kind))
  const target = soft[0] ?? set.at(-1)
  if (target !== undefined) TWISTS[family](target, soft[1], set[0])
}

function candidates(family: Family): Signals[] {
  const size = family === 'crowded' ? int(9, 12) : family === 'plain' ? int(3, 6) : int(5, 9)
  const set: Signals[] = []
  for (let n = 1; n <= size; n += 1) set.push(calm(pick(n <= 2 ? SOFT : COMMON, 'mention'), n))
  twist(family, set)
  return set
}

const kindRank = (kind: CandidateKind): number => KIND_ORDER.indexOf(kind)

/** The scout's rule for the tail: the kind order, moved by what a careful person would also weigh. */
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
  const scored = tail.map((id, at) => ({ id, at, ...weigh(byId.get(id) ?? calm('other', 0)) }))
  const ranked = scored.toSorted((a, b) => a.score - b.score || a.at - b.at)
  const value = besideLead(
    shell,
    ranked.map((r) => r.id),
  )
  const before = besideLead(shell, [])
  const moved = ranked.find((r, i) => r.why !== null && r.at > i && value.includes(r.id))
  const same = value.every((id, i) => id === before[i])
  const reason =
    same || !moved
      ? 'The rules order is kept: nothing here outweighs the kind order.'
      : `${moved.id} moves up: ${moved.why ?? ''}.`
  return { value, reason }
}

function orderCases(): OrderCase[] {
  const out: OrderCase[] = []
  for (const [family, howMany] of FAMILIES) {
    for (let i = 0; i < howMany; i += 1) {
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
