import assert from 'node:assert/strict'
import { test } from 'node:test'
import { confirmable, proposed } from './proposal.ts'
import { advance, captionAt, due, readScript, spoken } from './script.ts'
import { ask, OFF, start } from './session.ts'
import { endedLine, sophiaLine, termRows } from './words.ts'

const RAW = [
  { at: 6000, kind: 'propose', elementId: 'note', words: 'Pin it here?' },
  { at: 1000, kind: 'say', words: 'I can see B2.' },
  { at: 12000, kind: 'editing' },
  { at: 24000, kind: 'ready' },
  { at: 0, kind: 'say', words: 'never' },
  { at: 3000, kind: 'shout', words: 'no such beat' },
  { at: 4000, kind: 'propose', words: 'no element' },
]

test('a script is read in order, and what is not a beat is left out', () => {
  assert.deepEqual(
    readScript(RAW).map((b) => `${String(b.at)} ${b.kind}`),
    ['1000 say', '6000 propose', '12000 editing', '24000 ready'],
  )
  assert.deepEqual(readScript('no'), [])
})

test('each beat falls due exactly once as live time passes', () => {
  const script = readScript(RAW)
  assert.deepEqual(
    due(script, 0, 1000).map((b) => b.at),
    [1000],
  )
  assert.deepEqual(due(script, 1000, 5999), [])
  assert.deepEqual(
    due(script, 5999, 12000).map((b) => b.at),
    [6000, 12000],
  )
  assert.equal(spoken(due(script, 5999, 6000)), true)
  assert.equal(spoken(due(script, 11000, 24000)), false)
})

test('the caption is what she last said by now', () => {
  const script = readScript(RAW)
  assert.equal(captionAt(script, 500), null)
  assert.equal(captionAt(script, 30_000), 'I can see B2.')
})

test('a proposal is confirmable only on the render it was made about, to an element that render has', () => {
  const b2 = { id: 'v2', entrySha256: 'aa' }
  const p = proposed({ elementId: 'note', words: 'Make it required' }, b2)
  assert.equal(confirmable(p, b2, ['note', 'title']), true)
  assert.equal(confirmable(p, { id: 'v3', entrySha256: 'bb' }, ['note']), false)
  assert.equal(confirmable(p, { id: 'v2', entrySha256: 'cc' }, ['note']), false)
  assert.equal(confirmable(p, b2, ['title']), false)
})

test('her line says what she is doing, and the words name the terms', () => {
  const now = { label: 'B2', next: 'B3', made: null, asking: false, count: 1, live: false }
  assert.equal(sophiaLine({ ...now, edit: { kind: 'none' } }), 'Sophia is here · B2 on screen')
  assert.equal(sophiaLine({ ...now, edit: { kind: 'editing' } }), 'Sophia is making B3 from 1 comment')
  assert.equal(
    sophiaLine({ ...now, edit: { kind: 'ready', versionId: 'v3' }, made: 'B3' }),
    'B3 is ready · B2 on screen',
  )
  assert.equal(sophiaLine({ ...now, edit: { kind: 'none' }, live: true }), 'Sophia is with you · B2 on screen')
  const terms = { centsPerMinute: 9, budgetMs: 1_200_000, silenceMs: 45_000, capMinutesLeft: 180, payer: 'The project' }
  assert.deepEqual(termRows(terms)[0], ['Cost', '$0.09 a minute while live'])
  assert.match(
    endedLine({ phase: 'ended', liveMs: 1_200_000, quietMs: 0, why: 'budget' }, terms),
    /reached its 20 minutes/,
  )
})

test('one long stretch does what many short ones do: beats in order, the pause at its moment, what follows waiting', () => {
  const terms = { centsPerMinute: 9, budgetMs: 1_200_000, silenceMs: 45_000, capMinutesLeft: 180, payer: 'The project' }
  const script = readScript([...RAW, { at: 74_000, kind: 'say', words: 'Still here.' }])
  const long = advance(start(ask(OFF)), 200_000, terms, script)
  assert.deepEqual(
    long.beats.map((b) => b.at),
    [1000, 6000, 12000, 24000],
  )
  assert.equal(long.session.phase, 'paused')
  assert.equal(long.session.why, 'silence')
  // The last thing said was the proposal at 6 s: 45 s of quiet later the clock stops, and the line at 74 s waits.
  assert.equal(long.session.liveMs, 51_000)
  let short = start(ask(OFF))
  const seen: number[] = []
  for (let i = 0; i < 800; i += 1) {
    const step = advance(short, 250, terms, script)
    short = step.session
    seen.push(...step.beats.map((b) => b.at))
  }
  assert.deepEqual(short, long.session)
  assert.deepEqual(
    seen,
    long.beats.map((b) => b.at),
  )
})

test('the budget ends it mid-stretch, and nothing after the end runs', () => {
  const terms = { centsPerMinute: 9, budgetMs: 10_000, silenceMs: 45_000, capMinutesLeft: 180, payer: 'The project' }
  const step = advance(start(ask(OFF)), 60_000, terms, readScript(RAW))
  assert.equal(step.session.phase, 'ended')
  assert.equal(step.session.liveMs, 10_000)
  assert.deepEqual(
    step.beats.map((b) => b.at),
    [1000, 6000],
  )
})
