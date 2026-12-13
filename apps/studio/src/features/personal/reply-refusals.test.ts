import assert from 'node:assert/strict'
import { it } from 'node:test'
import { replyRefusals } from './reply-refusals.ts'

function tab() {
  const entries = new Map<string, string>()
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, marker: string) => entries.set(key, marker),
    removeItem: (key: string) => entries.delete(key),
  }
}

it('restores a refusal only for the same tab, account, Personal epoch and turn', () => {
  const first = tab()
  replyRefusals('owner-a', 0, () => first).remember('turn')
  const same = replyRefusals('owner-a', 0, () => first)
  assert.ok(same.read('turn'))
  assert.equal(same.read('other-turn'), null)
  assert.equal(replyRefusals('owner-a', 1, () => first).read('turn'), null)
  assert.equal(replyRefusals('owner-a', undefined, () => first).read('turn'), null)
  assert.equal(replyRefusals('owner-b', 0, () => first).read('turn'), null)
  assert.equal(replyRefusals('owner-a', 0, () => tab()).read('turn'), null)
})

it('a formerly available read cannot remove a newer refusal for the same row', () => {
  const storage = tab()
  const refused = replyRefusals('owner', 1, () => storage)
  refused.remember('turn')
  const observed = refused.read('turn')
  refused.remember('turn')
  assert.equal(refused.clear('turn', observed), false)
  const current = refused.read('turn')
  assert.ok(current)
  assert.notEqual(current, observed)
  assert.equal(refused.clear('turn', current), true)
  assert.equal(refused.read('turn'), null)
})

it('blocked tab storage leaves availability and mounted refusals to the caller', () => {
  const refused = replyRefusals('owner', 1, () => {
    throw new Error('Storage disabled')
  })
  refused.remember('turn')
  assert.equal(refused.read('turn'), null)
  assert.equal(refused.clear('turn', null), true)
})
