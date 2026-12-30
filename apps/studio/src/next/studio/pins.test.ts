import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  askedFrom,
  drawn,
  keepPins,
  loadPins,
  numbered,
  pinsKey,
  pinWordsAllowed,
  placeOf,
  placeWords,
  readPins,
  withPin,
  PINS_MOST,
  type Pin,
} from './pins.ts'

const pin = (over: Partial<Pin> = {}): Pin => ({
  id: 'p1',
  versionId: 'b1',
  outputChecksum: 'aaa',
  elementId: 'note',
  words: 'Make the note field required',
  author: 'You',
  at: '2026-12-18T09:00:00.000Z',
  ...over,
})

test('a pin is here only on the same version in the same render', () => {
  assert.equal(placeOf(pin(), { versionId: 'b1', outputChecksum: 'aaa' }), 'here')
  assert.equal(placeOf(pin(), { versionId: 'b2', outputChecksum: 'aaa' }), 'elsewhere')
  assert.equal(placeOf(pin(), { versionId: 'b2', outputChecksum: 'bbb' }), 'elsewhere')
  assert.equal(placeOf(pin(), { versionId: 'b1', outputChecksum: 'bbb' }), 'stale')
})

test('a pin made on B1 is said to be on B1 while B2 is on screen, and is not drawn on B2', () => {
  const all = numbered([pin(), pin({ id: 'p2', versionId: 'b2', outputChecksum: 'bbb' })], {
    versionId: 'b2',
    outputChecksum: 'bbb',
  })
  assert.deepEqual(
    all.map((n) => [n.index, n.place]),
    [
      [1, 'elsewhere'],
      [2, 'here'],
    ],
  )
  assert.deepEqual(
    drawn(all).map((n) => n.pin.id),
    ['p2'],
  )
  assert.equal(placeWords('elsewhere', 'B1'), 'on B1')
})

test('a pin whose render changed is stale in words, is never drawn and is not asked from', () => {
  const viewed = { versionId: 'b1', outputChecksum: 'changed' }
  const all = numbered([pin()], viewed)
  assert.equal(all[0]?.place, 'stale')
  assert.deepEqual(drawn(all), [])
  assert.deepEqual(askedFrom([pin()], viewed), [])
  assert.match(placeWords('stale', 'B1'), /stale/)
})

test('numbers follow the order pinned, whatever is on screen', () => {
  const pins = [pin(), pin({ id: 'p2', versionId: 'b2' }), pin({ id: 'p3' })]
  const onB1 = numbered(pins, { versionId: 'b1', outputChecksum: 'aaa' }).map((n) => n.index)
  const onB2 = numbered(pins, { versionId: 'b2', outputChecksum: 'aaa' }).map((n) => n.index)
  assert.deepEqual(onB1, [1, 2, 3])
  assert.deepEqual(onB2, onB1)
})

test('what the device kept is read defensively', () => {
  assert.deepEqual(readPins(null), [])
  assert.deepEqual(readPins('{'), [])
  assert.deepEqual(readPins('{"a":1}'), [])
  const raw = JSON.stringify([
    pin(),
    pin(),
    { id: 'x' },
    pin({ id: 'p2', words: '   ' }),
    pin({ id: 'p3', at: 'never' }),
  ])
  assert.deepEqual(readPins(raw), [pin()])
})

test('words: something, and no more than a note shows', () => {
  assert.equal(pinWordsAllowed('  '), false)
  assert.equal(pinWordsAllowed('ok'), true)
  assert.equal(pinWordsAllowed('x'.repeat(501)), false)
})

test('a pin is added once, and never past the most kept', () => {
  assert.equal(withPin([pin()], pin()).length, 1)
  assert.equal(withPin([pin()], pin({ id: 'p2' })).length, 2)
  const full = Array.from({ length: PINS_MOST }, (_, i) => pin({ id: `p${String(i)}` }))
  assert.equal(withPin(full, pin({ id: 'new' })).length, PINS_MOST)
})

test('pins are kept per account and project, and a storage that refuses says so', () => {
  const held = new Map<string, string>()
  const store = { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => void held.set(k, v) }
  assert.equal(keepPins(store, pinsKey('mara', 'p', 's'), [pin()]), true)
  assert.deepEqual(loadPins(store, pinsKey('mara', 'p', 's')), [pin()])
  assert.deepEqual(loadPins(store, pinsKey('noor', 'p', 's')), [])
  assert.deepEqual(loadPins(store, pinsKey('mara', 'q', 's')), [])
  // Another design of the same project: its pins are its own, never listed here as lost.
  assert.deepEqual(loadPins(store, pinsKey('mara', 'p', 't')), [])
  const refusing = {
    getItem: () => {
      throw new Error('refused')
    },
    setItem: () => {
      throw new Error('refused')
    },
  }
  assert.equal(keepPins(refusing, 'k', [pin()]), false)
  assert.deepEqual(loadPins(refusing, 'k'), [])
  assert.equal(keepPins(null, 'k', [pin()]), false)
})
