import assert from 'node:assert/strict'
import { test } from 'node:test'
import { atOf, footOf, kindOf, nameOf, newsOf } from './live-board-says.ts'
import type { Piece, PieceVersion } from './live-board-types.ts'

const piece = (is: Partial<Piece> = {}): Piece => ({
  id: 'piece-1',
  key: 'piece 1',
  kind: 'proto',
  title: '',
  words: 'two gears',
  state: 'ready',
  why: '',
  lines: [],
  directions: [],
  picked: null,
  versions: [],
  now: -1,
  changing: [],
  from: 0,
  ...is,
})
const way = (ok: boolean) => ({ ok, name: 'A way', steps: [] })
const version = (is: Partial<PieceVersion> = {}): PieceVersion => ({ said: 'The first version', body: '<p>', ...is })

test('each is called what it is until it has a name', () => {
  assert.equal(nameOf(piece()), 'A prototype')
  assert.equal(nameOf(piece({ lesson: true })), 'A lesson')
  assert.equal(nameOf(piece({ kind: 'page' })), 'A design')
  assert.equal(nameOf(piece({ title: 'Two gears' })), 'Two gears')
  assert.equal(kindOf(piece({ kind: 'explain' })), 'explanation')
})

test('only what was tried is said to work', () => {
  const says = (is: Partial<PieceVersion>, broken: string[] = []) => footOf(piece(), version(is), broken)
  assert.equal(says({}), '')
  assert.equal(says({ fresh: true }), 'You can try it already. I’m trying everything in it.')
  assert.equal(says({ unchecked: 'It broke off' }), 'You can try it. I couldn’t finish checking it.')
  assert.equal(says({ ways: [way(true)] }), 'The way through it works.')
  assert.equal(says({ ways: [way(true), way(true)] }), 'Both ways through it work.')
  assert.equal(says({ ways: [way(true), way(true), way(true)] }), 'All three ways through it work.')
  assert.equal(
    says({ ways: [way(true), way(false)] }, ['“Run” does nothing']),
    'Something doesn’t work yet: “Run” does nothing',
  )
})

test('what goes on with it is said, and that it stopped with why', () => {
  assert.equal(atOf(piece({ state: 'building' })), 'Building it')
  assert.equal(atOf(piece({ state: 'reading', reading: 'Opening example.org' })), 'Opening example.org')
  assert.equal(atOf(piece({ changing: [{ words: 'larger' }] })), 'Changing it')
  assert.equal(atOf(piece()), null)
  assert.equal(
    footOf(piece({ state: 'stopped', why: 'while building it. The key was refused.' }), null, []),
    'It stopped while building it. The key was refused.',
  )
})

test('put away it says by its name that she is at it, and that it is there until it was seen', () => {
  assert.deepEqual(newsOf(piece({ state: 'painting' }), false), { says: 'Painting it', isReady: false })
  assert.deepEqual(newsOf(piece(), false), { says: 'Ready', isReady: true })
  assert.equal(newsOf(piece(), true), null)
})
