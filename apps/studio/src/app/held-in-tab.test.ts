import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  clearExactHeld,
  draftsKey,
  heldKey,
  heldOnlyOf,
  keepHeld,
  keepTabDrafts,
  putTabDraftsBack,
  readHeld,
  retainExactHeld,
  readTabDrafts,
  tabDraftsOnlyOf,
  takeTabDrafts,
  type HeldAt,
} from './held-in-tab.ts'
import { nativeApprovalAt } from '../features/explore/native-approval-intent.ts'

/** A tab's session storage: what a reload of the page keeps. */
function tab() {
  const items = new Map<string, string>()
  return {
    items,
    storage: {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => void items.set(k, v),
      removeItem: (k: string) => void items.delete(k),
      key: (i: number) => [...items.keys()][i] ?? null,
      get length() {
        return items.size
      },
    },
  }
}

/** A browser that refuses storage: every call throws. */
const refusing = {
  getItem: () => {
    throw new Error('SecurityError')
  },
  setItem: () => {
    throw new Error('QuotaExceededError')
  },
  removeItem: () => {
    throw new Error('SecurityError')
  },
  key: () => {
    throw new Error('SecurityError')
  },
  get length(): number {
    throw new Error('SecurityError')
  },
}

const DAVIDE_TALK: HeldAt = { account: 'davide', part: 'talk', project: 'p1' }
const DAVIDE_ROOM: HeldAt = { account: 'davide', part: 'room', project: 'p1' }
const LUIS_TALK: HeldAt = { account: 'luis', part: 'talk', project: 'p1' }

describe('held writes kept in the tab', () => {
  it('keeps one per account, part and project, read back as kept; null lets it go', () => {
    const { storage, items } = tab()
    keepHeld(DAVIDE_TALK, { c1: { key: 'k1' } }, storage)
    keepHeld(DAVIDE_ROOM, { key: 'k2', text: 'room' }, storage)
    assert.deepEqual(readHeld(DAVIDE_TALK, storage), { c1: { key: 'k1' } })
    assert.deepEqual(readHeld(DAVIDE_ROOM, storage), { key: 'k2', text: 'room' })
    assert.equal(readHeld(LUIS_TALK, storage), null, 'another account’s is none of these')
    assert.equal(items.get(heldKey(DAVIDE_TALK)), JSON.stringify({ c1: { key: 'k1' } }))
    keepHeld(DAVIDE_TALK, null, storage)
    assert.equal(readHeld(DAVIDE_TALK, storage), null)
    assert.equal(items.has(heldKey(DAVIDE_TALK)), false)
  })

  it('names each scope whole, so no two share a key', () => {
    assert.notEqual(
      heldKey({ account: 'a b', part: 'talk', project: 'c' }),
      heldKey({ account: 'a', part: 'talk', project: 'b c' }),
    )
  })

  it('reads an unreadable entry as none', () => {
    const { storage } = tab()
    storage.setItem(heldKey(DAVIDE_TALK), '{not json')
    assert.equal(readHeld(DAVIDE_TALK, storage), null)
  })

  it('keeps only one account’s at a change of who is in, nobody’s at a sign-out, and nothing else of the tab’s', () => {
    const { storage, items } = tab()
    keepHeld(DAVIDE_TALK, { c1: {} }, storage)
    keepHeld(DAVIDE_ROOM, { key: 'k' }, storage)
    keepHeld(LUIS_TALK, { c2: {} }, storage)
    storage.setItem('sophia.review.proposal.v1:["davide","p1","g1"]', '{}')
    heldOnlyOf(undefined, storage)
    assert.equal(items.size, 4, 'while who is in is found out, nothing goes')
    heldOnlyOf('davide', storage)
    assert.deepEqual([...items.keys()].toSorted(), [
      heldKey(DAVIDE_ROOM),
      heldKey(DAVIDE_TALK),
      'sophia.review.proposal.v1:["davide","p1","g1"]',
    ])
    heldOnlyOf(null, storage)
    assert.deepEqual([...items.keys()], ['sophia.review.proposal.v1:["davide","p1","g1"]'])
  })

  it('throws nothing where the browser refuses storage', () => {
    assert.doesNotThrow(() => keepHeld(DAVIDE_TALK, { c1: {} }, refusing))
    assert.equal(readHeld(DAVIDE_TALK, refusing), null)
    assert.doesNotThrow(() => heldOnlyOf(null, refusing))
  })

  it('keeps nothing where there is no storage at all', () => {
    assert.doesNotThrow(() => keepHeld(DAVIDE_TALK, { c1: {} }, null))
    assert.equal(readHeld(DAVIDE_TALK, null), null)
  })
})

