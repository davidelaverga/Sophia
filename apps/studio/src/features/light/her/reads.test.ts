import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { readsNow, readsOf } from './reads.ts'

type Read = Parameters<typeof readsOf>[0][number]
const read = (queryHash: string, state: Partial<Read['state']>, seen = 1): Read => ({
  queryHash,
  getObserversCount: () => seen,
  state: { data: undefined, status: 'pending', fetchStatus: 'idle', error: null, ...state },
})
const down = Object.assign(new Error('x'), { status: 503 })
const no = Object.assign(new Error('x'), { status: 403 })
const none = Object.assign(new Error('x'), { status: 501 })

const is = (...all: Read[]) => readsOf(all, new Set()).reading

describe('what the page still has to read', () => {
  it('is what is on the page and isn’t here yet, and not what is only read again', () => {
    assert.equal(is(read('a', { fetchStatus: 'fetching' })), true)
    assert.equal(is(read('a', { fetchStatus: 'fetching' }, 0)), false)
    assert.equal(is(read('a', { data: 1, status: 'success', fetchStatus: 'fetching' })), false)
    assert.equal(is(read('a', {})), false)
  })
  it('couldn’t be read where nobody answered, and a refusal is an answer', () => {
    const lost = new Set<string>()
    assert.deepEqual(readsOf([read('a', { status: 'error', error: no })], lost), {
      reading: false,
      failed: false,
      missing: false,
      recovered: 0,
    })
    assert.equal(readsOf([read('a', { status: 'error', error: down })], lost).failed, true)
    assert.equal(readsOf([read('b', { status: 'error', error: new TypeError('Failed to fetch') })], lost).failed, true)
  })
  it('isn’t missed where the server has no such thing, nor where what came can’t be read', () => {
    for (const error of [none, new Error('Not what was expected')])
      assert.equal(readsOf([read('a', { status: 'error', error })], new Set()).failed, false)
  })
  it('is missing while it is read again, and well once it is here: once', () => {
    const lost = new Set<string>()
    const failed = read('a', { status: 'error', error: down })
    assert.equal(readsOf([failed], lost).missing, true)
    const again = readsOf([read('a', { status: 'error', error: down, fetchStatus: 'fetching' })], lost)
    assert.deepEqual([again.reading, again.failed, again.missing], [true, false, true])
    const here = read('a', { data: 1, status: 'success' })
    assert.equal(readsOf([here], lost).recovered, 1)
    assert.equal(readsOf([here], lost).recovered, 0)
  })
  it('nobody looks at it any more: it isn’t missed, nor is it good news', () => {
    const lost = new Set<string>()
    readsOf([read('a', { status: 'error', error: down })], lost)
    assert.equal(readsOf([], lost).missing, false)
    assert.equal(readsOf([read('a', { data: 1, status: 'success' })], lost).recovered, 0)
  })
})

describe('trying again', () => {
  it('asks at this moment, though it waits between two tries of its own', async () => {
    const client = new QueryClient()
    let [asked, well] = [0, false]
    const seen = new QueryObserver(client, {
      queryKey: ['a'],
      queryFn: () => {
        asked += 1
        return well ? Promise.resolve('here') : Promise.reject(down)
      },
      retry: 3,
      retryDelay: 1500,
    })
    const stops = seen.subscribe(() => undefined)
    await new Promise((goes) => setTimeout(goes, 20))
    // It has failed once and waits to ask again.
    assert.equal(asked, 1)
    well = true
    await readsNow(client)
    assert.deepEqual([asked, seen.getCurrentResult().data], [2, 'here'])
    stops()
    client.clear()
  })
})
