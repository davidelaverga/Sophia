import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PlanBlock } from './live-ask.ts'
import { legsOf, stopCalled, withLegs } from './live-legs.ts'

const drive: PlanBlock = {
  id: 'b1',
  name: 'Drive to Ancona',
  note: '465 km, with a 45-minute stop',
  kind: 'there',
  by: 'car',
  look: 'own',
  day: 0,
  from: 12.75,
  len: 5.75,
  place: null,
  state: 'looked',
  open: null,
  source: 'https://www.google.com/maps',
  stops: [{ name: 'Lunch', place: 'Area Esino Est', after: 1.5, len: 0.75, source: 'https://example.org/esino' }],
}

void test('a drive with a lunch in it is a drive, the lunch, and the drive on, one after another', () => {
  const its = withLegs([drive])
  assert.deepEqual(
    its.map(({ id, name, kind, from, len }) => [id, name, kind, from, len]),
    [
      ['b1', 'Drive to Area Esino Est', 'there', 12.75, 1.5],
      ['b1-stop1', 'Lunch at Area Esino Est', 'thing', 14.25, 0.75],
      ['b1-on1', 'Drive on to Ancona', 'there', 15, 3.5],
    ],
  )
  assert.equal(its[1]?.look, 'eat')
  assert.equal(its[1]?.source, 'https://example.org/esino')
  assert.equal(its.at(-1)?.note, drive.note)
})

void test('two stops, and one right where they set off or get there', () => {
  const two = legsOf({
    ...drive,
    kind: 'back',
    name: 'Way home',
    stops: [
      { name: 'Coffee', place: 'Bologna', after: 1, len: 0.5, source: '' },
      { name: 'Break', place: 'Turin', after: 3, len: 0.5, source: '' },
    ],
  })
  assert.deepEqual(
    two.map(({ leg, b }) => [leg, b.name, b.from]),
    [
      ['', 'Drive to Bologna', 12.75],
      ['stop1', 'Coffee at Bologna', 13.75],
      ['on1', 'Drive to Turin', 14.25],
      ['stop2', 'Break at Turin', 15.75],
      ['on2', 'Drive on home', 16.25],
    ],
  )
})

void test('without a stop a way is itself', () => {
  const { stops: _stops, ...plain } = drive
  assert.deepEqual(withLegs([plain]), [plain])
  assert.equal(stopCalled({ name: 'Lunch at Area Esino Est', place: 'Area Esino Est' }), 'Lunch at Area Esino Est')
  assert.equal(stopCalled({ name: 'Break', place: '' }), 'Break')
})
