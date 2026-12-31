import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { EXPIRED_KEEP_MS, keepLetGo, LET_GO_KEY, letGoKey, phase, phaseOf, readLetGo, storeIn } from './expired.ts'
import { NOW, need, project, at } from './test-support.ts'
import { toCandidates } from './to-candidates.ts'
import type { Candidate } from './candidates.ts'

const one = (over: Parameters<typeof need>[0]): Candidate => {
  const c = toCandidates([need(over)], [project()], NOW, 'simulated').candidates[0]
  assert.ok(c)
  return c
}
const none = new Set<string>()
const decision = (expiresAt: string | null) => one({ id: 'decision:d', kind: 'decision', expiresAt })
const deadline = NOW - 1000

describe('what has expired', () => {
  it('is active before the deadline and at it, expired just after', () => {
    const c = decision(new Date(deadline).toISOString())
    assert.equal(phaseOf(c, deadline - 1, none), 'active')
    assert.equal(phaseOf(c, deadline, none), 'active')
    assert.equal(phaseOf(c, deadline + 1, none), 'expired')
  })

  it('is kept for 3 days after the deadline and gone after', () => {
    const c = decision(new Date(deadline).toISOString())
    assert.equal(phaseOf(c, deadline + EXPIRED_KEEP_MS, none), 'expired')
    assert.equal(phaseOf(c, deadline + EXPIRED_KEEP_MS + 1, none), 'gone')
  })

  it('is gone once the person lets it go, only when it has expired', () => {
    const c = decision(at(-120))
    assert.equal(phaseOf(c, NOW, new Set([c.id])), 'gone')
    const live = decision(at(30))
    assert.equal(phaseOf(live, NOW, new Set([live.id])), 'active')
  })

  it('never expires a need with no deadline or one of an unknown kind', () => {
    assert.equal(phaseOf(decision(null), NOW + 100 * EXPIRED_KEEP_MS, none), 'active')
    const odd = one({ id: 'x', kind: 'poll', expiresAt: at(-60 * 24 * 10) })
    assert.equal(phaseOf(odd, NOW, none), 'active')
  })

  it('sorts a set into active, expired (latest first) and gone', () => {
    const a = decision(at(10))
    const e1 = one({ id: 'decision:e1', kind: 'decision', expiresAt: at(-120) })
    const e2 = one({ id: 'decision:e2', kind: 'decision', expiresAt: at(-10) })
    const g = one({ id: 'decision:g', kind: 'decision', expiresAt: at(-5 * 24 * 60) })
    const p = phase([a, e1, e2, g], NOW, none)
    assert.deepEqual([p.active.length, p.gone.length], [1, 1])
    assert.deepEqual(
      p.expired.map((c) => c.id),
      [e2.id, e1.id],
    )
  })
})

const memory = () => {
  const kept = new Map<string, string>()
  return { kept, store: storeIn({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) }) }
}

describe('letting one go', () => {
  it('keeps the ids under one key and reads them back', () => {
    const { kept, store } = memory()
    keepLetGo(store, 'a')
    keepLetGo(store, 'b')
    keepLetGo(store, 'a')
    assert.deepEqual([...kept.keys()], [LET_GO_KEY])
    assert.deepEqual([...readLetGo(store)], ['b', 'a'])
  })
  it('reads garbage as none, and survives a store that will not write', () => {
    assert.equal(readLetGo({ read: () => '{not json', write: () => undefined }).size, 0)
    assert.equal(readLetGo({ read: () => '{"a":1}', write: () => undefined }).size, 0)
    const full = {
      read: () => null,
      write: () => {
        throw new Error('quota')
      },
    }
    assert.deepEqual([...keepLetGo(full, 'z')], ['z'])
  })
})

describe('what is let go is kept for one account', () => {
  it('under its own key: another account on the same browser never reads it', () => {
    const shelf = new Map<string, string>()
    const storage = {
      getItem: (k: string) => shelf.get(k) ?? null,
      setItem: (k: string, v: string) => void shelf.set(k, v),
    }
    keepLetGo(storeIn(storage, letGoKey('mara')), 'decision:a')
    assert.deepEqual([...readLetGo(storeIn(storage, letGoKey('mara')))], ['decision:a'])
    assert.deepEqual([...readLetGo(storeIn(storage, letGoKey('ines')))], [])
    assert.deepEqual([...shelf.keys()], [`${LET_GO_KEY}.mara`])
  })
})
