// How a room is furnished (office.ts): a project's own until someone chooses, and only what is still known of what was kept.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { CHAIRS, MEETING, neededFor, officeFor, OWN, readOffice, tintOf, WALLS } from './office.ts'

describe('a room as it comes', () => {
  it('is always the same one for a project, and every building is used', () => {
    const ids = Array.from({ length: 60 }, (_, i) => `00000000-0000-4000-8000-0000000000${String(i + 10)}`)
    assert.deepEqual(ids.map(officeFor), ids.map(officeFor))
    for (const one of MEETING) assert.ok(ids.filter((id) => officeFor(id).building === one).length > 8, one)
  })
  it('is one’s own study before them', () => assert.equal(officeFor(OWN).building, 'study'))
})

describe('a room as someone has it', () => {
  it('has the chairs of one and the table of another', () => {
    const is = readOffice({ building: 'garden', table: 'ash', chairs: 'library', cloth: 2, walls: null }, 'a')
    assert.deepEqual(neededFor(is).toSorted(), ['ash', 'garden', 'library'])
  })
  it('leaves out what isn’t known', () => {
    const is = readOffice({ building: 'castle', table: 7, chairs: 'garden', cloth: 99, walls: -1 }, 'a')
    assert.deepEqual(is, { ...officeFor('a'), chairs: 'garden' })
    assert.deepEqual(readOffice('no', 'a'), officeFor('a'))
  })
  it('never makes a study a meeting room', () => {
    assert.equal(readOffice({ building: 'garden' }, OWN).building, 'study')
  })
})

describe('a colour', () => {
  it('is as it was made until one is picked', () => assert.deepEqual(tintOf('walls', 'ash', null), [1, 1, 1]))
  it('comes to the same on any of them', () => {
    const made = { ash: [0.74, 0.7, 0.65], library: [0.365, 0.155, 0.068] } as const
    for (let i = 0; i < CHAIRS.length; i += 1)
      for (let c = 0; c < 3; c += 1) {
        const on = (b: 'ash' | 'library') => (tintOf('cloth', b, i)[c] ?? 0) * (made[b][c] ?? 0)
        assert.ok(Math.abs(on('ash') - on('library')) < 1e-9)
      }
    assert.ok(WALLS.length > 0)
  })
})
