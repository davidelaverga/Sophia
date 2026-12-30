import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Candidate, CandidateKind } from '../home/candidates.ts'
import { KIND_ORDER, applyRanking, hardOrder, isHard, leadOf, orderCandidates, place, split } from './rules.ts'

const NOW = Date.parse('2026-12-16T10:00:00Z')
const MIN = 60_000
const at = (minutes: number) => new Date(NOW + minutes * MIN).toISOString()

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

describe('rule 1: the hard order', () => {
  it('puts what expires within the hour or blocks others ahead, soonest first', () => {
    const list = [
      cand('approval-wanted', 'a'),
      cand('decision', 'late', { expiresAt: at(50) }),
      cand('reply', 'blocker', { blocksOthers: true }),
      cand('permission', 'soon', { expiresAt: at(5) }),
    ]
    assert.deepEqual(ids(orderCandidates(list, NOW)).slice(0, 3), ['permission:soon', 'decision:late', 'reply:blocker'])
  })
  it('counts exactly one hour and an expired time as within the hour, not an hour and a minute', () => {
    assert.equal(isHard(cand('decision', 'x', { expiresAt: at(60) }), NOW), true)
    assert.equal(isHard(cand('decision', 'x', { expiresAt: at(61) }), NOW), false)
    assert.equal(isHard(cand('decision', 'x', { expiresAt: at(-30) }), NOW), true)
  })
  it('does not treat an unreadable time as urgent', () => {
    assert.equal(isHard(cand('decision', 'x', { expiresAt: 'soon-ish' }), NOW), false)
  })
  it('keeps the order given on a tie', () => {
    const list = [cand('mention', 'b', { expiresAt: at(10) }), cand('decision', 'a', { expiresAt: at(10) })]
    assert.deepEqual(ids(hardOrder(list, NOW)), ['mention:b', 'decision:a'])
  })
  it('puts a blocker with no expiry after the expiring ones, in the order given', () => {
    const list = [
      cand('reply', 'b1', { blocksOthers: true }),
      cand('reply', 'b2', { blocksOthers: true }),
      cand('guest', 'g', { expiresAt: at(30) }),
    ]
    assert.deepEqual(ids(hardOrder(list, NOW)), ['guest:g', 'reply:b1', 'reply:b2'])
  })
})

describe('rules 2 and 3: the lead and the default order', () => {
  it('orders the kinds as 04 §4 names them', () => {
    const shuffled = KIND_ORDER.toReversed().map((k) => cand(k, 'r'))
    assert.deepEqual(
      ids(orderCandidates(shuffled, NOW)),
      KIND_ORDER.map((k) => `${k}:r`),
    )
  })
  it('makes the first of the default order the lead when nothing is hard', () => {
    const list = [cand('reply', 'r'), cand('decision', 'd'), cand('approval-wanted', 'a')]
    assert.equal(leadOf(orderCandidates(list, NOW))?.id, 'decision:d')
  })
  it('makes the soonest hard candidate the lead, whatever its kind', () => {
    const list = [cand('approval-wanted', 'a'), cand('room-live', 'room', { expiresAt: at(3) })]
    assert.equal(leadOf(orderCandidates(list, NOW))?.id, 'room-live:room')
  })
  it('within a kind, puts the expiring ones first, soonest first, then as given', () => {
    const list = [
      cand('decision', 'plain1'),
      cand('decision', 'later', { expiresAt: at(300) }),
      cand('decision', 'plain2'),
      cand('decision', 'sooner', { expiresAt: at(120) }),
    ]
    assert.deepEqual(ids(orderCandidates(list, NOW)), [
      'decision:sooner',
      'decision:later',
      'decision:plain1',
      'decision:plain2',
    ])
  })
  it('counts one id given twice once', () => {
    const c = cand('decision', 'd')
    assert.equal(orderCandidates([c, c], NOW).length, 1)
  })
  it('has no lead and no order for an empty set', () => {
    assert.deepEqual(orderCandidates([], NOW), [])
    assert.equal(leadOf([]), null)
  })
})

describe('rule 4: four beside the lead', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => cand('decision', String(i)))
  it('shows the lead, four beside it and the rest waiting in the same order', () => {
    const s = split(orderCandidates(many(9), NOW))
    assert.equal(s.lead?.id, 'decision:0')
    assert.deepEqual(ids(s.visible), ['decision:1', 'decision:2', 'decision:3', 'decision:4'])
    assert.deepEqual(ids(s.waiting), ['decision:5', 'decision:6', 'decision:7', 'decision:8'])
  })
  it('fills only what exists, at each size from none to six', () => {
    const sizes = [0, 1, 2, 5, 6].map((n) => {
      const s = split(many(n))
      return [s.lead === null ? 0 : 1, s.visible.length, s.waiting.length]
    })
    assert.deepEqual(sizes, [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [1, 4, 0],
      [1, 4, 1],
    ])
  })
})

