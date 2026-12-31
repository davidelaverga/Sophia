import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NIGHT, putOn, ROOM_LOOK, type Root } from './wear.ts'

/** A root that counts what is written to it, as the page's watcher would be woken by each write. */
function root(theme?: string) {
  const held: Record<string, string | undefined> = theme === undefined ? {} : { theme }
  let writes = 0
  const dataset = new Proxy(held, {
    set(target, key, value: string) {
      writes += 1
      return Reflect.set(target, key, value)
    },
  })
  const page: Root = {
    dataset,
    setAttribute(name, value) {
      writes += 1
      if (name === ROOM_LOOK) held['nextRoom'] = value
      if (name === NIGHT) held['night'] = value
    },
    removeAttribute(name) {
      writes += 1
      if (name === NIGHT) held['night'] = undefined
    },
  }
  return { page, held, writes: () => writes }
}

test('a dark room is marked and put on paper', () => {
  const { page, held } = root()
  putOn(page)
  assert.equal(held['theme'], 'light')
  assert.equal(held['nextRoom'], '')
})

test('a page already wearing it is written to no more, so the watcher that calls it again comes to rest', () => {
  const { page, writes } = root('light')
  putOn(page)
  assert.equal(writes(), 1)
  putOn(page)
  assert.equal(writes(), 1)
})

test('at night it says so, once, and by day it doesn’t', () => {
  const { page, held, writes } = root('light')
  putOn(page, true)
  putOn(page, true)
  assert.deepEqual([held['night'], writes()], ['', 2])
  putOn(page, false)
  assert.deepEqual([held['night'], writes()], [undefined, 3])
})
