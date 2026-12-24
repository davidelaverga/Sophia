import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  activity,
  freeAt,
  KEPT_MOST,
  lastTurn,
  outcome,
  progressLine,
  progressNow,
  stamp,
  voiceOf,
  whoOf,
  withStep,
  withTurn,
  type Turn,
} from './talk.ts'
import { LEAD_MS, WORD_MS } from './mode.ts'
import { EDIT_FAILED, EDIT_MISSING, EDIT_STOPPED, EDIT_UNAVAILABLE } from './words.ts'

const NAMES = { label: 'B2', next: 'B3', made: null }
const hers = (words: string, atMs: number, id = 1): Turn => ({ id, who: 'sophia', words, atMs })

test('the stage shows one turn, the last: a new one takes the place of the one before', () => {
  assert.equal(lastTurn([]), null)
  const one = withTurn([], hers('I can see B2.', 1000))
  const two = withTurn(one, { who: 'you', words: 'Make the note required.', atMs: 3500 })
  assert.deepEqual(lastTurn(one), hers('I can see B2.', 1000))
  assert.equal(lastTurn(two)?.who, 'you')
  assert.equal(two.length, 2)
})

test('the same words said again by the same voice are one turn; said by the other they are two', () => {
  const one = withTurn([], hers('Pin it here?', 6000))
  assert.equal(withTurn(one, hers('Pin it here?', 6100)), one)
  assert.equal(withTurn(one, { who: 'you', words: 'Pin it here?', atMs: 6100 }).length, 2)
})

test('a talk and an activity keep only so much, the newest', () => {
  let turns: readonly Turn[] = []
  for (let i = 0; i < KEPT_MOST + 5; i += 1) turns = withTurn(turns, hers(`line ${String(i)}`, i))
  assert.equal(turns.length, KEPT_MOST)
  assert.equal(turns[0]?.words, 'line 5')
  // Each turn keeps its own number once older ones are no longer kept: no two share one, and a new one has a new one.
  assert.equal(new Set(turns.map((t) => t.id)).size, KEPT_MOST)
  assert.equal(turns[0]?.id, 6)
  const more = withTurn(turns, hers('one more', 999))
  assert.equal(more.length, KEPT_MOST)
  assert.equal(more.at(-1)?.id, KEPT_MOST + 6)
  assert.equal(more[0]?.id, 7)
  assert.equal(withStep([], { words: 'Reading', kind: 'reading', atMs: 1 }).length, 1)
})

test('the small element shows only her latest step, and each next one takes its place', () => {
  const editing = { kind: 'editing' } as const
  assert.equal(progressLine({ kind: 'none' }, [], NAMES), null)
  assert.equal(progressLine(editing, [], NAMES), 'Starting B3')
  const steps = withStep(withStep([], { words: 'Reading your comment', kind: 'reading', atMs: 12_500 }), {
    words: 'Making the note required',
    kind: 'editing',
    atMs: 16_000,
  })
  assert.equal(progressLine(editing, steps, NAMES), 'Making the note required')
  assert.equal(progressLine({ kind: 'ready', versionId: 'v3' }, steps, { ...NAMES, made: 'B3' }), 'B3 is ready')
})

test('what an edit came to is said in its own words, in the element and at the end of the activity', () => {
  assert.equal(progressLine({ kind: 'unavailable' }, [], NAMES), EDIT_UNAVAILABLE)
  assert.equal(progressLine({ kind: 'failed' }, [], NAMES), EDIT_FAILED)
  assert.equal(progressLine({ kind: 'stopped' }, [], NAMES), EDIT_STOPPED)
  assert.equal(progressLine({ kind: 'ready', versionId: 'v3' }, [], NAMES), EDIT_MISSING)
  assert.equal(outcome({ kind: 'editing' }, NAMES), null)
  assert.equal(
    outcome({ kind: 'ready', versionId: 'v3' }, { ...NAMES, made: 'B3' }),
    'B3 is ready. B2 is still the one on screen.',
  )
})

