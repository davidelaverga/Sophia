import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ask,
  clock,
  costCents,
  dollars,
  end,
  gone,
  heard,
  notNow,
  OFF,
  pause,
  readTerms,
  resume,
  start,
  tick,
} from './session.ts'

const TERMS = { centsPerMinute: 9, budgetMs: 20 * 60_000, silenceMs: 45_000, capMinutesLeft: 180, payer: 'The project' }
const live = () => start(ask(OFF))

test('nothing starts without the terms having been shown, and «Not now» leaves nothing', () => {
  assert.equal(start(OFF).phase, 'off')
  assert.equal(ask(OFF).phase, 'asking')
  assert.deepEqual(notNow(ask(OFF)), OFF)
  assert.equal(live().phase, 'live')
  assert.equal(tick(ask(OFF), 60_000, TERMS).liveMs, 0)
})

test('live time is counted and costed, a started cent a cent; paused time is neither', () => {
  const after = tick(live(), 30_000, TERMS)
  assert.equal(after.liveMs, 30_000)
  assert.equal(costCents(after.liveMs, TERMS), 5)
  const waited = tick(pause(after), 600_000, TERMS)
  assert.equal(waited.liveMs, 30_000)
  assert.equal(waited.phase, 'paused')
  assert.equal(waited.why, 'you')
})

test('quiet pauses it by itself, anything said starts the quiet over, and resuming goes on from where it was', () => {
  const almost = tick(live(), 44_000, TERMS)
  assert.equal(almost.phase, 'live')
  assert.equal(tick(heard(almost), 44_000, TERMS).phase, 'live')
  const quiet = tick(almost, 1_000, TERMS)
  assert.equal(quiet.phase, 'paused')
  assert.equal(quiet.why, 'silence')
  const back = resume(quiet)
  assert.equal(back.phase, 'live')
  assert.equal(back.liveMs, 45_000)
  assert.equal(tick(back, 44_000, TERMS).phase, 'live')
})

test('the budget ends it, never past the budget, and an ended session does not run on', () => {
  const short = { ...TERMS, budgetMs: 30_000 }
  const done = tick(live(), 31_000, short)
  assert.equal(done.phase, 'ended')
  assert.equal(done.why, 'budget')
  assert.equal(done.liveMs, 30_000)
  assert.equal(tick(done, 60_000, short), done)
  assert.equal(resume(done).phase, 'ended')
  assert.equal(end(pause(live())).why, 'you')
  assert.equal(ask(done).phase, 'asking')
})

test('the clock and the money read as written', () => {
  assert.equal(clock(65_400), '1:05')
  assert.equal(clock(20 * 60_000), '20:00')
  assert.equal(dollars(9), '$0.09')
  assert.equal(dollars(180), '$1.80')
})

test('terms that are not whole terms are no terms', () => {
  assert.deepEqual(readTerms(TERMS), TERMS)
  assert.equal(readTerms({ ...TERMS, centsPerMinute: 0 }), null)
  assert.equal(readTerms({ ...TERMS, payer: '' }), null)
  assert.equal(readTerms({ ...TERMS, budgetMs: 'long' }), null)
  assert.equal(readTerms(null), null)
})

test('a session whose service went ends there, in its own words, and one not under way is left alone', () => {
  const running = tick(live(), 30_000, TERMS)
  assert.deepEqual(gone(running), { phase: 'ended', liveMs: 30_000, quietMs: 0, why: 'gone' })
  assert.equal(gone(pause(running)).why, 'gone')
  assert.equal(gone(OFF), OFF)
  assert.equal(gone(ask(OFF)).phase, 'asking')
})
