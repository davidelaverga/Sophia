// Where something she makes is on the board, in each way it can be (laid.ts, make-ink.ts): on it, no leaf over another but in a book, and no line over
// another on its way to the part that answers it.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { between, type Measure, type Page, type Word } from '../set/ink.ts'
import { stripsAt } from '../set/folding.ts'
import { changedLeaf, leafKey, RESTS, tickedNext, turnsTo, type Doing } from './doing.ts'
import { laidOn, sheetOn, type Rect } from './laid.ts'
import { choices, madeOn } from './make-ink.ts'
import type { Kind, Leaf, Making, Place } from './making.ts'

/** As if every letter were as wide as half its height. */
const measure: Measure = (text, size) => text.length * size * 0.5
const SIZES = [
  { w: 505, h: 208 },
  { w: 640, h: 264 },
  { w: 300, h: 124 },
]
const DESK = { w: 674, h: 279 }

const leaf = (id: string, picture: string | null = null): Leaf => ({ id, label: id, picture, text: null, opens: null })
const OF: Record<Kind, { size: Making['size']; leaves: number }> = {
  page: { size: { w: 1280, h: 800 }, leaves: 1 },
  report: { size: { w: 640, h: 820 }, leaves: 6 },
  prototype: { size: { w: 390, h: 700 }, leaves: 3 },
}
const part = (id: string, on: string, at: Omit<Rect, never>, line: string | null): Place => ({
  id,
  leaf: on,
  label: id,
  ...at,
  line,
})
const WHOLE = { x: 0.06, y: 0.25, w: 0.88, h: 0.55 }
/** Three lines, and the parts that answer them: on a page all over it, else one on each leaf. */
const PLACES: Record<Kind, Place[]> = {
  page: [
    part('a', 'l0', { x: 0.07, y: 0.26, w: 0.44, h: 0.6 }, 'one'),
    part('b', 'l0', { x: 0.55, y: 0.26, w: 0.38, h: 0.3 }, 'two'),
    part('c', 'l0', { x: 0.55, y: 0.75, w: 0.38, h: 0.11 }, 'three'),
  ],
  report: [part('a', 'l1', WHOLE, 'one'), part('b', 'l2', WHOLE, 'two'), part('c', 'l3', WHOLE, 'three')],
  prototype: [part('a', 'l0', WHOLE, 'one'), part('b', 'l1', WHOLE, 'two'), part('c', 'l2', WHOLE, 'three')],
}
const made = (kind: Kind, over: Partial<Making> = {}): Making => ({
  id: 'm',
  kind,
  title: 'Something she makes',
  by: 'Mara',
  lines: [
    { id: 'one', text: 'Pick the dates of it' },
    { id: 'two', text: 'A note for whoever approves it' },
    { id: 'three', text: 'One clear way to send it' },
  ],
  standing: 'making',
  step: 'design',
  began: 0,
  ended: null,
  heard: null,
  reason: null,
  again: { is: 'free' },
  version: null,
  size: OF[kind].size,
  leaves: Array.from({ length: OF[kind].leaves }, (_, i) => leaf(`l${String(i)}`)),
  places: PLACES[kind],
  ways: [],
  reads: [],
  past: [],
  notes: [],
  hands: [],
  simulated: false,
  last: null,
  approved: null,
  may: { approve: true },
  kept: null,
  ...over,
})
const KINDS: readonly Kind[] = ['page', 'report', 'prototype']
const seen = (m: Making, name = 'now'): Making => ({
  ...m,
  standing: 'ready',
  step: 'ready',
  version: 1,
  leaves: m.leaves?.map((l) => ({ ...l, picture: `${name} ${l.id}` })) ?? null,
})
const on = (doing: Partial<Doing> = {}) => ({ now: 1000, doing: { ...RESTS, ...doing }, over: null, others: [] })
const isIn = (a: Rect, b: Rect, by = 0.5) =>
  a.x >= b.x - by && a.y >= b.y - by && a.x + a.w <= b.x + b.w + by && a.y + a.h <= b.y + b.h + by
const touch = (a: Rect, b: Rect) =>
  a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01
const pairs = <T>(all: readonly T[]) => all.flatMap((a, i) => all.slice(i + 1).map((b) => [a, b] as const))

