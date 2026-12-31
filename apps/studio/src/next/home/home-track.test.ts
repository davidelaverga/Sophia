import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { advance } from './home-track.ts'
import { FIVE, NOW, need, project } from './test-support.ts'
import { toCandidates } from './to-candidates.ts'

const input = (needs = FIVE, now = NOW) => ({
  candidates: toCandidates(needs, [project()], now, 'simulated').candidates,
  dropped: 0,
  now,
  letGo: new Set<string>(),
})
const ids = (v: ReturnType<typeof advance>['view']) => [
  v.lead?.id,
  ...v.beside.map((c) => c.id),
  ...v.waiting.map((c) => c.id),
]

describe('what Home keeps between reads', () => {
  const dataA = [FIVE, []]
  const first = advance(null, dataA, input())

  it('on load nothing is new', () => {
    assert.deepEqual(first.view.fresh, [])
    assert.deepEqual(first.track.order, first.view.order)
  })

  it('a new read keeps each placed card where it was and marks an arrival new at the end of the visible set', () => {
    const arrival = need({
      id: 'mention:m9',
      kind: 'mention',
      title: 'Late news',
      ref: { kind: 'contribution', id: 'm9', within: null, resourceId: null },
    })
    const read2 = [...FIVE, arrival]
    const next = advance(first.track, [read2, []], input(read2))
    assert.deepEqual(next.view.fresh, ['mention:mention:m9'])
    for (const id of first.view.order.slice(0, 3))
      assert.equal(next.view.order.indexOf(id), first.view.order.indexOf(id))
    assert.ok(next.view.order.includes('mention:mention:m9'))
  })

  it('the mark stays through a clock tick and a press on the same read, and goes with the next read', () => {
    const arrival = need({
      id: 'mention:m9',
      kind: 'mention',
      title: 'Late news',
      ref: { kind: 'contribution', id: 'm9', within: null, resourceId: null },
    })
    const read2 = [...FIVE, arrival]
    const noProjects: never[] = []
    const next = advance(first.track, [read2, noProjects], input(read2))
    const ticked = advance(next.track, [read2, noProjects], input(read2, NOW + 60_000))
    assert.deepEqual(ticked.view.fresh, ['mention:mention:m9'])
    assert.equal(ticked.track.fresh, next.track.fresh)
    const read3 = [read2.slice(), []]
    const again = advance(ticked.track, read3, input(read2, NOW + 80_000))
    assert.deepEqual(again.view.fresh, [])
  })

  it('returns the same memory when nothing in it changed, so a render cannot loop', () => {
    const again = advance(first.track, dataA, input())
    assert.equal(again.track, first.track)
    assert.deepEqual(ids(again.view), ids(first.view))
  })

  it('an item that passes its deadline while Home is open moves out of the main focus on the next tick', () => {
    const decision = FIVE.find((n) => n.kind === 'decision')
    assert.ok(decision?.expiresAt)
    const at = Date.parse(decision.expiresAt)
    const before = advance(null, dataA, input(FIVE, at - 1000))
    assert.ok([before.view.lead, ...before.view.beside].some((c) => c?.kind === 'decision'))
    const after = advance(before.track, dataA, input(FIVE, at + 60_000))
    assert.ok(![after.view.lead, ...after.view.beside].some((c) => c?.kind === 'decision'))
    assert.ok(after.view.waiting.some((c) => c.kind === 'decision'))
  })
})
