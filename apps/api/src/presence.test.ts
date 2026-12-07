import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseProjectList } from '@sophia/contracts/validate'
import { EMPTY_ROOM, lookupAll, roomOf } from './presence.ts'

describe('a room as the Work list gives it (A73)', () => {
  it('names each person once, in order, a guest marked on their own entry, Sophia apart', () => {
    const room = roomOf([
      { name: 'Lucía', standing: 'editor' },
      { name: 'Sophia', standing: 'sophia' },
      { name: 'Lucía', standing: 'guest' },
      { name: '', standing: 'guest' },
      { name: 'Ana', standing: 'unknown' },
    ])
    assert.deepEqual(room, {
      people: ['Lucía', 'Lucía', 'Someone', 'Ana'],
      attendees: [
        { name: 'Lucía', guest: false },
        { name: 'Lucía', guest: true },
        { name: 'Someone', guest: true },
        { name: 'Ana', guest: false },
      ],
      sophia: true,
    })
  })

  it('keeps the cap of 100 and answers an empty or Sophia-only room with empty lists', () => {
    const many = Array.from({ length: 120 }, (_, i) => ({ name: `P${String(i)}`, standing: 'viewer' as const }))
    const capped = roomOf(many)
    assert.equal(capped?.people.length, 100)
    assert.deepEqual(capped?.attendees?.at(-1), { name: 'P99', guest: false })
    assert.deepEqual(roomOf([]), EMPTY_ROOM)
    assert.deepEqual(roomOf([{ name: 'Sophia', standing: 'sophia' }]), { ...EMPTY_ROOM, sophia: true })
  })

  it('reads through the contract with its attendees, and an older answer without them still reads', () => {
    const summary = { projectId: crypto.randomUUID(), title: 'Pilot', role: 'editor', members: 3, nextSession: null }
    const list = (room: unknown) => ({ projects: [{ ...summary, room, releases: [] }], personalEpoch: 0 })
    const room = roomOf([
      { name: 'Lucía', standing: 'editor' },
      { name: 'Lucía', standing: 'guest' },
    ])
    assert.deepEqual(parseProjectList(list(room)).projects[0]?.room, room)
    assert.deepEqual(parseProjectList(list({ people: ['Lucía'], sophia: false })).projects[0]?.room, {
      people: ['Lucía'],
      sophia: false,
    })
    assert.throws(() => parseProjectList(list({ people: [], sophia: false, attendees: [{ name: 'Lucía' }] })))
  })
})

describe('looking up who is in many rooms', () => {
  it('asks at most `limit` at a time, and answers in order', async () => {
    let now = 0
    let most = 0
    const lookup = async (room: number) => {
      now += 1
      most = Math.max(most, now)
      await new Promise((resolve) => setTimeout(resolve, 5))
      now -= 1
      return `room ${String(room)}`
    }
    const rooms = Array.from({ length: 20 }, (_, i) => i)
    const found = await lookupAll(rooms, 4, 10_000, lookup)
    assert.equal(most, 4)
    assert.deepEqual(
      found,
      rooms.map((r) => `room ${String(r)}`),
    )
  })

  it('asks nothing more once its time is up: the rest are unknown (null)', async () => {
    let clock = 0
    const asked: number[] = []
    const lookup = (room: number) => {
      asked.push(room)
      clock += 1000 // each answer takes a second
      return Promise.resolve(`room ${String(room)}`)
    }
    const found = await lookupAll([0, 1, 2, 3, 4], 1, 2500, lookup, () => clock)
    assert.deepEqual(asked, [0, 1, 2])
    assert.deepEqual(found, ['room 0', 'room 1', 'room 2', null, null])
  })
})
