import assert from 'node:assert/strict'
import { test } from 'node:test'
import { atOf, footOf, hasAny, kindOf, nameFor, nameOf, newsOf, told, wentWell } from './live-board-says.ts'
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
  assert.equal(says({ ways: [way(true), way(false)] }, ['“Run” does nothing']), 'Not all of it is right yet.')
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

test('she is glad of what came out as it was meant to, and of nothing else', () => {
  assert.equal(wentWell(piece({ now: 0, versions: [version({ ways: [way(true), way(true)] })] })), true)
  assert.equal(wentWell(piece({ now: 0, versions: [version({ ways: [way(true), way(false)] })] })), false)
  assert.equal(wentWell(piece({ now: 0, versions: [version({ unchecked: 'No time' })] })), false)
  assert.equal(wentWell(piece({ now: 0, versions: [version()], lost: { why: 'It stopped' } })), false)
  assert.equal(wentWell(piece({ now: 0, versions: [version()], state: 'stopped' })), false)
  assert.equal(wentWell(piece({ kind: 'explain' })), true)
  assert.equal(wentWell(piece()), false)
})

test('what the board says is said as it is here', () => {
  const done = 'The report “Tides” is finished and waits in the project.'
  assert.equal(told(done, null), 'The report “Tides” is finished and waits below.')
  assert.equal(told(done, 'Gears'), 'The report “Tides” is finished and waits below.')
  assert.equal(told(done, 'Tides'), 'The report “Tides” is finished.')
  assert.equal(told('Its plan comes on the board first.', null), 'Its plan comes on the table first.')
})

test('of what was hardly begun nothing comes back', () => {
  assert.equal(hasAny({ id: '1', kind: 'explain', state: 'stopped', pages: { pages: [] } }), false)
  assert.equal(hasAny({ id: '1', kind: 'explain', state: 'ready', pages: { pages: [{}] } }), true)
  assert.equal(hasAny({ id: '1', kind: 'proto', state: 'stopped' }), false)
  assert.equal(hasAny({ id: '1', kind: 'proto', state: 'stopped', versions: [{}] }), true)
  assert.equal(hasAny({ id: '1', kind: 'report', state: 'ready', text: 'Tides' }), true)
})
const said = (why: string) => told(`That did not work. ${why}`, null)
test('what went wrong is told as anyone understands it, and no account is read out', () => {
  assert.equal(
    said("Cannot read properties of undefined (reading 'part')"),
    'That didn’t work. Nothing was changed. Try it once more, or say it another way.',
  )
  assert.match(
    said('decide 429: Rate limit reached for a-model in organization org-abc on tokens per min'),
    /too busy just now/u,
  )
  assert.doesNotMatch(said('decide 429: Rate limit reached for a-model in organization org-abc'), /org-|model/u)
  assert.match(said('decide 401: Incorrect API key provided: sk-abc'), /didn’t accept the key/u)
  assert.match(said('write: the answer broke off in the middle'), /broke off before it was finished/u)
  // What was written for people stays.
  assert.equal(said('This website cannot be found.'), 'That didn’t work. This website cannot be found.')
})
test('a file is called as the thing is, as any computer takes it', () => {
  assert.equal(nameFor('How a sailing boat sails'), 'How a sailing boat sails')
  assert.equal(nameFor('Package: Little / Metronome?'), 'Package Little Metronome')
  assert.equal(nameFor('???'), 'From Sophia')
})
