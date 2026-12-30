// Her words are here before her voice is: what is seen is what is heard, and there is always something of hers while she speaks.
import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import { endsBefore, inWords } from '../src/next/self/talk/line-ends.ts'

let clock = 0
mock.method(performance, 'now', () => clock)
mock.timers.enable({ apis: ['setInterval'] })
const lines = await import('./live-lines.ts')
const { now, set } = await import('../src/next/self/store.ts')

/** Goes on for so long, as the page does. */
function passes(ms: number): void {
  for (let i = 0; i < ms; i += 50) {
    clock += 50
    mock.timers.tick(50)
  }
}
const seen = (): string => {
  const last = now().live.at(-1)
  return last?.words.slice(0, last.shown).join(' ') ?? ''
}
/** All of it comes at once; each word is heard 100 ms after the one before. */
function says(text: string, from = 0): number {
  const words = text.split(' ')
  for (const [i, word] of words.entries()) lines.hears('sophia', `${word} `, from + i * 100, from + i * 100 + 90)
  return from + words.length * 100
}
const FIRST =
  'La Camogliese has a wooden veranda above the water, and Il Doge has windows on the sea and salt-crusted fish.'
const NEXT = 'Which of them do you like?'

beforeEach(() => {
  lines.ended()
  lines.wasSaid('you', 'And lunch?')
  set({ live: [] })
})

test('a line stays until the first word of the next is heard', () => {
  says(NEXT, says(FIRST))
  assert.equal(now().live.length, 0)
  lines.sounds()
  const long = FIRST.split(' ').length * 100
  let empty = 0
  for (let at = 0; at < long + 400; at += 50) {
    passes(50)
    if (seen() === '') empty += 1
  }
  assert.equal(empty, 0)
  assert.equal(now().live.length, 2)
  assert.equal(now().live[0]?.shown, FIRST.split(' ').length)
  passes(2000)
  assert.equal(seen(), NEXT)
})

test('all she said last is known, seen or not; cut off, only what was heard', () => {
  says(NEXT, says(FIRST))
  assert.equal(lines.lastOf('sophia'), `${FIRST} ${NEXT}`)
  lines.sounds()
  passes(500)
  assert.equal(lines.cutsOff(), 'a wooden veranda')
  assert.equal(lines.lastOf('sophia'), 'La Camogliese has a wooden veranda…')
  passes(4000)
  assert.equal(now().live.length, 1)
})

test('cut off before a word of it is heard, nothing of it is there', () => {
  const before = lines.lines().length
  says(FIRST)
  assert.equal(lines.cutsOff(), '')
  assert.equal(lines.lines().length, before)
  assert.equal(now().live.length, 0)
})

test('several words that come at once are taken one by one, with their spaces', () => {
  assert.deepEqual(inWords(' the sea; Il'), [' the', ' sea;', ' Il'])
  assert.deepEqual(inWords('sea; '), ['sea; '])
  assert.deepEqual(inWords(' '), [' '])
  assert.deepEqual(inWords('Camo'), ['Camo'])
})

const isFull = (text: string) => endsBefore(text, ' and')
test('a line ends while it is read at a glance', () => {
  assert.equal(isFull(FIRST), true)
  assert.equal(isFull(NEXT), false)
  assert.equal(isFull(`${FIRST.slice(0, -1)} opens at 10 a.m.`), false)
  assert.equal(isFull(`${FIRST.slice(0, -1)} for two or more,`), true)
  assert.equal(isFull(`${FIRST.slice(0, -1)} for two or more`), false)
  assert.equal(isFull(`${FIRST.slice(0, -1)} for two or more of those who come by boat in the afternoon`), true)
  // In the middle of a word or of a price, never.
  assert.equal(endsBefore(`${FIRST.slice(0, -1)} for 7.`, '50'), false)
  assert.equal(endsBefore(`${FIRST.slice(0, -1)} for two or more of those who come by boat to Camo`, 'gli'), false)
})