describe('recoverable native approval intents', () => {
  const who = { account: 'davide', actorId: 'actor-a', projectId: 'project', sessionId: 'session' }
  const version = { id: 'b2', manifestSha256: 'a'.repeat(64), entrySha256: 'b'.repeat(64) }
  const at = nativeApprovalAt(who, version)
  const intent = {
    key: 'first-approval',
    args: {
      prototypeVersionId: version.id,
      expectedManifestDigest: version.manifestSha256,
      expectedSessionRevision: 1,
      acceptanceCriteria: ['Only the chief engineer may sign.'],
      viewId: 'c'.repeat(64),
    },
  }

  it('retains the request only for the same actor and exact version and protects it against replacement', () => {
    const { storage } = tab()
    assert.equal(retainExactHeld(at, intent, storage), 'retained')
    assert.equal(retainExactHeld(at, { ...intent, key: 'second-approval' }, storage), 'occupied')
    assert.deepEqual(readHeld(at, storage), intent)
    for (const foreign of [
      nativeApprovalAt({ ...who, account: 'another-account' }, version),
      nativeApprovalAt({ ...who, actorId: 'another-actor' }, version),
      nativeApprovalAt({ ...who, sessionId: 'another-session' }, version),
      nativeApprovalAt({ ...who, projectId: 'another-project' }, version),
      nativeApprovalAt(who, { ...version, id: 'b1' }),
      nativeApprovalAt(who, { ...version, manifestSha256: 'd'.repeat(64) }),
      nativeApprovalAt(who, { ...version, entrySha256: 'e'.repeat(64) }),
    ]) {
      assert.equal(readHeld(foreign, storage), null)
    }
  })

  it('settles only the exact scoped key and body and preserves a newer held intent', () => {
    const { storage } = tab()
    const newer = {
      key: 'second-approval',
      args: { ...intent.args, acceptanceCriteria: ['Use the revised criteria.'] },
    }
    const foreign = nativeApprovalAt({ ...who, actorId: 'another-actor' }, version)
    assert.equal(retainExactHeld(at, intent, storage), 'retained')
    assert.equal(clearExactHeld(foreign, intent, storage), false)
    assert.equal(clearExactHeld(at, { ...intent, args: newer.args }, storage), false)
    assert.deepEqual(readHeld(at, storage), intent)
    assert.equal(clearExactHeld(at, intent, storage), true)
    assert.equal(retainExactHeld(at, newer, storage), 'retained')
    assert.equal(clearExactHeld(at, intent, storage), false)
    assert.deepEqual(readHeld(at, storage), newer)
    assert.equal(clearExactHeld(at, newer, storage), true)
    assert.equal(readHeld(at, storage), null)
  })

  it('requires both the write and the exact readback', () => {
    const { storage } = tab()
    assert.equal(retainExactHeld(at, intent, null), 'unavailable')
    assert.equal(retainExactHeld(at, intent, refusing), 'unavailable')
    assert.equal(
      retainExactHeld(at, intent, {
        ...storage,
        setItem: () => {
          throw new Error('QuotaExceededError')
        },
      }),
      'unavailable',
    )
    assert.equal(retainExactHeld(at, intent, { ...storage, getItem: () => null }), 'unavailable')
    assert.equal(readHeld(at, storage), null)
    assert.equal(retainExactHeld(at, intent, storage), 'retained')
  })
})

describe('unsent words kept in the tab (drafts-survive-reload.md)', () => {
  it('keeps them per account, part and project, apart from the held writes', () => {
    const { storage, items } = tab()
    keepTabDrafts(DAVIDE_ROOM, 'half a thought', storage)
    keepHeld(DAVIDE_ROOM, { key: 'k2', text: 'room' }, storage)
    assert.notEqual(draftsKey(DAVIDE_ROOM), heldKey(DAVIDE_ROOM))
    assert.equal(readTabDrafts(DAVIDE_ROOM, storage), 'half a thought')
    assert.equal(readTabDrafts(LUIS_TALK, storage), null)
    keepTabDrafts(DAVIDE_ROOM, null, storage)
    assert.deepEqual([...items.keys()], [heldKey(DAVIDE_ROOM)])
  })

  it('keeps only one account’s, nobody’s at a sign-out, says whether words went, and leaves the held writes', () => {
    const { storage, items } = tab()
    keepTabDrafts(DAVIDE_TALK, { c1: { text: 'mine', askSophia: true } }, storage)
    keepTabDrafts(LUIS_TALK, { c1: { text: 'his', askSophia: false } }, storage)
    keepHeld(LUIS_TALK, { c1: {} }, storage)
    assert.equal(tabDraftsOnlyOf(undefined, storage), false, 'while who is in is found out, nothing goes')
    assert.equal(items.size, 3)
    assert.equal(tabDraftsOnlyOf('davide', storage), true)
    assert.deepEqual([...items.keys()].toSorted(), [draftsKey(DAVIDE_TALK), heldKey(LUIS_TALK)])
    assert.equal(tabDraftsOnlyOf(null, storage), true)
    assert.equal(tabDraftsOnlyOf(null, storage), false, 'nothing left to go')
    assert.deepEqual([...items.keys()], [heldKey(LUIS_TALK)])
  })

  it('throws nothing where the browser refuses storage', () => {
    assert.doesNotThrow(() => keepTabDrafts(DAVIDE_TALK, 'words', refusing))
    assert.equal(readTabDrafts(DAVIDE_TALK, refusing), null)
    assert.equal(tabDraftsOnlyOf(null, refusing), false)
  })
})

describe('a sign-out that fails keeps the words it took (drafts-survive-reload.md)', () => {
  it('takes every account’s words and nothing else, and puts them back as they were', () => {
    const { storage, items } = tab()
    keepTabDrafts(DAVIDE_ROOM, 'half a thought', storage)
    keepTabDrafts(LUIS_TALK, { c1: { text: 'his', askSophia: true } }, storage)
    keepHeld(DAVIDE_ROOM, { key: 'k' }, storage)
    const taken = takeTabDrafts(storage)
    assert.deepEqual([...items.keys()], [heldKey(DAVIDE_ROOM)])
    assert.deepEqual(Object.keys(taken).toSorted(), [draftsKey(DAVIDE_ROOM), draftsKey(LUIS_TALK)].toSorted())
    putTabDraftsBack(taken, storage)
    assert.equal(readTabDrafts(DAVIDE_ROOM, storage), 'half a thought')
    assert.deepEqual(readTabDrafts(LUIS_TALK, storage), { c1: { text: 'his', askSophia: true } })
  })

  it('takes nothing and throws nothing where the browser refuses storage', () => {
    assert.deepEqual(takeTabDrafts(refusing), {})
    assert.doesNotThrow(() => putTabDraftsBack({ [draftsKey(DAVIDE_ROOM)]: '"words"' }, refusing))
  })
})
