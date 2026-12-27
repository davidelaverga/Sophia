// The people at the table (people-view.ts, scene/crowd.ts): who has a place, what is said of them, and that a light is
// someone's voice and nothing else.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { RoomParticipant } from '../voice/room-view.ts'
import { READING, UNKNOWN } from '../voice/room-presence.ts'
import { keepFigure } from '../figure/kept.ts'
import type { Look } from '../figure/look.ts'
import { asFigure, MOST, seatsOf } from './people-view.ts'
import { crowdOn, type Person } from './scene/crowd.ts'

const person = (identity: string, name: string, over: Partial<RoomParticipant> = {}): RoomParticipant => ({
  identity,
  name,
  speaking: false,
  micOn: true,
  cameraOn: false,
  screenOn: false,
  local: false,
  standing: 'editor',
  ...over,
})
const listed = (...people: { name: string; guest: boolean }[]) => ({
  known: true as const,
  people,
  sophia: false,
  words: null,
})

const at = (id: string, x: number, voice = () => 0): Person => ({ id, x, y: 800, r: 17, voice })

describe('who sits at the table', () => {
  it('has a place for everyone in the call, this person among them, and says what sets each apart', () => {
    const { seats, more } = seatsOf(
      [
        person('b', 'Noor Haddad', { speaking: true }),
        person('a', 'Luis', { local: true, micOn: false }),
        person('c', 'Ana', { standing: 'guest', handRaised: true }),
      ],
      UNKNOWN,
      'me',
    )
    assert.deepEqual(
      seats.map((s) => [s.name, s.you, s.speaking, s.muted, s.line]),
      [
        ['Luis', true, false, true, null],
        ['Ana', false, false, false, 'Hand raised'],
        ['Noor', false, true, false, 'speaking'],
      ],
    )
    assert.equal(more, 0)
  })

  it('has who the server lists before one joins, whom nobody hears; and no one while that isn’t known', () => {
    const { seats } = seatsOf([], listed({ name: 'Marco', guest: false }, { name: 'Ana', guest: true }), 'me')
    assert.deepEqual(
      seats.map((s) => [s.name, s.voice, s.speaking, s.line]),
      [
        ['Marco', null, false, null],
        ['Ana', null, false, 'guest'],
      ],
    )
    for (const unknown of [UNKNOWN, READING]) assert.deepEqual(seatsOf([], unknown, 'me').seats, [])
  })

  it('is the same light for someone before one joins and after, and another for one of the same name', () => {
    const before = seatsOf([], listed({ name: 'Marco', guest: false }, { name: 'Marco', guest: false }), 'me').seats
    const after = seatsOf(
      [person('x', 'Marco'), person('y', 'Marco'), person('a', 'Luis', { local: true })],
      UNKNOWN,
      'me',
    ).seats
    const marcos = after.filter((s) => s.name === 'Marco').map((s) => s.id)
    assert.deepEqual(
      marcos,
      before.map((s) => s.id),
    )
    assert.equal(new Set(after.map((s) => s.id)).size, 3)
  })

  it('says how many more there are than have a place', () => {
    const all = Array.from({ length: MOST + 3 }, (_, i) => person(String(i), `P${String(i)}`))
    const { seats, more } = seatsOf(all, UNKNOWN, 'me')
    assert.deepEqual([seats.length, more], [MOST, 3])
  })
})

describe('their figures', () => {
  const LOOK: Look = { skin: 2, hair: 'bun', hairColour: 1, top: 'crew', colour: 3, glasses: 'none', beard: false }

  it('is one’s own by the account, whatever the call knows one by, and anyone else’s by the call', () => {
    const seat = () =>
      seatsOf([person('in-call', 'Luis', { local: true }), person('b', 'Noor')], UNKNOWN, 'account').seats
    assert.deepEqual(seat().map(asFigure), [false, false])
    keepFigure('account', LOOK)
    assert.deepEqual(seat().map(asFigure), [true, false])
    keepFigure('b', LOOK)
    assert.deepEqual(seat().map(asFigure), [true, true])
    keepFigure('account', null)
    assert.deepEqual(seat().map(asFigure), [false, true])
  })

  it('is nobody’s before one joins, when only names are known', () => {
    assert.ok(seatsOf([], listed({ name: 'Noor', guest: false }), 'account').seats.every((s) => !asFigure(s)))
  })
})

describe('their lights', () => {
  it('grows where someone comes, moves up when one leaves, and is gone once it is out', () => {
    const all = crowdOn()
    all.seat([at('a', 100), at('b', 200)], 0, false)
    assert.ok(all.shine(10, 0.01).every((p) => p.there < 0.1 && p.r < 17))
    assert.ok(all.shine(5000, 0.01).every((p) => p.there === 1 && p.r === 17))
    assert.equal(all.goes(5000), false)
    all.seat([at('b', 150)], 5000, false)
    assert.equal(all.goes(5001), true)
    const now = all.shine(9000, 0.01)
    assert.deepEqual(
      now.map((p) => [p.x, p.there]),
      [[150, 1]],
    )
    assert.equal(all.goes(9000), false)
  })

  it('is at its place at once where nothing moves', () => {
    const all = crowdOn()
    all.seat([at('a', 100)], 0, true)
    assert.deepEqual(
      all.shine(0, 0).map((p) => [p.x, p.r, p.there]),
      [[100, 17, 1]],
    )
  })

  it('follows the voice of who speaks and of nobody else, and rests when they are silent', () => {
    let loud = 0.8
    const all = crowdOn()
    all.seat([at('a', 100, () => loud), at('b', 200)], 0, true)
    assert.equal(all.speaks(), true)
    const [a, b] = all.shine(100, 0.1)
    assert.ok(a && b && a.voice > 0.7 && b.voice === 0)
    loud = 0
    all.shine(200, 0.05)
    assert.equal(all.speaks(), true, 'it fades, and is not cut')
    all.shine(3000, 2)
    assert.equal(all.speaks(), false)
  })
})
