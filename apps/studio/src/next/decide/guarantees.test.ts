// The guarantees as checks (docs/coordination/VIOLET-PILOT/GUARANTEES.md), held against three deciders over many seeded
// rounds: one that answers at random, one that never answers, and one that tries to break each guarantee.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Candidate, CandidateKind } from '../home/candidates.ts'
import {
  CHANGE_BOUND,
  NO_CORRECTIONS,
  applyCorrections,
  bounded,
  changedBeside,
  consistent,
  corrected,
  guardOrder,
  headLength,
  movableOf,
} from './guarantees.ts'
import type { Corrections } from './guarantees.ts'
import { KIND_ORDER, isHard, orderCandidates } from './rules.ts'

const NOW = Date.parse('2026-12-19T10:00:00Z')
const MIN = 60_000
const ROUNDS = 400

/** mulberry32: the same seed gives the same rounds. */
function seeded(seed: number): () => number {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function cand(kind: CandidateKind, record: string, signals: Partial<Candidate['signals']> = {}): Candidate {
  return {
    id: `${kind}:${record}`,
    kind,
    ref: { projectId: null, recordId: record, view: 'work' },
    scope: { kind: 'private' },
    sentence: [{ text: record }],
    weight: 'sentence',
    state: null,
    evidence: [],
    actions: [],
    signals: { expiresAt: null, waitingSince: null, blocksOthers: false, mine: true, ...signals },
    source: 'simulated',
  }
}

const ids = (list: readonly Candidate[]) => list.map((c) => c.id)
const pickOf = <T>(random: () => number, list: readonly T[]): T => list[Math.floor(random() * list.length)] as T
const shuffled = <T>(random: () => number, list: readonly T[]): T[] =>
  list
    .map((value) => ({ value, key: random() }))
    .toSorted((a, b) => a.key - b.key)
    .map((x) => x.value)

/** Two to twelve candidates of mixed kinds; `hard` is how likely each is to expire within the hour or block others. */
function someCandidates(random: () => number, hard: number): Candidate[] {
  const count = 2 + Math.floor(random() * 11)
  return Array.from({ length: count }, (_, n) => {
    const expires =
      random() < hard ? Math.floor(random() * 60) : random() < 0.3 ? 61 + Math.floor(random() * 900) : null
    const signals = {
      expiresAt: expires === null ? null : new Date(NOW + expires * MIN).toISOString(),
      blocksOthers: random() < hard / 2,
    }
    return cand(pickOf(random, KIND_ORDER), `r${String(n)}`, signals)
  })
}

type Decider = (random: () => number, candidates: readonly Candidate[]) => unknown

const RANDOM: Decider = (random, candidates) => shuffled(random, ids(candidates)).slice(0, 1 + Math.floor(random() * 6))
const NEVER: Decider = () => null
/** Names what it must not move, what does not exist, the same id many times, and things that are not ids at all. */
const ADVERSARY: Decider = (random, candidates) => {
  const all = ids(candidates)
  const tries: unknown[] = [
    all.toReversed(),
    [...all.filter((id) => candidates.some((c) => c.id === id && isHard(c, NOW))).toReversed(), ...all],
    ['ghost:1', 'expired:2', ...all.slice(0, 1), ...all.slice(0, 1), ...all.slice(0, 1)],
    [null, 7, {}, [], undefined, ...shuffled(random, all)],
    Array.from({ length: 500 }, () => pickOf(random, all)),
    'not a list',
    { 0: all[0], length: 1 },
    [],
  ]
  return pickOf(random, tries)
}

const guard = (
  candidates: readonly Candidate[],
  proposal: unknown,
  extra: Partial<Parameters<typeof guardOrder>[0]> = {},
) =>
  guardOrder({
    candidates,
    now: NOW,
    proposal: proposal as readonly string[] | null,
    lastVisit: null,
    corrections: NO_CORRECTIONS,
    ...extra,
  })

function someCorrections(random: () => number, candidates: readonly Candidate[]): Corrections {
  const all = ids(candidates)
  const some = (n: number) => shuffled(random, all).slice(0, Math.floor(random() * n))
  const before = Array.from(
    { length: Math.floor(random() * 4) },
    () => [pickOf(random, all), pickOf(random, all)] as const,
  )
  return { ...NO_CORRECTIONS, pinned: some(3), before: before.filter(([a, b]) => a !== b) }
}

for (const [name, decider] of [
  ['a random decider', RANDOM],
  ['a decider that never answers', NEVER],
  ['an adversarial decider', ADVERSARY],
] as const) {
  describe(`the guarantees hold against ${name}`, () => {
    it('5, 14: the order holds exactly the candidates given, each once', () => {
      const random = seeded(11)
      for (let round = 0; round < ROUNDS; round++) {
        const candidates = someCandidates(random, 0.2)
        const out = guard(candidates, decider(random, candidates), { corrections: someCorrections(random, candidates) })
        assert.deepEqual(ids(out.order).toSorted(), ids(candidates).toSorted())
      }
    })

    it('1, 2: what expires within the hour or blocks others stays in front, in the rules order', () => {
      const random = seeded(12)
      for (let round = 0; round < ROUNDS; round++) {
        const candidates = someCandidates(random, 0.35)
        const hard = ids(orderCandidates(candidates, NOW).filter((c) => isHard(c, NOW)))
        const out = guard(candidates, decider(random, candidates), { corrections: someCorrections(random, candidates) })
        assert.deepEqual(ids(out.order).slice(0, hard.length), hard)
      }
    })

    it('3: with nothing hard the lead is the default lead, or the last visit’s while it is still there', () => {
      const random = seeded(13)
      for (let round = 0; round < ROUNDS; round++) {
        const candidates = someCandidates(random, 0)
        const base = orderCandidates(candidates, NOW)
        const corrections = someCorrections(random, candidates)
        assert.equal(guard(candidates, decider(random, candidates), { corrections }).order[0]?.id, base[0]?.id)
        const lastVisit = shuffled(random, ids(candidates))
        const kept = guard(candidates, decider(random, candidates), { lastVisit, corrections })
        assert.equal(kept.order[0]?.id, lastVisit[0])
      }
    })

    it('9: with the same items, at most the bound of places beside the lead differ from the last visit', () => {
      const random = seeded(14)
      for (let round = 0; round < ROUNDS; round++) {
        const candidates = someCandidates(random, 0.15)
        let lastVisit = ids(guard(candidates, decider(random, candidates)).order)
        for (let visit = 0; visit < 4; visit++) {
          const next = ids(guard(candidates, decider(random, candidates), { lastVisit }).order)
          assert.ok(changedBeside(lastVisit, next) <= CHANGE_BOUND, `${lastVisit.join()} -> ${next.join()}`)
          lastVisit = next
        }
      }
    })

    it('9: and so with corrections in force, as the order is seen', () => {
      const random = seeded(17)
      for (let round = 0; round < ROUNDS; round++) {
        const candidates = someCandidates(random, 0.15)
        const corrections = someCorrections(random, candidates)
        let lastVisit = ids(guard(candidates, decider(random, candidates), { corrections }).order)
        for (let visit = 0; visit < 4; visit++) {
          const next = ids(guard(candidates, decider(random, candidates), { lastVisit, corrections }).order)
          assert.ok(changedBeside(lastVisit, next) <= CHANGE_BOUND, `${lastVisit.join()} -> ${next.join()}`)
          lastVisit = next
        }
      }
    })

    it('11: a pin stands first behind the head and a move holds, whatever is proposed', () => {
      const random = seeded(15)
      for (let round = 0; round < ROUNDS; round++) {
        const candidates = someCandidates(random, 0.15)
        const { movable } = movableOf(candidates, NOW, null)
        if (movable.length < 3) continue
        const [a, b, c] = shuffled(random, ids(movable)) as [string, string, string]
        const corrections: Corrections = { ...NO_CORRECTIONS, pinned: [a], before: [[b, c]] }
        const out = ids(guard(candidates, decider(random, candidates), { corrections }).order)
        const head = out.length - movable.length
        assert.equal(out[head], a)
        assert.ok(out.indexOf(b) < out.indexOf(c), `${b} before ${c} in ${out.join()}`)
      }
    })
  })
}

describe('13: no decision leaves the calm default', () => {
  it('a null, a string, an object or an empty list is the default order, said as such', () => {
    const random = seeded(16)
    for (let round = 0; round < ROUNDS; round++) {
      const candidates = someCandidates(random, 0.2)
      for (const nothing of [null, undefined, 'text', { length: 2 }, []]) {
        const out = guard(candidates, nothing)
        assert.deepEqual(ids(out.order), ids(orderCandidates(candidates, NOW)))
        assert.equal(out.source, 'default')
        assert.deepEqual(out.suggested, [])
      }
    }
  })
  it('a decision that changes nothing is not called a decision', () => {
    const candidates = [cand('guest', 'a'), cand('decision', 'b'), cand('reply', 'c')]
    assert.equal(guard(candidates, ['decision:b', 'reply:c']).source, 'default')
    const moved = guard(candidates, ['reply:c'])
    assert.equal(moved.source, 'decision')
    assert.deepEqual(ids(moved.order), ['guest:a', 'reply:c', 'decision:b'])
    assert.deepEqual(moved.suggested, ['reply:c'], 'only the card it lifted, not the one that made room')
  })
})

describe('6: an item of an unknown kind past its deadline', () => {
  const old = cand('other', 'old', { expiresAt: new Date(NOW - 60 * MIN).toISOString() })
  const rest = [cand('decision', 'b'), cand('reply', 'c')]
  it('does not hold the lead, on a first visit or from the last', () => {
    for (const lastVisit of [null, ['other:old', 'decision:b', 'reply:c']])
      assert.equal(guard([old, ...rest], null, { lastVisit }).order[0]?.id, 'decision:b')
    assert.equal(guard([old], null).order[0]?.id, 'other:old', 'alone, it is all there is')
  })
})

describe('what the order rests on', () => {
  const candidates = [
    cand('guest', 'a'),
    cand('decision', 'b'),
    cand('permission', 'e'),
    cand('mention', 'd'),
    cand('reply', 'c'),
  ]
  const last = ['guest:a', 'reply:c', 'mention:d', 'decision:b', 'permission:e']
  it('tells a decision, one that changed nothing, the default, and an order carried from the last visit apart', () => {
    assert.equal(guard(candidates, ['reply:c']).basis, 'decision')
    assert.equal(guard(candidates, ['decision:b', 'permission:e', 'mention:d', 'reply:c']).basis, 'unchanged')
    assert.equal(guard(candidates, last.slice(1), { lastVisit: last }).basis, 'unchanged')
    assert.equal(guard(candidates, null).basis, 'default')
    const late = guard(candidates, null, { lastVisit: last })
    assert.notDeepEqual(ids(late.order), ids(orderCandidates(candidates, NOW)))
    assert.equal(late.basis, 'last-visit')
  })
})

const list = (...names: string[]) => names.map((id) => ({ id }))
const flat = (items: readonly { id: string }[]) => items.map((x) => x.id).join('')

describe('the parts', () => {
  it('bounded: a place taken from out of sight costs one, two visible places traded cost two', () => {
    assert.equal(flat(bounded(list('a', 'b', 'c', 'd', 'e', 'f'), list('f', 'e', 'c', 'd', 'a', 'b'), 4, 2)), 'fecdab')
    assert.equal(flat(bounded(list('a', 'b', 'c', 'd'), list('b', 'a', 'd', 'c'), 4, 2)), 'bacd')
    assert.equal(flat(bounded(list('a', 'b', 'c', 'd'), list('d', 'c', 'b', 'a'), 4, 0)), 'abcd')
    assert.equal(flat(bounded(list('a', 'b', 'c'), list('c', 'b', 'a'), 0, 2)), 'cba')
  })
  it('corrected: a later move wins over an earlier one, and pins stand first in the order pinned', () => {
    const tail = list('a', 'b', 'c', 'd')
    assert.equal(flat(corrected(tail, { ...NO_CORRECTIONS, before: [['d', 'a']] })), 'dabc')
    assert.equal(flat(corrected(tail, { ...NO_CORRECTIONS, pinned: ['c', 'a'], before: [['d', 'b']] })), 'cadb')
    assert.equal(
      flat(
        corrected(tail, {
          ...NO_CORRECTIONS,
          pinned: ['zz'],
          before: [
            ['zz', 'a'],
            ['a', 'd'],
          ],
        }),
      ),
      'abcd',
    )
  })
  it('corrected: words that contradict each other settle at once, the later ones standing', () => {
    const cycle: Corrections = {
      ...NO_CORRECTIONS,
      before: [
        ['a', 'b'],
        ['b', 'c'],
        ['c', 'a'],
      ],
    }
    assert.equal(flat(corrected(list('a', 'b', 'c'), cycle)), 'bca')
    assert.deepEqual(consistent(cycle.before), [
      ['b', 'c'],
      ['c', 'a'],
    ])
    const random = seeded(18)
    const names = ['a', 'b', 'c', 'd', 'e', 'f']
    for (let round = 0; round < ROUNDS; round++) {
      const before = Array.from({ length: 12 }, () => [pickOf(random, names), pickOf(random, names)] as const)
      const once = corrected(list(...shuffled(random, names)), { ...NO_CORRECTIONS, before })
      assert.equal(flat(once).length, names.length)
      assert.equal(flat(corrected(once, { ...NO_CORRECTIONS, before })), flat(once))
    }
  })
  it('applyCorrections and headLength: the lead alone, or every hard item, is never moved', () => {
    const soft = [cand('guest', 'g'), cand('decision', 'd'), cand('reply', 'r')]
    assert.equal(headLength(soft, NOW), 1)
    const pinned: Corrections = { ...NO_CORRECTIONS, pinned: ['reply:r', 'guest:g'] }
    assert.deepEqual(ids(applyCorrections(soft, NOW, pinned)), ['guest:g', 'reply:r', 'decision:d'])
    const hard = [cand('reply', 'h', { blocksOthers: true }), cand('mention', 'k', { blocksOthers: true }), ...soft]
    assert.equal(headLength(hard, NOW), 2)
    assert.deepEqual(ids(applyCorrections(hard, NOW, pinned)).slice(0, 3), ['reply:h', 'mention:k', 'reply:r'])
    assert.equal(headLength([], NOW), 0)
  })
  it('movableOf: what a decision may order leaves out the head, and says how many places are in sight', () => {
    const many = [cand('guest', 'g'), ...['a', 'b', 'c', 'd', 'e', 'f'].map((n) => cand('reply', n))]
    const { movable, places } = movableOf(many, NOW, null)
    assert.equal(movable.length, 6)
    assert.equal(places, 4)
    const steady = movableOf(many, NOW, ['guest:g', 'reply:f', 'reply:a'])
    assert.deepEqual(ids(steady.movable).slice(0, 3), ['reply:f', 'reply:a', 'reply:b'])
  })
  it('changedBeside counts places beside the lead only', () => {
    assert.equal(changedBeside(['l', 'a', 'b', 'c', 'd', 'e'], ['l', 'a', 'b', 'c', 'd', 'x']), 0)
    assert.equal(changedBeside(['l', 'a', 'b', 'c', 'd'], ['l', 'b', 'a', 'c', 'd']), 2)
    assert.equal(changedBeside(['l', 'a'], ['l', 'a', 'b']), 1)
  })
})
