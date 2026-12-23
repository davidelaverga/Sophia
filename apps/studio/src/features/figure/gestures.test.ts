// What figures do when their person does something, and what is over their heads (gestures.ts, said.ts).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { DiscussionEntry } from '@sophia/contracts'
import { REACTIONS } from '../voice/reactions.ts'
import { AT_REST } from './alive.ts'
import { GESTURE_OF, LASTS, moved, posed, type Gesture } from './gestures.ts'
import { fresh, noteOf, notesAfter, placesOf, readFor, type Head } from './said.ts'

const ALL = Object.keys(LASTS) as Gesture[]
const through = (g: Gesture) => Array.from({ length: 101 }, (_, i) => moved(g, (LASTS[g] * i) / 100))

const greets = (u: number, side: -1 | 1) => posed(AT_REST, moved('hello', LASTS.hello * u), side)

describe('a gesture', () => {
  it('is there for every reaction, and no two do the same', () => {
    assert.equal(new Set(REACTIONS.map((r) => GESTURE_OF[r.emoji])).size, REACTIONS.length)
  })

  it('is seen, begins and ends as one was, and never goes under the table', () => {
    for (const g of ALL) {
      const all = through(g)
      const most = Math.max(...all.map((m) => m.hop + Math.max(...Object.values(m.pose).map(Math.abs), 0)))
      assert.ok(most > 0.02, g)
      assert.ok(
        all.every((m) => m.hop >= 0 && Math.abs(m.stretch) < 0.1),
        g,
      )
      for (const end of [all[0], all[99]])
        for (const [part, by] of Object.entries(end?.pose ?? {}))
          // Where a hand would be says nothing while its arm hangs.
          assert.ok(Math.abs(by) < 0.09 || /^(in|out)[LR]$/.test(part), `${g} ${part}`)
      assert.deepEqual(moved(g, LASTS[g]), { pose: {}, hop: 0, stretch: 0 })
      assert.deepEqual(moved(g, -1), { pose: {}, hop: 0, stretch: 0 })
    }
  })

  it('has a hand up while it says hello, on the side the others see it from, and down again after', () => {
    const [one, other] = [greets(0.5, 1), greets(0.5, -1)]
    assert.ok(Math.max(one.upL, one.upR) > 0.9 && Math.min(one.upL, one.upR) === 0)
    assert.deepEqual([one.upL, one.upR], [other.upR, other.upL])
    assert.ok(Math.max(greets(0.99, 1).upL, greets(0.99, 1).upR) < 0.1)
  })

  it('leaves a face that can be one, whatever it was doing', () => {
    const loud = { ...AT_REST, pitch: 0.12, mouth: 1, blink: 1, brow: 0.02, voice: 1 }
    for (const g of ALL)
      for (const m of through(g)) {
        const { pitch, mouth, blink, brow, voice } = posed(loud, m)
        assert.ok(Math.abs(pitch) <= 0.32 && mouth <= 1 && blink <= 1 && brow <= 0.045 && voice === 1, g)
      }
  })
})

const entry = (id: string, actorId: string, text: string, more: Partial<DiscussionEntry> = {}): DiscussionEntry => ({
  id,
  actorId,
  text,
  intent: 'discuss',
  origin: 'composer',
  sourceId: 's',
  sha256: '0',
  createdAt: '2026-12-22T00:00:00Z',
  ...more,
})

describe('a note over someone’s head', () => {
  it('is only what comes now, written by someone who is here', () => {
    const all = [
      entry('old', 'a', 'Before'),
      entry('new', 'a', 'Now'),
      entry('far', 'z', 'From elsewhere'),
      entry('said', 'a', 'Aloud', { origin: 'voice' }),
    ]
    assert.deepEqual(
      fresh(new Set(['old']), all, new Set(['a', 'b'])).map((e) => e.id),
      ['new'],
    )
  })

  it('knows a question, and one for Sophia', () => {
    assert.equal(noteOf(entry('1', 'a', 'Which one?'), 0).asks, true)
    assert.equal(noteOf(entry('1', 'a', 'This one.'), 0).asks, false)
    assert.equal(noteOf(entry('1', 'a', 'Which?', { intent: 'ask_sophia' }), 0).toSophia, true)
  })

  it('is as long as is read at a glance, for as long as that takes', () => {
    const long = noteOf(entry('1', 'a', 'word '.repeat(80)), 0)
    assert.ok(long.text.length <= 96 && long.text.endsWith('…'))
    assert.ok(readFor('Hi') < readFor(long.text) && readFor(long.text) <= 8000)
  })

  it('is one for each person: their last', () => {
    const [first, last, other] = [entry('1', 'a', 'One'), entry('2', 'a', 'Two'), entry('3', 'b', 'Three')].map((e) =>
      noteOf(e, 0),
    )
    assert.ok(first && last && other)
    assert.deepEqual(
      notesAfter([first, other], [last]).map((n) => n.id),
      ['2', '3'],
    )
  })

  it('hides nobody’s face, nor another note, and stays on the stage', () => {
    const heads = new Map<string, Head>([
      ['a', { x: 60, top: 380, wide: 95 }],
      ['b', { x: 190, top: 350, wide: 90 }],
      ['c', { x: 300, top: 340, wide: 85 }],
      ['d', { x: 370, top: 420, wide: 95 }],
    ])
    const by = [...heads.keys()].map((b) => ({ by: b }))
    const places = placesOf(heads, by, 390)
    const boxes = by.map(({ by: b }) => {
      const [h, p] = [heads.get(b), places.get(b)]
      assert.ok(h && p)
      const [x, foot] = [h.x + p.aside, h.top - p.up]
      return { left: x - 104, right: x + 104, top: foot - 56, foot }
    })
    for (const [i, n] of boxes.entries()) {
      assert.ok(n.left >= 0 && n.right <= 390)
      for (const h of heads.values())
        assert.ok(h.x + h.wide / 2 <= n.left || h.x - h.wide / 2 >= n.right || n.foot <= h.top)
      for (const m of boxes.slice(i + 1))
        assert.ok(m.right <= n.left || m.left >= n.right || m.foot <= n.top || m.top >= n.foot)
    }
  })
})
