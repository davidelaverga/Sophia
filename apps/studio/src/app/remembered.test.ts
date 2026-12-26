import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { askedToRemember, askToRemember, forgetRemembered, remembered, rememberIfAsked, veiled } from './remembered.ts'

const kept = new Map<string, string>()
const store = {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => void kept.set(key, value),
  removeItem: (key: string) => void kept.delete(key),
}
const refuses = () => {
  throw new Error('refused')
}
const tokenOf = (sub: string) => `x.${btoa(JSON.stringify({ sub }))}.y`
const mara = { name: 'mara@company.com', token: tokenOf('a1') }

describe('who this device remembers', () => {
  beforeEach(() => kept.clear())

  it('is nobody who didn’t ask for it', () => {
    rememberIfAsked(mara, 'Mara', store)
    assert.equal(remembered(store), null)
    assert.equal(kept.size, 0)
  })

  it('is whoever asked, once they are in, and what they asked is then done with', () => {
    askToRemember(true, store)
    assert.equal(remembered(store), null)
    rememberIfAsked(mara, 'Mara', store)
    assert.deepEqual(remembered(store), { account: 'a1', email: 'mara@company.com', name: 'Mara' })
    assert.equal(askedToRemember(store), false)
  })

  it('is as they are now each time they come in, and stays them when someone else does', () => {
    askToRemember(true, store)
    rememberIfAsked(mara, 'Mara', store)
    rememberIfAsked({ ...mara, name: 'mara@new.com' }, 'Mara', store)
    assert.equal(remembered(store)?.email, 'mara@new.com')
    rememberIfAsked({ name: 'leo@company.com', token: tokenOf('b2') }, 'Leo', store)
    assert.equal(remembered(store)?.name, 'Mara')
  })

  it('is nobody again as they say it isn’t them, or having thought better of it', () => {
    askToRemember(true, store)
    askToRemember(false, store)
    rememberIfAsked(mara, 'Mara', store)
    assert.equal(remembered(store), null)
    askToRemember(true, store)
    rememberIfAsked(mara, 'Mara', store)
    forgetRemembered(store)
    assert.equal(remembered(store), null)
  })

  it('is nobody where what is kept can’t be read, or storage refuses', () => {
    kept.set('sophia.remembered.v1', '{"account":1}')
    assert.equal(remembered(store), null)
    kept.set('sophia.remembered.v1', 'not json')
    assert.equal(remembered(store), null)
    const closed = { getItem: refuses, setItem: refuses, removeItem: refuses }
    assert.equal(remembered(closed), null)
    assert.doesNotThrow(() => rememberIfAsked(mara, 'Mara', closed))
  })

  it('has its address seen only in part', () => {
    assert.equal(veiled('mara@company.com'), 'm•••@company.com')
    assert.equal(veiled('no address'), 'no address')
  })
})