describe('where its leaves are', () => {
  it('is on the sheet, and none is over another while they are made', () => {
    for (const kind of KINDS)
      for (const size of SIZES) {
        const laid = laidOn(made(kind), RESTS, size)
        assert.equal(laid.length, OF[kind].leaves)
        for (const { at } of laid) assert.ok(isIn(at, sheetOn(size)), `${kind} ${String(size.w)}`)
        for (const [a, b] of pairs(laid)) assert.ok(!touch(a.at, b.at), `${kind}: ${a.leaf.id} is over ${b.leaf.id}`)
      }
  })

  it('has two pages of a report open once it is whole, and the rest under those', () => {
    for (const at of [0, 2, 3, 5]) {
      const laid = laidOn(seen(made('report')), { ...RESTS, leaf: at }, DESK)
      const open = laid.filter((l) => l.open)
      assert.deepEqual(
        open.map((l) => l.nth).toSorted((a, b) => a - b),
        [at - (at % 2), at - (at % 2) + 1],
      )
      // Those that are open are the last to be drawn.
      assert.ok(laid.slice(-2).every((l) => l.open))
      for (const { at: is } of laid) assert.ok(isIn(is, sheetOn(DESK)))
    }
  })

  it('has it large and on the board once it is used, the screen one is at before the rest', () => {
    for (const kind of KINDS) {
      const doing = { ...RESTS, is: 'uses' as const, leaf: kind === 'prototype' ? 1 : 0 }
      const open = laidOn(seen(made(kind)), doing, DESK).filter((l) => l.open)
      for (const { at } of open) assert.ok(isIn(at, { x: 0, y: 0, ...DESK }) && at.h > DESK.h * 0.85, kind)
    }
    const walked = laidOn(seen(made('prototype')), { ...RESTS, is: 'uses', leaf: 1 }, DESK)
    assert.deepEqual(
      walked.map((l) => l.open),
      [false, true, false],
    )
    for (const [a, b] of pairs(walked)) assert.ok(!touch(a.at, b.at))
  })
})

const boxOf = ({ text, x, y, size, weight }: Word): Rect => ({
  x,
  y: y - size * 0.72,
  w: measure(text, size, weight),
  h: size * 0.78,
})
/** How long two lines are on each other as they go to their parts, as a part of all the way. */
function onEachOther(was: Page, is: Page): number {
  const steps = 120
  let over = 0
  for (let i = 0; i <= steps; i++) {
    const t = 1 - (1 - i / steps) ** 3.2
    const words = between(was, is, t).words.filter((w) => w.id.startsWith('asked ') && (w.there ?? 1) > 0.25)
    if (pairs(words).some(([a, b]) => a.id.split(' ')[1] !== b.id.split(' ')[1] && touch(boxOf(a), boxOf(b)))) over++
  }
  return over / steps
}

describe('what was asked, on its way to the part that answers it', () => {
  it('is never over another line of it', () => {
    for (const kind of KINDS) {
      const was = madeOn(made(kind, { leaves: null, places: null }), on(), DESK, measure)
      const over = onEachOther(was, madeOn(made(kind), on(), DESK, measure))
      assert.equal(over, 0, `${kind}: ${over.toFixed(3)} of the way`)
    }
  })
})

describe('a prototype whose screens come up one at a time', () => {
  it('keeps the words of those that aren’t there yet', () => {
    const m = made('prototype')
    const leaves = m.leaves?.map((l, i) => (i === 0 ? { ...l, picture: 'now l0' } : l)) ?? null
    const page = madeOn({ ...m, leaves }, on(), DESK, measure)
    const read = m.lines.map(({ id }) => page.words.some((w) => w.id.startsWith(`asked ${id} `)))
    assert.deepEqual(read, [false, true, true])
  })
})

/** The words of a line that are there to be read, one after another. */
const readOf = (page: Page, line: string) =>
  page.words.filter((w) => w.id.startsWith(`asked ${line} `) && (w.there ?? 1) > 0.9).map((w) => w.text)

describe('a line on its way', () => {
  it('has all of its words at every moment, whatever rows it has here and there', () => {
    for (const kind of KINDS) {
      const m = made(kind)
      const was = madeOn({ ...m, leaves: null, places: null }, on(), DESK, measure)
      const is = madeOn(m, on(), DESK, measure)
      const at = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => between(was, is, t))
      const lost = m.lines.flatMap(({ id }) =>
        at.flatMap((page) => readOf(is, id).filter((word) => !readOf(page, id).includes(word))),
      )
      assert.deepEqual(lost, [], kind)
    }
  })
})

describe('what is pressed, from one moment of it to the next', () => {
  it('is never without its words, and no words are left of what is gone', () => {
    const [was, is] = [madeOn(made('page'), on(), DESK, measure), madeOn(seen(made('page')), on(), DESK, measure)]
    for (const t of [0.02, 0.3, 0.7]) {
      const said = between(was, is, t).words.filter((w) => w.id.startsWith('press '))
      assert.deepEqual(
        said.map((w) => [w.text, w.there ?? 1]),
        choices(seen(made('page')), RESTS).map((c) => [c.label, 1]),
      )
    }
  })
})

