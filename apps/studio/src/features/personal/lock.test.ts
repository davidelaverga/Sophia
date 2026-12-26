import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { asking, lockedBy, lockStore, OPEN, shownLock, storedLock } from './lock.ts'

const SCREEN = { locked: true, by: 'screen' } as const
const YOU = { locked: true, by: 'you' } as const

/** A browser's storage for one key, or one that throws on reads, on writes, or both. */
function storage(initial: string | null = null, fails: { read?: boolean; write?: boolean } = {}) {
  let value = initial
  return {
    get value() {
      return value
    },
    getItem: () => {
      if (fails.read) throw new Error('blocked')
      return value
    },
    setItem: (_key: string, next: string) => {
      if (fails.write) throw new Error('full')
      value = next
    },
    removeItem: () => {
      if (fails.write) throw new Error('full')
      value = null
    },
  }
}

describe('the personal padlock', () => {
  it('reads what the device stored: open, or shut by the person; a lock a call left before is open', () => {
    assert.deepEqual(storedLock(null), OPEN)
    assert.deepEqual(storedLock('room'), OPEN, 'a call no longer locks, and that lock was never the person’s')
    assert.deepEqual(storedLock('you'), YOU)
    assert.deepEqual(storedLock('locked'), YOU, 'as it was written before the reason was kept')
    assert.equal(lockedBy(OPEN), null)
    assert.equal(lockedBy(YOU), 'you')
  })

  it('shows the person’s padlock above a shared screen, and the share only while it lasts', () => {
    assert.deepEqual(shownLock(OPEN, false), OPEN)
    assert.deepEqual(shownLock(OPEN, true), SCREEN)
    assert.deepEqual(shownLock(YOU, true), YOU, 'locked by the person during a share: it stays theirs after it')
    assert.deepEqual(shownLock(YOU, false), YOU)
  })

  it('keeps the space shut while the tabs are asked whether one shares, and says nothing of why (Codex P1 on #631)', () => {
    const shown = shownLock(OPEN, 'asking')
    assert.equal(shown.locked, true, 'nothing personal is read or shown yet')
    assert.equal(asking(shown), true)
    assert.equal(lockedBy(shown), null, 'most often no screen is shared: the places do not say it is')
    assert.deepEqual(shownLock(YOU, 'asking'), YOU, 'the person’s padlock is said as before')
    assert.equal(asking(SCREEN), false)
  })

  it('keeps one stored value for every tab, and tells this tab’s readers of each change', () => {
    const kept = storage()
    const store = lockStore('k', kept)
    let told = 0
    const off = store.subscribe(() => {
      told += 1
    })
    store.write('you')
    assert.deepEqual([store.read(), kept.value, told], ['you', 'you', 1])
    store.write(null)
    assert.deepEqual([store.read(), kept.value, told], [null, null, 2])
    off()
    store.write('you')
    assert.equal(told, 2)
  })

  it('starts shut where the browser keeps nothing: the space never shows unasked', () => {
    const store = lockStore('k', storage(null, { read: true, write: true }))
    assert.equal(store.read(), 'you')
    store.write(null)
    assert.equal(store.read(), null, 'the person opened it for this page')
    assert.equal(lockStore('k', null).read(), 'you')
  })

  it('keeps its own last write for this page when storage refuses it', () => {
    const kept = storage(null, { write: true })
    const store = lockStore('k', kept)
    store.write('you')
    assert.deepEqual([store.read(), kept.value], ['you', null])
  })
})
