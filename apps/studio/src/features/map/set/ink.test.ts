// Where what is written on the board goes (ink.ts): on it, nothing over anything else, and what doesn't fit is said to be more.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { between, lined, moves, pageOf, type Measure, type Page, type Word, type Written } from './ink.ts'
import type { Known } from './knows.ts'
import { BOARD } from './place.ts'
import { onPage, rowAt } from './pressing.ts'

/** As if every letter were as wide as half its height. */
const measure: Measure = (text, size) => text.length * size * 0.5
const SIZE = { w: 505, h: 208 }
const SAID = { text: 'The floor is open', note: null, session: null, soon: null }
const QUIET: Written = {
  said: SAID,
  head: null,
  news: null,
  asked: [],
  knows: [],
  coming: [],
  asking: null,
  over: null,
}
const knows = (n: number): Known[] =>
  Array.from({ length: n }, (_, i) => ({
    key: String(i),
    text: `Check the translations with a local team before the second region opens ${String(i)}`,
    says: i === 0 ? 'Waits on you' : 'Lucía',
    why: i === 0 ? 'yours' : 'moving',
    about: false,
    taskId: String(i),
    artifactId: null,
    decisionId: null,
  }))
const ASKING = {
  question: 'Should the checklist go to a new admin by itself, or wait for the old one to pass it on?',
  choices: [
    { key: 'send', label: 'Send it by itself' },
    { key: 'wait', label: 'Wait for the old admin' },
  ],
  chosen: null,
  says: '',
}
const asked = (id: string, text: string) => ({ id, text, who: 'Inés', by: 'ines', toSophia: false })

const boxOf = ({ text, x, y, size, weight, from }: Word) => {
  const w = measure(text, size, weight)
  const left = from === 'middle' ? x - w / 2 : from === 'end' ? x - w : x
  return { left, right: left + w, top: y - size * 0.8, bottom: y + size * 0.15 }
}
const isWhole = (written: Written) => {
  const { words } = pageOf(written, SIZE, measure)
  const boxes = words.map(boxOf)
  boxes.forEach((a, i) => {
    assert.ok(a.left >= 0 && a.right <= SIZE.w + 0.5 && a.top >= 0 && a.bottom <= SIZE.h, words[i]?.text)
    for (const b of boxes.slice(i + 1))
      assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, words[i]?.text)
  })
  return words
}

describe('what is written on the board', () => {
  it('is on it, and none of it over the rest', () => {
    isWhole(QUIET)
    isWhole({ ...QUIET, said: { ...SAID, note: 'Working on 1 task in the background', session: 'Weekly, 10:00' } })
    isWhole({ ...QUIET, head: '2 things wait on you', knows: knows(3) })
    isWhole({
      ...QUIET,
      said: { ...SAID, soon: 'Weekly review starts in 37 min' },
      news: '12 new since you were here',
      knows: knows(3),
    })
    isWhole({ ...QUIET, asking: ASKING })
    isWhole({
      ...QUIET,
      asked: [asked('a', 'Which region has the most new teams this month?')],
      knows: knows(2),
    })
  })

  it('says when they meet next, and leaves the name out where both don’t fit', () => {
    const said = {
      ...SAID,
      soon: 'Review of the launch with everyone in it starts in 37 min',
      when: 'Starts in 37 min',
    }
    const corner = (size: typeof SIZE) =>
      pageOf({ ...QUIET, said, knows: knows(1) }, size, measure).words.find((w) => w.id.startsWith('soon'))?.text
    assert.equal(corner({ ...SIZE, w: 1400 }), said.soon)
    assert.equal(corner({ ...SIZE, w: 460 }), said.when)
  })

  it('leaves the middle of its head to the lens bar', () => {
    const words = isWhole({
      ...QUIET,
      said: { ...SAID, text: 'Alexandra has the floor but isn’t here' },
      knows: knows(2),
    })
    for (const word of words.filter((w) => w.y < 60)) assert.ok(boxOf(word).right <= SIZE.w / 2 - 70)
  })

  it('has a line kept for a question that is on its way, with nothing in it', () => {
    const { words } = pageOf({ ...QUIET, asked: [asked('a', 'And now?')], coming: ['a'] }, SIZE, measure)
    const line = words.find((w) => w.of === 'a')
    assert.ok(line?.comes)
  })
})

const yOf = (page: Page, id: string) => page.words.find((w) => w.id === id)?.y ?? 0

