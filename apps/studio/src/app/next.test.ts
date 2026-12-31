import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { forgetNext, keptAfter, nextOn, NEXT_KEY, readNext, type Keeping } from './next.ts'

const memory = (start: Record<string, string> = {}): Keeping & { data: Map<string, string> } => {
  const data = new Map(Object.entries(start))
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  }
}

describe('the pilot flag (03_ARCHITECTURE section 3)', () => {
  it('is on only where the build makes it available and the browser keeps the preference', () => {
    assert.equal(nextOn('1', '', 'on'), true)
    assert.equal(nextOn('1', '?demo=1', 'on'), true)
    assert.equal(nextOn('1', '', null), false)
    assert.equal(nextOn('1', '', 'off'), false)
  })

  it('is off where the build does not make it available, whatever the address or the browser says', () => {
    assert.equal(nextOn(undefined, '', 'on'), false)
    assert.equal(nextOn('0', '', 'on'), false)
    assert.equal(nextOn(undefined, '?next=on', 'on'), false)
  })

  it('`next=off` always wins and only turns it off', () => {
    assert.equal(nextOn('1', '?next=off', 'on'), false)
    assert.equal(nextOn('1', '?demo=1&next=off&place=work', 'on'), false)
    assert.equal(nextOn('1', '?next=offline', 'on'), true)
    assert.equal(nextOn('1', '?next=off', null), false)
  })

  it('`?next=on` keeps the preference, but only where the build makes the pilot available', () => {
    assert.equal(keptAfter('1', '?next=on', null), 'on')
    assert.equal(keptAfter('1', '', 'on'), 'on')
    assert.equal(keptAfter('1', '', null), null)
    assert.equal(keptAfter(undefined, '?next=on', null), null)
    assert.equal(keptAfter('0', '?next=on', null), null)
  })

  it('`next=off` keeps nothing and drops nothing: it is for that page only', () => {
    assert.equal(keptAfter('1', '?next=off', 'on'), 'on')
    assert.equal(keptAfter('1', '?next=off', null), null)
  })
})

describe('reading the preference from the browser', () => {
  it('turns on from `?next=on` and keeps it for the next page', () => {
    const store = memory()
    assert.equal(readNext('1', '?next=on', store), true)
    assert.equal(store.data.get(NEXT_KEY), 'on')
    assert.equal(readNext('1', '', store), true)
  })

  it('writes nothing where the build does not make the pilot available', () => {
    const store = memory()
    assert.equal(readNext(undefined, '?next=on', store), false)
    assert.equal(store.data.size, 0)
  })

  it('`?next=off` shows today’s page and leaves the preference for the next one', () => {
    const store = memory({ [NEXT_KEY]: 'on' })
    assert.equal(readNext('1', '?next=off', store), false)
    assert.equal(store.data.get(NEXT_KEY), 'on')
    assert.equal(readNext('1', '', store), true)
  })

  it('is off when the storage is refused or missing', () => {
    const refusing: Keeping = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    }
    assert.equal(readNext('1', '?next=on', refusing), false)
    assert.equal(readNext('1', '?next=on', null), false)
  })

  it('lets the preference go, and survives a storage that refuses', () => {
    const store = memory({ [NEXT_KEY]: 'on' })
    forgetNext(store)
    assert.equal(readNext('1', '', store), false)
    assert.doesNotThrow(() =>
      forgetNext({
        getItem: () => null,
        setItem: () => undefined,
        removeItem: () => {
          throw new Error('blocked')
        },
      }),
    )
  })
})
