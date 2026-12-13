import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { holdable, type Timers } from './toast-clock.ts'

/** A clock moved by hand: one timer at most, fired when its time comes. */
function fake() {
  let now = 0
  let next = 0
  const due = new Map<number, { at: number; fn: () => void }>()
  const timers: Timers<number> = {
    set: (fn, ms) => {
      next += 1
      due.set(next, { at: now + ms, fn })
      return next
    },
    clear: (id) => void due.delete(id),
    now: () => now,
  }
  const pass = (ms: number) => {
    now += ms
    for (const [id, t] of due) {
      if (t.at > now) continue
      due.delete(id)
      t.fn()
    }
  }
  return { timers, pass, waiting: () => due.size }
}

describe('the toast’s time, which waits while it is held', () => {
  it('runs out once, when its time comes', () => {
    const { timers, pass } = fake()
    let done = 0
    holdable(8000, () => (done += 1), timers)
    pass(7999)
    assert.equal(done, 0)
    pass(1)
    assert.equal(done, 1)
    pass(8000)
    assert.equal(done, 1)
  })
  it('held, it keeps what was left however long; released, it runs that out', () => {
    const { timers, pass } = fake()
    let done = 0
    const clock = holdable(8000, () => (done += 1), timers)
    pass(5000)
    clock.hold()
    pass(60_000)
    assert.equal(done, 0)
    clock.release()
    pass(2999)
    assert.equal(done, 0)
    pass(1)
    assert.equal(done, 1)
  })
  it('a second hold or a release with nothing held changes nothing', () => {
    const { timers, pass, waiting } = fake()
    let done = 0
    const clock = holdable(8000, () => (done += 1), timers)
    clock.release()
    assert.equal(waiting(), 1)
    pass(3000)
    clock.hold()
    pass(1000)
    clock.hold()
    clock.release()
    clock.release()
    assert.equal(waiting(), 1)
    pass(5000)
    assert.equal(done, 1)
  })
  it('cancelled, running or held, it never ends; nor does it start again after it ended', () => {
    const { timers, pass, waiting } = fake()
    let done = 0
    const running = holdable(8000, () => (done += 1), timers)
    running.cancel()
    const held = holdable(8000, () => (done += 1), timers)
    held.hold()
    held.cancel()
    held.release()
    pass(20_000)
    assert.equal(done, 0)
    assert.equal(waiting(), 0)
    const ended = holdable(1000, () => (done += 1), timers)
    pass(1000)
    ended.hold()
    ended.release()
    pass(5000)
    assert.equal(done, 1)
  })
})
