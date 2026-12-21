import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { heldFor } from './held.ts'

function setup() {
  const kept: string[] = []
  const seen: (readonly string[])[] = []
  let timers: { at: number; fn: () => void; off: boolean }[] = []
  let now = 0
  const held = heldFor({
    keep: (id) => void kept.push(id),
    onChange: (ids) => void seen.push(ids),
    holdMs: 6000,
    later: (fn, ms) => {
      const timer = { at: now + ms, fn, off: false }
      timers.push(timer)
      return timer
    },
    cancel: (timer) => {
      timer.off = true
    },
  })
  const wait = (ms: number) => {
    now += ms
    const due = timers.filter((t) => t.at <= now && !t.off)
    timers = timers.filter((t) => t.at > now)
    for (const t of due) t.fn()
  }
  return { held, kept, seen, wait, last: () => seen.at(-1) ?? [] }
}

describe('what is held before it is kept', () => {
  it('holds one for the whole time, then keeps it once', () => {
    const { held, kept, wait, last } = setup()
    held.hold('a')
    assert.deepEqual(last(), ['a'])
    wait(5999)
    assert.deepEqual(kept, [])
    wait(1)
    assert.deepEqual(kept, ['a'])
    assert.deepEqual(last(), [])
    wait(60_000)
    assert.deepEqual(kept, ['a'])
  })

  it('takes one back: nothing is kept, then or later', () => {
    const { held, kept, wait, last } = setup()
    held.hold('a')
    wait(3000)
    held.undo('a')
    assert.deepEqual(last(), [])
    wait(60_000)
    assert.deepEqual(kept, [])
  })

  it('after an Undo, a new hold has its whole time: the wait that was taken back keeps nothing early', () => {
    const { held, kept, wait } = setup()
    held.hold('a')
    wait(3000)
    held.undo('a')
    held.hold('a')
    wait(3000)
    assert.deepEqual(kept, [], 'three seconds into the second hold')
    wait(3000)
    assert.deepEqual(kept, ['a'])
  })

  it('a second press while held starts no second wait', () => {
    const { held, kept, wait } = setup()
    held.hold('a')
    wait(3000)
    held.hold('a')
    wait(3000)
    assert.deepEqual(kept, ['a'])
    wait(3000)
    assert.deepEqual(kept, ['a'])
  })

  it('leaving is not an Undo: everything still held is kept at once, and only that (Codex P2 on #666)', () => {
    const { held, kept, wait, last } = setup()
    held.hold('a')
    held.hold('b')
    held.hold('c')
    held.undo('b')
    wait(2000)
    held.flush()
    assert.deepEqual(kept, ['a', 'c'])
    assert.deepEqual(last(), [])
    wait(60_000)
    assert.deepEqual(kept, ['a', 'c'], 'kept once: the wait that was running keeps nothing again')
  })

  it('holds each on its own time', () => {
    const { held, kept, wait, last } = setup()
    held.hold('a')
    wait(4000)
    held.hold('b')
    wait(2000)
    assert.deepEqual(kept, ['a'])
    assert.deepEqual(last(), ['b'])
    wait(4000)
    assert.deepEqual(kept, ['a', 'b'])
  })
})