test('the element carries the sign of what she is doing, and of how the edit ended', () => {
  const editing = { kind: 'editing' } as const
  const reading = [{ words: 'Reading your comment', kind: 'reading', atMs: 12_500 }] as const
  assert.deepEqual(progressNow(editing, [], NAMES), { words: 'Starting B3', kind: 'editing' })
  assert.deepEqual(progressNow(editing, reading, NAMES), { words: 'Reading your comment', kind: 'reading' })
  assert.equal(progressNow({ kind: 'ready', versionId: 'v3' }, reading, { ...NAMES, made: 'B3' })?.kind, 'ready')
  assert.equal(progressNow({ kind: 'ready', versionId: 'v3' }, reading, NAMES)?.kind, 'unavailable')
  assert.equal(progressNow({ kind: 'stopped' }, reading, NAMES)?.kind, 'stopped')
  assert.equal(progressNow({ kind: 'unavailable' }, [], NAMES)?.kind, 'unavailable')
  assert.equal(progressNow({ kind: 'failed' }, [], NAMES)?.kind, 'unavailable')
  assert.equal(progressNow({ kind: 'none' }, reading, NAMES), null)
})

test('the full activity is every step in order with no time, the one she is on marked, then what it came to', () => {
  const steps = [
    { words: 'Reading your comment', kind: 'reading', atMs: 12_500 },
    { words: 'Making the note required', kind: 'editing', atMs: 16_000 },
  ] as const
  assert.deepEqual(activity({ kind: 'editing' }, steps, NAMES), [
    { words: 'Reading your comment', kind: 'reading', state: 'done' },
    { words: 'Making the note required', kind: 'editing', state: 'now' },
  ])
  // Before her first step, starting is the row she is on.
  assert.deepEqual(activity({ kind: 'editing' }, [], NAMES), [{ words: 'Starting B3', kind: 'editing', state: 'now' }])
  const stopped = activity({ kind: 'stopped' }, steps, NAMES)
  assert.deepEqual(
    stopped.map((row) => row.state),
    ['done', 'done', 'end'],
  )
  assert.deepEqual(stopped.at(-1), { words: EDIT_STOPPED, kind: 'stopped', state: 'end' })
  assert.deepEqual(activity({ kind: 'ready', versionId: 'v3' }, steps, { ...NAMES, made: 'B3' }).at(-1), {
    words: 'B3 is ready. B2 is still the one on screen.',
    kind: 'ready',
    state: 'end',
  })
  assert.deepEqual(activity({ kind: 'ready', versionId: 'v3' }, steps, NAMES).at(-1), {
    words: EDIT_MISSING,
    kind: 'unavailable',
    state: 'end',
  })
  assert.deepEqual(activity({ kind: 'none' }, [], NAMES), [])
  assert.equal(JSON.stringify(stopped).includes('atMs'), false)
  assert.equal(stamp(65_400), '1:05')
})

const live = (quietMs: number) => ({ phase: 'live', liveMs: 10_000, quietMs, why: null }) as const

test('her light speaks just after her line, thinks just after the person’s, works while she edits, and rests when not live', () => {
  const hersNow = hers('Pin it here?', 6000)
  const yours: Turn = { id: 2, who: 'you', words: 'Make it required.', atMs: 3500 }
  assert.equal(voiceOf(live(0), false, null), 'listen')
  assert.equal(voiceOf(live(500), false, hersNow), 'speak')
  assert.equal(voiceOf(live(4000), false, hersNow), 'listen')
  assert.equal(voiceOf(live(500), false, yours), 'think')
  assert.equal(voiceOf(live(2500), false, yours), 'listen')
  assert.equal(voiceOf(live(500), true, hersNow), 'work')
  assert.equal(voiceOf({ phase: 'paused', liveMs: 10_000, quietMs: 0, why: 'you' }, true, hersNow), 'rest')
  assert.equal(voiceOf({ phase: 'ended', liveMs: 10_000, quietMs: 0, why: 'you' }, false, hersNow), 'rest')
})

test('what the person says in the recording is marked as the recording’s; what they type is theirs', () => {
  assert.equal(whoOf(hers('Pin it here?', 6000)), 'Sophia')
  assert.equal(whoOf({ id: 2, who: 'you', words: 'Make it required.', atMs: 3500 }), 'You · simulated')
  assert.equal(whoOf({ id: 3, who: 'you', words: 'Make it required.', atMs: 3500, typed: true }), 'You')
})

test('she is free to say a next line once the last word of her line is said, and at once after the person’s turn', () => {
  assert.equal(freeAt([]), 0)
  const one = withTurn([], hers('One two three four.', 6000))
  assert.equal(freeAt(one), 6000 + LEAD_MS + 3 * WORD_MS)
  assert.equal(freeAt(withTurn(one, { who: 'you', words: 'Wait.', atMs: 6100, typed: true })), 0)
})