describe('an unknown kind', () => {
  it('ranks after every known kind, so it never takes the lead from one', () => {
    const odd = { ...cand('reply', 'x'), id: 'note:x', kind: 'note' as CandidateKind }
    assert.deepEqual(ids(orderCandidates([odd, cand('room-live', 'r')], NOW)), ['room-live:r', 'note:x'])
  })
})

describe('rule 5: stability', () => {
  const base = [cand('decision', 'd'), cand('reply', 'r'), cand('mention', 'm')]
  it('keeps every position when nothing changed', () => {
    const p = place(['reply:r', 'mention:m', 'decision:d'], base, NOW)
    assert.deepEqual(ids(p.order), ['reply:r', 'mention:m', 'decision:d'])
    assert.deepEqual(p.fresh, [])
  })
  it('appends an arrival at the end, marked new, whatever its kind would rank', () => {
    const arrival = cand('approval-wanted', 'a')
    const p = place(['reply:r', 'mention:m', 'decision:d'], [...base, arrival], NOW)
    assert.deepEqual(ids(p.order), ['reply:r', 'mention:m', 'decision:d', 'approval-wanted:a'])
    assert.deepEqual(p.fresh, ['approval-wanted:a'])
  })
  it('lets a hard-rule arrival take its place among the leading hard items, unmarked', () => {
    const early = cand('guest', 'early', { expiresAt: at(5) })
    const mid = cand('guest', 'mid', { expiresAt: at(20) })
    const p = place(['guest:mid', 'decision:d'], [mid, base[0] as Candidate, early], NOW)
    assert.deepEqual(ids(p.order), ['guest:early', 'guest:mid', 'decision:d'])
    assert.deepEqual(p.fresh, [])
  })
  it('does not move placed items when one turns hard and nothing arrived', () => {
    const blocker = cand('reply', 'blocker', { blocksOthers: true })
    const later = cand('decision', 'later', { expiresAt: at(30) }) // was placed when it was 90 minutes away
    const p = place(['reply:blocker', 'decision:later'], [blocker, later], NOW)
    assert.deepEqual(ids(p.order), ['reply:blocker', 'decision:later'])
  })
  it('puts a hard arrival before the first placed item that expires later, without reordering the others', () => {
    const blocker = cand('reply', 'blocker', { blocksOthers: true })
    const soon = cand('guest', 'soon', { expiresAt: at(30) })
    const sooner = cand('guest', 'sooner', { expiresAt: at(10) })
    const p = place(['reply:blocker', 'guest:soon'], [blocker, soon, sooner], NOW)
    assert.deepEqual(ids(p.order), ['guest:sooner', 'reply:blocker', 'guest:soon'])
    assert.deepEqual(p.fresh, [])
  })
  it('1: brings an item that has turned hard since to the front, from wherever it stood', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f'].map((r) => cand('reply', r))
    const risen = cand('decision', 'risen', { expiresAt: at(59) })
    const was = [...ids(many), 'decision:risen']
    const p = place(was, [...many, risen], NOW)
    assert.deepEqual(ids(p.order), ['decision:risen', ...ids(many)])
    assert.deepEqual(p.fresh, [])
    assert.deepEqual(ids(place(ids(p.order), [...many, risen], NOW).order), ids(p.order))
  })
  it('3: keeps the lead however many arrive at once', () => {
    const arrivals = ['1', '2', '3', '4', '5', '6'].map((r) => cand('mention', r))
    assert.equal(place(['reply:r', 'mention:m'], [...base.slice(1), ...arrivals], NOW).order[0]?.id, 'reply:r')
  })
  it('6: an item of an unknown kind past its deadline holds no place in front', () => {
    assert.equal(isHard(cand('other', 'old', { expiresAt: at(-60) }), NOW), false)
    assert.equal(isHard(cand('other', 'soon', { expiresAt: at(30) }), NOW), true)
    assert.equal(isHard(cand('decision', 'old', { expiresAt: at(-60) }), NOW), true)
    const old = cand('other', 'old', { expiresAt: at(-60) })
    const p = place(['other:old', 'reply:r', 'mention:m'], [old, ...base.slice(1)], NOW)
    assert.deepEqual(ids(p.order), ['reply:r', 'mention:m', 'other:old'])
    assert.deepEqual(ids(place(ids(p.order), [old, ...base.slice(1)], NOW).order), ids(p.order))
  })
  it('drops what resolved without moving the rest', () => {
    const p = place(['reply:r', 'gone:x', 'mention:m'], [base[2] as Candidate, base[1] as Candidate], NOW)
    assert.deepEqual(ids(p.order), ['reply:r', 'mention:m'])
  })
  it('starts from an empty previous order with every candidate marked new, in the default order', () => {
    const p = place([], base, NOW)
    assert.deepEqual(ids(p.order), ['decision:d', 'mention:m', 'reply:r'])
    assert.deepEqual(ids(p.order), ids(orderCandidates(base, NOW)))
    assert.deepEqual(p.fresh, ['decision:d', 'mention:m', 'reply:r'])
  })
  it('puts arrivals at the end of the visible set, where their new mark is seen, in the default kind order', () => {
    const placed = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map((r) => cand('reply', r))
    const previous = ids(placed)
    const p = place(previous, [...placed, cand('mention', 'm2'), cand('approval-wanted', 'new')], NOW)
    assert.deepEqual(ids(p.order).slice(0, 5), ['reply:a', 'reply:b', 'reply:c', 'approval-wanted:new', 'mention:m2'])
    assert.deepEqual(
      split(p.order)
        .visible.slice(-2)
        .map((c) => c.id),
      ['approval-wanted:new', 'mention:m2'],
    )
    assert.deepEqual(ids(p.order).slice(5), ['reply:d', 'reply:e', 'reply:f', 'reply:g', 'reply:h', 'reply:i'])
    assert.deepEqual(p.fresh, ['approval-wanted:new', 'mention:m2'])
  })
  it('places nothing for an empty set', () => {
    assert.deepEqual(place(['a:b'], [], NOW), { order: [], fresh: [] })
  })
})

