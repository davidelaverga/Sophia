// Where what is written on the board goes (ink.ts): on it, nothing over anything else, and what doesn't fit is said to be more.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { lined, pageOf, type Measure, type Word, type Written } from './ink.ts'

/** As if every letter were as wide as half its height. */
const measure: Measure = (text, size) => text.length * size * 0.5
const SIZE = { w: 505, h: 208 }
const SAID = { text: 'The floor is open', note: null, session: null }
const QUIET: Written = { said: SAID, asked: [], doing: [], moving: 0, coming: [] }
const doing = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    key: String(i),
    title: `Check the translations with a local team ${String(i)}`,
    who: 'Lucía',
    standing: 'moving' as const,
  }))
const asked = (id: string, text: string) => ({ id, text, who: 'Inés', by: 'ines', toSophia: false })

const boxOf = ({ text, x, y, size, weight, middle }: Word) => {
  const w = measure(text, size, weight)
  const left = middle ? x - w / 2 : x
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
    isWhole({ ...QUIET, doing: doing(4), moving: 4 })
    isWhole({
      ...QUIET,
      asked: [asked('a', 'Which region has the most new teams this month?')],
      doing: doing(2),
      moving: 4,
    })
  })

  it('leaves the middle of its head to the lens bar', () => {
    const words = isWhole({
      ...QUIET,
      said: { ...SAID, text: 'Alexandra has the floor but isn’t here' },
      doing: doing(2),
    })
    for (const word of words.filter((w) => w.y < 60)) assert.ok(boxOf(word).right <= SIZE.w / 2 - 70)
  })

  it('has a line kept for a question that is on its way, with nothing in it', () => {
    const { words } = pageOf({ ...QUIET, asked: [asked('a', 'And now?')], coming: ['a'] }, SIZE, measure)
    const line = words.find((w) => w.of === 'a')
    assert.ok(line?.comes)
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
