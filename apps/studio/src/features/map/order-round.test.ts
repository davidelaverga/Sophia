// The map on the table (order-round.ts), clear of it (order-clear.ts), and what joins a goal to whoever has it (threads.ts).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Chart, Spot } from './map-layout.ts'
import type { Hand, Island, Standing, TaskPiece } from './map-model.ts'
import { arranged } from './arrange.ts'
import type { Asked, AtTable } from './order.ts'
import { ACROSS } from './order-round.ts'
import { TABLE } from './set/place.ts'
import { litBy, threadsOf } from './threads.ts'

const METRE = 250
const person = (id: string | null, name = id ?? 'Someone'): Hand => ({ kind: 'person', id, name })
const SOPHIA: Hand = { kind: 'sophia', id: null, name: 'Sophia' }

const task = (id: string, standing: Standing, by: Hand | null = null): TaskPiece => ({
  kind: 'task',
  key: `task:${id}`,
  id,
  title: id,
  standing,
  note: '',
  state: '',
  doer: by?.name ?? null,
  by,
  asks: standing === 'yours' ? 'Shall we?' : null,
  decisionId: null,
  waits: null,
  said: null,
})
const goal = (id: string, tasks: readonly TaskPiece[]): Island => ({
  id,
  goal: { id } as unknown as NonNullable<Island['goal']>,
  title: id,
  outcome: null,
  done: tasks.filter((t) => t.standing === 'done').length,
  total: tasks.length,
  tasks,
  results: [],
})
const at = (id: string, side: -1 | 1, seat: number, figure = true): AtTable => ({ id, name: id, side, seat, figure })

const ASKED: Asked = { open: null, narrow: false, changed: new Map(), lines: [], year: 2026, room: true }
const map = (all: readonly Island[], more: Partial<Asked> = {}) => arranged('map', all, { ...ASKED, ...more })
const spotOf = (chart: Chart, id: string): Spot => {
  const spot = chart.lands.flatMap((l) => l.spots).find((s) => s.piece.key === `task:${id}`)
  assert.ok(spot, id)
  return spot
}
const meet = (a: Spot, b: Spot) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2

const TEAM = Array.from({ length: 8 }, (_, i) => at(`p${String(i)}`, i % 2 ? 1 : -1, Math.floor(i / 2)))
const FULL = Array.from({ length: ACROSS }, (_, i) =>
  goal(`g${String(i)}`, [
    task(`done${String(i)}`, 'done', SOPHIA),
    task(`doing${String(i)}`, 'moving', person(`p${String(i)}`)),
    task(`hers${String(i)}`, i < 2 ? 'waiting' : 'planned', SOPHIA),
    task(`yours${String(i)}`, i < 5 ? 'yours' : 'planned'),
  ]),
)