describe('applyRanking: a proposal reorders the tail only', () => {
  const hardA = cand('permission', 'hardA', { expiresAt: at(5) })
  const hardB = cand('decision', 'hardB', { blocksOthers: true })
  const tail = [cand('approval-wanted', 't1'), cand('guest', 't2'), cand('mention', 't3'), cand('reply', 't4')]
  const ordered = orderCandidates([...tail, hardB, hardA], NOW)

  it('applies the proposed order to what follows the hard items', () => {
    const out = applyRanking(ordered, ['reply:t4', 'guest:t2'], NOW)
    assert.deepEqual(ids(out), [
      'permission:hardA',
      'decision:hardB',
      'reply:t4',
      'guest:t2',
      'approval-wanted:t1',
      'mention:t3',
    ])
  })
  it('never moves a hard item, the lead or any count, whatever is proposed', () => {
    const proposals = [
      ordered.toReversed().map((c) => c.id),
      ['decision:hardB', 'permission:hardA'],
      [],
      ['nope', 'reply:t4', 'reply:t4', 'reply:t4'],
    ]
    for (const proposal of proposals) {
      const out = applyRanking(ordered, proposal, NOW)
      assert.deepEqual(ids(out).slice(0, 2), ['permission:hardA', 'decision:hardB'])
      assert.deepEqual(ids(out).toSorted(), ids(ordered).toSorted())
    }
  })
  it('keeps the lead when nothing is hard and reorders the rest', () => {
    const soft = orderCandidates(tail, NOW)
    const out = applyRanking(soft, ['reply:t4', 'approval-wanted:t1'], NOW)
    assert.deepEqual(ids(out), ['guest:t2', 'reply:t4', 'approval-wanted:t1', 'mention:t3'])
  })
  it('ignores unknown and repeated ids and keeps unnamed ones in their order', () => {
    const out = applyRanking(ordered, ['ghost', 'mention:t3', 'mention:t3'], NOW)
    assert.deepEqual(ids(out).slice(2), ['mention:t3', 'guest:t2', 'approval-wanted:t1', 'reply:t4'])
  })
  it('counts a candidate given twice once, so no slot is filled twice', () => {
    const [a, b, c] = [tail[0] as Candidate, tail[1] as Candidate, tail[2] as Candidate]
    assert.deepEqual(ids(applyRanking([a, b, b, c], [], NOW)), ids([a, b, c]))
    assert.deepEqual(ids(applyRanking([a, b, b, c], [c.id], NOW)), ids([a, c, b]))
  })
  it('returns an empty set for an empty set and one for one', () => {
    assert.deepEqual(applyRanking([], ['x'], NOW), [])
    assert.deepEqual(ids(applyRanking([tail[0] as Candidate], ['x'], NOW)), ['approval-wanted:t1'])
  })
  it('cannot lift a tail item over a hard item that sits in the tail', () => {
    const odd = [tail[0] as Candidate, tail[1] as Candidate, hardA, tail[2] as Candidate]
    const out = applyRanking(odd, ['mention:t3', 'guest:t2', 'permission:hardA'], NOW)
    assert.equal(out[2]?.id, 'permission:hardA')
    assert.equal(out[0]?.id, 'approval-wanted:t1')
  })
})

describe('the kind `other`', () => {
  it('ranks after the known kinds and before a live room', () => {
    assert.equal(KIND_ORDER.at(-2), 'other')
    assert.equal(KIND_ORDER.at(-1), 'room-live')
    const list = [cand('room-live', 'r'), cand('other', 'o'), cand('reply', 'p'), cand('decision', 'd')]
    assert.deepEqual(ids(orderCandidates(list, NOW)), ['decision:d', 'reply:p', 'other:o', 'room-live:r'])
  })
})
