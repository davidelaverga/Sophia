import assert from 'node:assert/strict'
import { test } from 'node:test'
import { asItIs, canBeUsed, drawsCue, isFocus } from './live-board-cues.ts'
import type { Drawn } from './live-drawing.ts'

const FOCUS =
  'On their screen now: the section “Let’s fly it”. It says: Change the wind and watch the kite. Its controls: wind is Steady. This is only for you to know. Say nothing about it now.'
const drawn = (is: Partial<Drawn> = {}): Drawn => ({
  has: ['sky', 'redKite', 'sunLabel'],
  at: 'child',
  isWhole: false,
  isAwaited: false,
  before: 0,
  ...is,
})

test('while it is drawn she is told of nothing one could use, and that nothing can be used yet', () => {
  const cue = asItIs(FOCUS, drawn()) ?? ''
  assert.match(cue, /^On their screen now: the section “Let’s fly it”\./u)
  assert.doesNotMatch(cue, /Change the wind|controls/u)
  assert.match(cue, /never ask them to try/u)
  assert.match(cue, /This is only for you to know/u)
})

test('once it is there she has all of it', () => {
  assert.equal(asItIs(FOCUS, drawn({ isWhole: true })), FOCUS)
  assert.equal(asItIs(FOCUS, null), FOCUS)
  assert.match(canBeUsed(FOCUS), /it can be used\. On their screen now/u)
  assert.equal(isFocus(FOCUS), true)
})

test('what only fills the time is not said while she draws: then she speaks of what she draws', () => {
  const fills = 'The drawing needs a little longer. Ask one short question about what matters most to them in this.'
  assert.equal(asItIs(fills, drawn()), null)
  assert.match(asItIs(fills, drawn({ before: 1 })) ?? '', /^You are drawing it before their eyes/u)
  assert.match(
    asItIs(fills, drawn({ has: [], at: null, isAwaited: true })) ?? '',
    /name what you are drawing in general words/u,
  )
  assert.equal(asItIs(FOCUS, drawn({ before: 1 })), FOCUS)
  assert.match(asItIs(fills, drawn({ isWhole: true })) ?? '', /On it: sky, red kite\./u)
  assert.equal(asItIs(fills, null), fills)
  const cue = drawsCue(drawn())
  assert.match(cue, /On it so far: sky, red kite\. You are at: child\./u)
  assert.match(cue, /Ask nothing, invite them to nothing/u)
})

test('she asks nothing while they would have to wait with the answer', () => {
  const asks =
    'While the page is being written, ask in one short sentence what they know about this already, or where they have come across it. Do not mention waiting. You do not know yet what stands on the page.'
  const cue = asItIs(asks, null) ?? ''
  assert.doesNotMatch(cue, /ask in one short sentence/u)
  assert.match(cue, /^While the page is being written, say in one short sentence/u)
  assert.match(cue, /You do not know yet what stands on the page\.$/u)
})