describe('a tag over it', () => {
  it('has its words from the first', () => {
    const hands = [{ actor: 'lucia', name: 'Lucía', place: 'a' }]
    const [was, is] = [seen(made('page')), { ...seen(made('page')), hands }].map((m) => madeOn(m, on(), DESK, measure))
    assert.ok(was && is)
    // Something else goes meanwhile, so the board is on its way.
    const { words, over = [] } = between(was, { ...is, boxes: [] }, 0.05)
    assert.ok(over.some((b) => b.id === 'hand lucia'))
    assert.equal(words.find((w) => w.id === 'hand lucia')?.there ?? 1, 1)
  })
})

describe('a report that is leafed through', () => {
  const m = seen(made('report'))
  const at = (n: number) => madeOn(m, on({ leaf: n }), DESK, measure)

  it('turns a leaf from the pages that were open to those that are, either way', () => {
    const reads = between(at(0), at(2), 0.4).fold
    assert.deepEqual([reads?.front, reads?.back, reads?.on], ['now l1', 'now l2', true])
    const back = between(at(2), at(0), 0.4).fold
    assert.deepEqual([back?.front, back?.back, back?.on], ['now l2', 'now l1', false])
    assert.equal(between(at(2), at(2), 0.4).fold, undefined)
  })

  it('has the page beside it stay, and what it uncovers there', () => {
    const { pictures = [] } = between(at(0), at(2), 0.4)
    assert.equal(pictures.at(-1)?.of, 'now l0')
    assert.ok(pictures.some((p) => p.of === 'now l3'))
    assert.ok(!pictures.some((p) => p.of === 'now l2'), 'what is on the leaf that goes isn’t there yet')
  })

  it('goes no further than its first and its last pages', () => {
    assert.deepEqual(
      [turnsTo(m, 0), turnsTo(m, 3), turnsTo(m, 5)],
      [
        { back: null, on: 2 },
        { back: 0, on: 4 },
        { back: 2, on: null },
      ],
    )
    const keys = at(0).rows.map((r) => r.key)
    assert.ok(keys.includes(leafKey(2)) && !keys.includes(leafKey(-2)))
  })
})

describe('a leaf of paper on its way over', () => {
  it('lies flat at both ends, and is one piece all the way', () => {
    assert.ok(Math.abs((stripsAt(0).at(-1)?.to ?? 0) - 1) < 1e-6)
    assert.ok(Math.abs((stripsAt(1).at(-1)?.to ?? 0) + 1) < 1e-6)
    for (const t of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const all = stripsAt(t)
      all.slice(1).forEach((strip, i) => assert.equal(strip.x, all[i]?.to))
    }
  })

  it('shows what was read first and what is behind it last', () => {
    assert.ok(stripsAt(0.05).every((s) => s.front))
    assert.ok(stripsAt(0.95).every((s) => !s.front))
  })
})

describe('what is said at its left', () => {
  /** Every way one can stand, with a title of two rows and what takes the most words. */
  const needs = { is: 'needs', what: 'a new spend approval', who: 'Alexandra' } as const
  const ways: readonly Partial<Making>[] = [
    { standing: 'asked', step: 'brief' },
    { standing: 'waiting' },
    { standing: 'making', reads: Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: 'Notes', leaf: null })) },
    { standing: 'making', step: 'check' },
    { standing: 'ready', step: 'ready', version: 2, past: [{ version: 1, leaves: [] }] },
    {
      standing: 'ready',
      step: 'ready',
      version: 2,
      past: [{ version: 1, leaves: [] }],
      may: { approve: false, who: 'Alexandra' },
    },
    { standing: 'failed', reason: 'It ran out of time', again: needs },
    { standing: 'failed', reason: 'It ran out of time' },
    { standing: 'unknown' },
    { standing: 'stopped', reason: 'You stopped it', again: needs },
    { standing: 'replaced' },
  ]
  const board = { x: 0, y: 0, ...DESK }

  it('is on the board, over nothing of the steps or of what is pressed', () => {
    for (const kind of KINDS)
      for (const way of ways) {
        const m = made(kind, { ...way, title: 'Why the new admins get stuck early' })
        const { words, boxes = [], rows } = madeOn(m, { ...on(), now: 754_000 }, DESK, measure)
        const said = words.filter((w) => w.id.startsWith('made ') && w.from === undefined).map(boxOf)
        const acts = choices(m, RESTS).map((c) => c.act)
        const under = [...boxes.filter((b) => b.id.startsWith('step ')), ...rows.filter((r) => acts.includes(r.key))]
        assert.equal(under.length, 4 + acts.length)
        const name = `${kind} ${m.standing}`
        assert.ok(
          [...said, ...under].every((at) => isIn(at, board)),
          name,
        )
        assert.ok(!said.some((word) => under.some((at) => touch(word, at))), name)
      }
  })

  it('has every press on the board while a version before is looked at', () => {
    const past = [{ version: 1, leaves: [] }]
    for (const kind of KINDS) {
      const doing = { ...RESTS, is: 'past' as const, version: 1 }
      const m = { ...seen(made(kind)), version: 2, past }
      const acts = choices(m, doing).map((c) => c.act)
      const rows = madeOn(m, { ...on(), doing }, DESK, measure).rows.filter((r) => acts.includes(r.key))
      assert.equal(rows.length, acts.length)
      for (const row of rows) assert.ok(isIn(row, board), `${kind}: ${row.key}`)
    }
  })
})