/** With room for each of three lines, whichever is first and takes two. */
const ROOMY = { w: 505, h: 260 }
describe('the board from one page to the next', () => {
  const one = pageOf({ ...QUIET, knows: knows(3) }, ROOMY, measure)
  const other = pageOf({ ...QUIET, knows: knows(3).toReversed() }, ROOMY, measure)

  it('takes a line that stays to its new place', () => {
    const half = yOf(between(one, other, 0.5), '0 text')
    assert.ok(half > yOf(one, '0 text') && half < yOf(other, '0 text'))
    assert.deepEqual(
      between(one, other, 1).words.map((w) => w.y),
      other.words.map((w) => w.y),
    )
  })

  it('has what goes gone before what comes is there', () => {
    const quiet = pageOf(QUIET, ROOMY, measure)
    const early = between(one, quiet, 0.1).words
    assert.ok(early.some((w) => w.id === '0 text' && (w.there ?? 1) < 1))
    assert.ok(!between(one, quiet, 0.6).words.some((w) => w.id === '0 text'))
  })

  it('doesn’t go anywhere for what is only pointed at', () => {
    assert.equal(moves(one, pageOf({ ...QUIET, knows: knows(3), over: '1' }, ROOMY, measure)), false)
    assert.equal(moves(one, other), true)
  })
})

const eye = (x: number, z: number) => ({ from: [0, 0, 2.03] as const, way: [x, BOARD.y, z] as const })

describe('what of the board is pressed', () => {
  it('is the line under the way from the eye', () => {
    const page = pageOf({ ...QUIET, knows: knows(3) }, SIZE, measure)
    const middle = onPage(eye(0, 0), SIZE)
    assert.deepEqual(middle && [middle.x, middle.y], [SIZE.w / 2, SIZE.h / 2])
    const second = page.rows[1]
    assert.ok(second)
    assert.equal(rowAt(page.rows, { x: second.x + 5, y: second.y + 5 })?.key, '1')
    assert.equal(rowAt(page.rows, { x: 4, y: 4 }), undefined)
  })

  it('is nothing for an eye that looks away from it', () => {
    assert.equal(onPage({ from: [0, 0, 2], way: [0, -1, 0] }, SIZE), null)
  })
})

describe('what matters most', () => {
  it('is read whole in two lines, and none of the rest is behind her light for it', () => {
    const large = { w: 600, h: 246 }
    const { words, rows } = pageOf({ ...QUIET, head: '5 things wait on you', knows: knows(5) }, large, measure)
    const first = words.filter((w) => w.id.startsWith('0 text')).map((w) => w.text)
    assert.equal(first.length, 2)
    assert.equal(first.join(' '), knows(1)[0]?.text)
    assert.ok(rows.length >= 3 && rows.length < 5, String(rows.length))
    assert.ok(rows.every((r, i) => i === 0 || r.y >= (rows[i - 1]?.y ?? 0) + (rows[i - 1]?.h ?? 0)))
  })

  it('has a side of its own, and what else goes on the other, with her light between them', () => {
    const [wide, said] = [
      { w: 675, h: 277 },
      { ...SAID, bar: false },
    ]
    const { words, rows } = pageOf({ ...QUIET, said, head: 'One thing waits on you', knows: knows(3) }, wide, measure)
    const [mine, ...others] = rows
    assert.deepEqual([mine?.key, ...others.map((r) => r.key)], ['0', '1', '2'])
    assert.ok(others.every((r) => r.x > (mine?.x ?? 0) + (mine?.w ?? 0)))
    assert.ok(rows.every((r) => r.y + r.h <= wide.h - 40))
    // Under a head that says so, it isn't said again.
    assert.ok(!words.some((w) => w.text === 'Waits on you'))
    const boxes = words.map(boxOf)
    for (const [i, a] of boxes.entries())
      for (const b of boxes.slice(i + 1))
        assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, words[i]?.text)
  })

  it('leaves no line out on the board of a small laptop', () => {
    const small = { w: 506, h: 213 }
    const { words, rows } = pageOf({ ...QUIET, head: '2 things wait on you', knows: knows(3) }, small, measure)
    assert.equal(words.filter((w) => w.id.startsWith('0 text')).length, 2)
    assert.deepEqual(
      rows.map((r) => r.key),
      knows(3).map((k) => k.key),
    )
  })

  it('is all there is on a board as narrow as a phone’s, in its middle', () => {
    const phone = { w: 236, h: 100 }
    const { words, rows } = pageOf({ ...QUIET, head: '2 things wait on you', knows: knows(4) }, phone, measure)
    assert.deepEqual(
      words.map((w) => w.text),
      ['2 things wait on you'],
    )
    assert.equal(words[0]?.x, 118)
    assert.deepEqual(rows, [])
  })
})

const wide = (text: string) => text.length

describe('some words in so many lines', () => {
  it('are whole where they fit', () => {
    assert.deepEqual(lined('one two three', 8, 2, wide), ['one two', 'three'])
  })
  it('say that there is more where they don’t', () => {
    assert.deepEqual(lined('one two three four', 8, 1, wide), ['one two…'])
    assert.equal(lined('extraordinarily', 8, 1, wide)[0], 'extraor…')
  })
})
