import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ApiError } from '../../api/client.ts'
import { INITIAL, mayReread, restartable, step } from './needs-machine.ts'
import type { Action, Machine } from './needs-machine.ts'
import { FIVE, NOW, need } from './test-support.ts'

const run = (actions: readonly Action[], from: Machine = INITIAL): Machine => actions.reduce(step, from)
const list = (needs = FIVE, skew = 0) => ({ needs, readAt: new Date(NOW + skew).toISOString() })
const ready = (m: Machine) => (m.state.kind === 'ready' ? m.state : null)
const door = new ApiError(403, 'forbidden', 'No', 'never')
const down = new ApiError(503, 'dependency_unavailable', 'x', 'safe_read')
const first = (id = 1): Action => ({ type: 'first', id })
const answer = (id: number, needs = FIVE, receivedAt = NOW): Action => ({
  type: 'answered',
  id,
  list: { needs, readAt: new Date(receivedAt).toISOString() },
  receivedAt,
})

describe('the first read', () => {
  it('waits, then is ready on the service’s clock', () => {
    const waiting = run([first()])
    assert.deepEqual(waiting.state, { kind: 'loading' })
    const done = run([answer(1, FIVE, NOW)], waiting)
    assert.equal(ready(done)?.needs, FIVE)
    assert.equal(ready(done)?.now, NOW)
  })

  it('says it is slow only while it waits', () => {
    assert.deepEqual(run([first(), { type: 'slow' }]).state, { kind: 'slow' })
    assert.equal(run([first(), answer(1), { type: 'slow' }]).state.kind, 'ready')
  })

  it('a failure is a failure, and a closed door is a closed door', () => {
    assert.deepEqual(run([first(), { type: 'failed', id: 1, error: down }]).state, { kind: 'failed' })
    assert.deepEqual(run([first(), { type: 'failed', id: 1, error: door }]).state, { kind: 'refused', status: 403 })
  })
})

describe('stop and retry', () => {
  it('Stop waiting leaves a stopped Home that no answer, no renewal and no re-read overwrites', () => {
    const stopped = run([first(), { type: 'slow' }, { type: 'stop' }])
    assert.deepEqual(stopped.state, { kind: 'stopped' })
    assert.equal(run([answer(1)], stopped).state.kind, 'stopped')
    assert.equal(run([{ type: 'again', id: 2 }, answer(2)], stopped).state.kind, 'stopped')
    assert.equal(restartable(stopped), false)
    assert.equal(mayReread(stopped), false)
  })

  it('Try again waits afresh and answers', () => {
    const stopped = run([first(), { type: 'stop' }])
    const again = run([first(2), answer(2)], stopped)
    assert.equal(again.state.kind, 'ready')
  })

  it('a stop is only for a wait: a Home that is ready stays ready', () => {
    assert.equal(run([first(), answer(1), { type: 'stop' }]).state.kind, 'ready')
  })
})

describe('a re-read in the background', () => {
  const shown = run([first(), answer(1)])

  it('keeps the cards and says nothing is loading or slow while it is out', () => {
    const out = run([{ type: 'again', id: 2 }], shown)
    assert.equal(out.state, shown.state)
    assert.equal(out.background, true)
    assert.equal(run([{ type: 'slow' }], out).state.kind, 'ready')
    assert.equal(mayReread(out), false)
  })

  it('replaces the cards with what it read, on a clock of its own', () => {
    const fewer = FIVE.slice(0, 2)
    const out = run([{ type: 'again', id: 2 }, answer(2, fewer, NOW + 20_000)], shown)
    assert.equal(ready(out)?.needs, fewer)
    assert.equal(ready(out)?.now, NOW + 20_000)
    assert.equal(out.background, false)
    assert.equal(mayReread(out), true)
  })

  it('a failure keeps the cards and says the refresh failed; the next success clears it', () => {
    const failed = run(
      [
        { type: 'again', id: 2 },
        { type: 'failed', id: 2, error: down },
      ],
      shown,
    )
    assert.equal(ready(failed)?.needs, FIVE)
    assert.equal(failed.refreshFailed, true)
    const healed = run([{ type: 'again', id: 3 }, answer(3)], failed)
    assert.equal(healed.refreshFailed, false)
  })

  it('a closed door takes the cards away: they are no longer the person’s to see', () => {
    const closed = run(
      [
        { type: 'again', id: 2 },
        { type: 'failed', id: 2, error: door },
      ],
      shown,
    )
    assert.deepEqual(closed.state, { kind: 'refused', status: 403 })
  })

  it('does not start from a first read that is still waiting, and a renewed token restarts that wait as it is', () => {
    const waiting = run([first()])
    assert.equal(mayReread(waiting), false)
    const renewed = run([{ type: 'again', id: 2 }], waiting)
    assert.deepEqual(renewed.state, { kind: 'loading' })
    assert.equal(renewed.background, false)
    assert.equal(run([answer(2)], renewed).state.kind, 'ready')
  })

  it('after a failed first read, polls on and recovers without a flash of loading', () => {
    const failed = run([first(), { type: 'failed', id: 1, error: down }])
    assert.equal(mayReread(failed), true)
    const out = run([{ type: 'again', id: 2 }], failed)
    assert.deepEqual(out.state, { kind: 'failed' })
    assert.equal(run([answer(2)], out).state.kind, 'ready')
  })
})

describe('a stale answer', () => {
  it('is ignored: only the latest read answers', () => {
    const m = run([first(1), { type: 'again', id: 2 }])
    assert.equal(run([answer(1)], m).state.kind, 'loading')
    assert.equal(run([{ type: 'failed', id: 1, error: down }], m).state.kind, 'loading')
    assert.equal(run([answer(2)], m).state.kind, 'ready')
  })

  it('after unmount nothing answers', () => {
    const m = run([first(), { type: 'unmount' }])
    assert.equal(m.latest, null)
    assert.equal(run([answer(1)], m).state.kind, 'loading')
  })
})

describe('the clock', () => {
  it('moves the service’s time on by what passed, never backwards, so a deadline can pass while Home is open', () => {
    const shown = run([first(), { type: 'answered', id: 1, list: list(FIVE, 60_000), receivedAt: NOW }])
    assert.equal(ready(shown)?.now, NOW + 60_000)
    const later = run([{ type: 'tick', at: NOW + 120_000 }], shown)
    assert.equal(ready(later)?.now, NOW + 180_000)
    assert.equal(ready(run([{ type: 'tick', at: NOW - 5_000 }], later))?.now, NOW + 180_000)
  })

  it('moves nothing that is not ready', () => {
    const waiting = run([first()])
    assert.equal(run([{ type: 'tick', at: NOW }], waiting), waiting)
    assert.ok(need({ id: 'a', kind: 'decision' }))
  })
})