describe('approving it', () => {
  const m = seen(made('report'))
  const checks = (ticked: readonly string[], at: number) =>
    madeOn(m, on({ is: 'checks', ticked, leaf: at }), DESK, measure)

  it('has each line at the page that answers it, and goes on to the next as one is ticked', () => {
    const first: Doing = { ...RESTS, is: 'checks', leaf: 1 }
    const then = tickedNext(m, first, 'one')
    assert.deepEqual([then.ticked, then.leaf], [['one'], 2])
    assert.ok(checks([], 1).rows.some((r) => r.key === 'tick:one'))
    assert.ok(!checks([], 1).rows.some((r) => r.key === 'tick:three'))
    assert.deepEqual(tickedNext(m, then, 'one').ticked, [], 'pressed again it isn’t ticked')
  })

  it('can’t be approved before all of what was asked was seen', () => {
    const acts = (ticked: readonly string[]) => choices(m, { ...RESTS, is: 'checks', ticked }).map((c) => c.act)
    assert.deepEqual(acts(['one', 'two']), ['rest'])
    assert.deepEqual(acts(['one', 'two', 'three']), ['approves', 'rest'])
  })

  it('says of a line that no part is marked for it, and has it be ticked too', () => {
    const lost = { ...m, places: m.places?.filter((p) => p.line !== 'two') ?? null }
    const { words, rows } = madeOn(lost, on({ is: 'checks', leaf: 1 }), DESK, measure)
    assert.ok(words.some((w) => w.id === 'pick tick two' && /no part/u.test(w.text)))
    assert.ok(rows.some((r) => r.key === 'tick:two'))
  })
})

describe('who is on another page', () => {
  it('is said beside the arrows that turn it, and never on them', () => {
    const hands = ['one', 'two'].map((actor) => ({ actor, name: 'Alexandra', place: 'c' }))
    for (const at of [0, 4]) {
      const { rows, over = [] } = madeOn({ ...seen(made('report')), hands }, on({ leaf: at }), DESK, measure)
      const tags = over.filter((b) => /^hand \w+$/u.test(b.id))
      const arrows = rows.filter((r) => r.kind === 'line' && r.key.startsWith('leaf:'))
      assert.equal(tags.length, 2)
      assert.ok(arrows.length > 0)
      for (const tag of tags) {
        assert.ok(isIn(tag, { x: 0, y: 0, ...DESK }))
        for (const arrow of arrows) assert.ok(!touch(tag, arrow))
      }
    }
  })
})

describe('its versions', () => {
  const first = seen(made('prototype'), 'was').leaves ?? []
  const now = seen(made('prototype'), 'was')
  const m: Making = {
    ...now,
    version: 2,
    leaves: now.leaves?.map((l, i) => (i === 1 ? { ...l, picture: 'now l1' } : l)) ?? null,
    past: [{ version: 1, leaves: first }],
  }

  it('are each a press away, and one before is seen as it was', () => {
    const keys = madeOn(m, on(), DESK, measure).rows.map((r) => r.key)
    assert.ok(keys.includes('version:1') && keys.includes('version:2'))
    const past = madeOn(m, on({ is: 'past', version: 1 }), DESK, measure)
    assert.ok(past.pictures?.some((p) => p.of === 'was l1') && !past.pictures.some((p) => p.of === 'now l1'))
  })

  it('are compared where one is otherwise, and there alone', () => {
    assert.equal(changedLeaf(m, RESTS), 1)
    const page = madeOn(m, on({ is: 'compares', wipe: 0.5 }), DESK, measure)
    const was = page.pictures?.filter((p) => p.id.startsWith('was ')) ?? []
    const shown = was.filter((p) => (p.upTo ?? 1) > 0 && (p.upTo ?? 1) < 1)
    assert.deepEqual(
      shown.map((p) => p.of),
      ['was l1'],
    )
  })
})
