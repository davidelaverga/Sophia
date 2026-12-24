import assert from 'node:assert/strict'
import { test } from 'node:test'
import { heldBy, proposed } from './proposal.ts'
import { advance, due, editingWords, leftOf, readScript, spoken } from './script.ts'
import { ask, OFF, start } from './session.ts'
import { COOP_CREDIT, COOP_SIMULATED, COOP_WHAT, endedLine, sophiaLine } from './words.ts'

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

test('a recording is played once: a session started again finds what is left of it, from its own zero', () => {
  const script = readScript(RAW)
  assert.deepEqual(
    leftOf(script, 6000).map((b) => `${String(b.at)} ${b.kind}`),
    ['6000 editing', '18000 ready'],
  )
  assert.deepEqual(leftOf(script, 0), script)
  assert.deepEqual(leftOf(script, 24_000), [])
})

test('at the moment of an edit she says she starts one, or that there is nothing to start from', () => {
  const [beat] = readScript([{ at: 1, kind: 'editing', words: 'Making it.', otherwise: 'Pin a comment first.' }])
  assert.ok(beat?.kind === 'editing')
  assert.equal(editingWords(beat, true), 'Making it.')
  assert.equal(editingWords(beat, false), 'Pin a comment first.')
  assert.equal(spoken([beat]), true)
  const [bare] = readScript([{ at: 1, kind: 'editing' }])
  assert.ok(bare?.kind === 'editing')
  assert.equal(editingWords(bare, false), null)
  assert.equal(spoken([bare]), false)
})

test('a proposal can be confirmed only on the render it was made about, to an element that render has, and says which fails', () => {
  const b2 = { id: 'v2', entrySha256: 'aa' }
  const p = proposed({ elementId: 'note', words: 'Make it required' }, b2)
  assert.equal(heldBy(p, b2, ['note', 'title']), null)
  assert.equal(heldBy(p, { id: 'v3', entrySha256: 'bb' }, ['note']), 'elsewhere')
  assert.equal(heldBy(p, { id: 'v2', entrySha256: 'cc' }, ['note']), 'elsewhere')
  assert.equal(heldBy(p, b2, ['title']), 'no-element')
  assert.equal(heldBy(p, b2, []), 'no-element')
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
  const terms = { budgetMs: 1_200_000, silenceMs: 45_000 }
  assert.doesNotMatch(`${COOP_CREDIT} ${COOP_WHAT} ${COOP_SIMULATED}`, /[$€£]|\d+ ?(cents|a minute)/)
  assert.match(
    endedLine({ phase: 'ended', liveMs: 1_200_000, quietMs: 0, why: 'budget' }, terms),
    /reached its 20 minutes/,
  )
})

test('one long stretch does what many short ones do: beats in order, the pause at its moment, what follows waiting', () => {
  const terms = { budgetMs: 1_200_000, silenceMs: 45_000 }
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
  const terms = { budgetMs: 10_000, silenceMs: 45_000 }
  const step = advance(start(ask(OFF)), 60_000, terms, readScript(RAW))
  assert.equal(step.session.phase, 'ended')
  assert.equal(step.session.liveMs, 10_000)
  assert.deepEqual(
    step.beats.map((b) => b.at),
    [1000, 6000],
  )
})

test('what the person says is a beat that breaks the quiet; a step of her work is a beat that does not', () => {
  const read = readScript([
    { at: 3500, kind: 'you', words: 'The note should be required.' },
    { at: 12_500, kind: 'step', words: 'Reading your comment on the note' },
    { at: 13_000, kind: 'step' },
    { at: 14_000, kind: 'you', words: '' },
  ])
  assert.deepEqual(
    read.map((b) => b.kind),
    ['you', 'step'],
  )
  assert.equal(spoken(read.slice(0, 1)), true)
  assert.equal(spoken(read.slice(1)), false)
  // A step says what kind of thing it is; one that does not, or names no kind this page knows, is an edit.
  const kinds = readScript([
    { at: 1, kind: 'step', does: 'reading', words: 'Reading' },
    { at: 2, kind: 'step', does: 'checking', words: 'Checking' },
    { at: 3, kind: 'step', does: 'flying', words: 'Something else' },
    { at: 4, kind: 'step', words: 'Changing' },
  ])
  assert.deepEqual(
    kinds.map((b) => (b.kind === 'step' ? b.does : null)),
    ['reading', 'checking', 'editing', 'editing'],
  )
})