describe('the map on the table', () => {
  it('has what someone has before them, on their own side, and what waits on this person on theirs', () => {
    const chart = map(
      [goal('g', [task('a', 'moving', person('ana')), task('b', 'moving', person('leo')), task('c', 'yours')])],
      {
        seats: [at('ana', -1, 1), at('leo', 1, 2)],
      },
    )
    assert.ok(spotOf(chart, 'a').x < 0 && spotOf(chart, 'b').x > 0)
    assert.ok(spotOf(chart, 'c').y > METRE * 0.8, 'nearest to the person')
    assert.deepEqual(
      chart.holds?.map((h) => [h.name, h.seated]),
      [
        ['ana', true],
        ['leo', true],
        ['For you', false],
      ],
    )
  })

  it('gives who isn’t here a chair that is free, and doesn’t say they came', () => {
    const chart = map([goal('g', [task('a', 'moving', person('ana')), task('z', 'moving', person('far', 'Rafa'))])], {
      seats: [at('ana', -1, 0)],
    })
    const [a, z] = [spotOf(chart, 'a'), spotOf(chart, 'z')]
    assert.ok(!meet(a, z))
    assert.deepEqual(chart.holds?.find((h) => h.name === 'Rafa')?.seated, false)
  })

  it('leaves at its goal what nobody has, what isn’t begun and what is done', () => {
    const chart = map([
      goal('g', [task('a', 'done', person('ana')), task('b', 'planned', person('ana')), task('c', 'moving')]),
    ])
    for (const id of ['a', 'b', 'c']) assert.equal(spotOf(chart, id).away, undefined, id)
    assert.equal(chart.holds?.length, 0)
  })

  it('has every piece on the wood and no card on another, with the table full', () => {
    const chart = map(FULL, { seats: TEAM })
    const all = chart.lands.flatMap((l) => l.spots)
    assert.equal(all.length, FULL.length * 4, 'none is left out')
    const cards = all.filter((s) => s.away && !s.piled)
    for (const s of cards) {
      const far = Math.max(
        ...[-1, 1].flatMap((i) => [-1, 1].map((j) => Math.hypot(s.x + (i * s.w) / 2, s.y + (j * s.h) / 2))),
      )
      assert.ok(far <= TABLE.r * METRE, `${s.piece.key} ${String(far)}`)
      for (const other of all.filter((o) => o !== s && !o.piled))
        assert.ok(!meet(s, other), `${s.piece.key} ${other.piece.key}`)
      for (const l of chart.lands) {
        const { left, right, top, bottom } = l.box
        const over = s.x + s.w / 2 > left && s.x - s.w / 2 < right && s.y + s.h / 2 > top && s.y - s.h / 2 < bottom
        assert.ok(!over, `${s.piece.key} over ${l.island.id}`)
      }
    }
  })

  it('says how many more there are under a card', () => {
    const chart = map([
      goal(
        'g',
        ['a', 'b', 'c'].map((id) => task(id, 'moving', person('ana'))),
      ),
    ])
    assert.match(spotOf(chart, 'a').says ?? '', /^2 more under it/)
    assert.ok(spotOf(chart, 'b').piled && spotOf(chart, 'c').piled)
  })
})

describe('the threads of the map', () => {
  const chart = map(FULL, { seats: TEAM })
  const now = {
    land: null,
    chosen: null,
    pointed: null,
    found: null,
    read: new Set<string>(),
    making: null,
    low: new Set<string>(),
  }
  const drawn = (aimed: Partial<Parameters<typeof threadsOf>[1]>) =>
    threadsOf(chart, { land: null, pointed: null, who: null, ...aimed }, now)
      .filter((a) => a.drawn)
      .map((a) => a.id)

  it('are none at rest, and only those of what is pointed at', () => {
    assert.deepEqual(drawn({}), [])
    assert.deepEqual(drawn({ land: 'g0' }), ['out:task:doing0', 'out:task:hers0', 'out:task:yours0'])
    assert.deepEqual(drawn({ who: 'p3' }), ['out:task:doing3'])
    assert.deepEqual(drawn({ pointed: 'task:yours1' }), ['out:task:yours1'])
  })

  it('leave lit what a person has and the goal it is for', () => {
    const lit = litBy(chart, { land: null, pointed: null, who: 'p3' })
    assert.ok(lit?.has('task:doing3') && lit.has('task:done3') && !lit.has('task:doing2') && !lit.has('task:yours3x'))
  })
})

describe('the map with the room open', () => {
  const clear = (all: readonly Island[]) => map(all, { room: false, clear: true })

  it('has each goal on a line of its own, from what is done to what is left', () => {
    const chart = clear(FULL)
    for (const { spots, box } of chart.lands) {
      assert.ok(spots.every((s) => s.y > box.top - 1 && s.y < box.bottom + 1))
      const order = spots.filter((s) => !s.piled).map((s) => s.piece.standing)
      assert.equal(order[0], 'done')
    }
    assert.ok(chart.lands.every((l, i) => i === 0 || l.box.top >= (chart.lands[i - 1]?.box.bottom ?? 0)))
    assert.equal(chart.lies, undefined)
  })

  it('keeps every task of a long goal, those that don’t fit under the others', () => {
    const many = Array.from({ length: 14 }, (_, i) =>
      task(`t${String(i)}`, i < 6 ? 'done' : i < 9 ? 'moving' : 'planned'),
    )
    const [land] = clear([goal('g', many)]).lands
    assert.equal(land?.spots.length, 14)
    const read = land.spots.filter((s) => !s.piled)
    assert.equal(read.length, 5)
    assert.match(read[0]?.says ?? '', /^5 more under it/)
  })
})
