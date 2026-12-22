import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deskOrder, isArranged, keepDesk, keepSpots, readDesk, readSpots, swapped } from './desk.ts'

const cards = (...ids: string[]) => ids.map((id) => ({ id }))
const ids = (list: readonly { id: string }[]) => list.map((c) => c.id).join(' ')

test('with nothing arranged the cards stand in Sophia’s order', () => {
  assert.equal(ids(deskOrder(cards('a', 'b', 'c'), [])), 'a b c')
  assert.equal(isArranged(cards('a', 'b', 'c'), []), false)
})

test('two cards the person swapped stand in each other’s place', () => {
  const kept = swapped(['a', 'b', 'c', 'd'], 'a', 'c')
  assert.deepEqual(kept, ['c', 'b', 'a', 'd'])
  assert.equal(ids(deskOrder(cards('a', 'b', 'c', 'd'), kept)), 'c b a d')
  assert.equal(isArranged(cards('a', 'b', 'c', 'd'), kept), true)
})

test('a card that arrives later takes the place its urgency gives it; the arranged ones keep their order', () => {
  // The person put c before a. A new, pressing x leads: it is not pushed behind their arrangement.
  assert.equal(ids(deskOrder(cards('x', 'a', 'b', 'c'), ['c', 'b', 'a'])), 'x c b a')
})

test('a card that left is no longer part of the arrangement', () => {
  assert.equal(ids(deskOrder(cards('a', 'b'), ['c', 'b', 'a'])), 'b a')
  assert.equal(isArranged(cards('a'), ['c', 'b', 'a']), false)
})

test('a swap that names a card that is not there changes nothing', () => {
  assert.deepEqual(swapped(['a', 'b'], 'a', 'z'), ['a', 'b'])
  assert.deepEqual(swapped(['a', 'b'], 'a', 'a'), ['a', 'b'])
})

test('the arrangement is kept by account, as ids only, and an unreadable one is none', () => {
  const kept = new Map<string, string>()
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  }
  keepDesk(storage, 'mara', ['b', 'a'])
  assert.deepEqual(readDesk(storage, 'mara'), ['b', 'a'])
  assert.deepEqual(readDesk(storage, 'someone-else'), [])
  keepDesk(storage, 'mara', [])
  assert.equal(kept.size, 0)
  kept.set('sophia.next.desk.v1.mara', '{not json')
  assert.deepEqual(readDesk(storage, 'mara'), [])
  kept.set('sophia.next.desk.v1.mara', '["a", 3, null]')
  assert.deepEqual(readDesk(storage, 'mara'), ['a'])
})

test('where a card was left is kept by account while it is in front, and nothing else is read as a place', () => {
  const kept = new Map<string, string>()
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  }
  assert.deepEqual(keepSpots(storage, 'mara', { a: { x: 0.2, y: 0.4 }, gone: { x: 1, y: 1 } }, ['a', 'b']), {
    a: { x: 0.2, y: 0.4 },
  })
  assert.deepEqual(readSpots(storage, 'mara'), { a: { x: 0.2, y: 0.4 } })
  assert.deepEqual(readSpots(storage, 'someone-else'), {})
  keepSpots(storage, 'mara', {}, [])
  assert.equal(kept.size, 0)
  const key = 'sophia.next.desk.spots.v1.mara'
  for (const [text, spots] of [
    ['{not json', {}],
    ['null', {}],
    ['{"a":{"x":4,"y":0},"b":{"x":0.5},"c":{"x":0.5,"y":0.5}}', { c: { x: 0.5, y: 0.5 } }],
  ] as const) {
    kept.set(key, text)
    assert.deepEqual(readSpots(storage, 'mara'), spots)
  }
})
