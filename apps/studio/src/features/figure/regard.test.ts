// Where those at the table look (regard.ts): at who speaks, not all at once, with a glance elsewhere now and then; and turned
// that way as they are seen, from the front or from behind.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { HERS, SEATED, SEATS, sitsAt } from '../map/set/place.ts'
import { chanceOf, following, looksAt, turnedTo, type Sat, type Sight3 } from './regard.ts'

const ALL: readonly Sat[] = ([-1, 1] as const).flatMap((side) =>
  SEATS.wide.slice(0, 3).flatMap((_, seat) => {
    const at = sitsAt('wide', side, seat)
    return at ? [{ id: `${side < 0 ? 'left' : 'right'}${String(seat)}`, at }] : []
  }),
)
const [me] = ALL
assert.ok(me)
const sight = (over: Partial<Sight3> = {}): Sight3 => ({
  all: ALL,
  speaks: { id: null, since: 0, was: null },
  sophia: false,
  laid: true,
  hers: true,
  wall: null,
  eye: SEATED.wide,
  ...over,
})
const MINUTE = Array.from({ length: 1200 }, (_, i) => 60_000 + i * 50)
const speaking = (id: string, since = 0) => ({ speaks: { id, since, was: null } })
const isHead = ({ x, y }: { x: number; y: number }, id: string) =>
  ALL.some((s) => s.id === id && s.at.x === x && s.at.y === y)

describe('where they look', () => {
  it('is at who speaks, for most of the time and not all of it', () => {
    for (const who of ALL.filter((s) => s.id !== 'right1')) {
      const at = MINUTE.map((now) => looksAt(who, now, sight(speaking('right1'))).at)
      const part = at.filter((p) => isHead(p, 'right1')).length / at.length
      assert.ok(part > 0.75 && part < 1, `${who.id}: ${String(part)}`)
    }
  })

  it('goes to who begins to speak within half a second, each at their own moment', () => {
    const began = sight({ speaks: { id: 'right1', since: 1000, was: 'left1' } })
    const others = ALL.filter((s) => s.id !== 'right1' && s.id !== 'left1')
    const turns = others.map((s) => 90 + 420 * chanceOf(`${s.id} turns`))
    assert.equal(new Set(turns.map(Math.round)).size, others.length)
    for (const s of others) {
      assert.ok(!isHead(looksAt(s, 1050, began).at, 'right1'), s.id)
      const later = Array.from({ length: 40 }, (_, i) => looksAt(s, 1520 + i * 50, began).at)
      assert.ok(
        later.some((p) => isHead(p, 'right1')),
        s.id,
      )
    }
  })

  it('goes round the others and to what is on the table, for who speaks', () => {
    const at = MINUTE.map((now) => looksAt(me, now, sight(speaking(me.id))).at)
    const seen = ALL.filter((s) => at.some((p) => isHead(p, s.id))).map((s) => s.id)
    assert.ok(seen.length >= 4 && !seen.includes(me.id), seen.join(' '))
    assert.ok(at.some((p) => p.y < 0 && p.z < 0.9))
  })

  it('is at what lies on the table more than at anything else while nobody speaks, and never where nothing lies', () => {
    const down = (laid: boolean) =>
      ALL.flatMap((s) => MINUTE.map((now) => looksAt(s, now, sight({ laid })).at)).filter((p) => p.z < 0.9).length
    assert.ok(down(true) / (ALL.length * MINUTE.length) > 0.35)
    assert.equal(down(false), 0)
  })

  it('is at her light while she speaks', () => {
    const at = MINUTE.map((now) => looksAt(me, now, sight({ sophia: true })).at)
    assert.ok(at.filter((p) => p === HERS).length / at.length > 0.75)
  })

  it('is not the same for all of them at once', () => {
    const at = ALL.map((s) => JSON.stringify(looksAt(s, 90_000, sight()).at))
    assert.ok(new Set(at).size > ALL.length / 2)
  })

  it('knows who spoke before', () => {
    const follows = following()
    follows('a', 10)
    follows('a', 20)
    assert.deepEqual(follows('b', 30), { id: 'b', since: 30, was: 'a' })
  })
})

describe('someone turned to a place', () => {
  const to = (s: Sat, id: string, board = false) => {
    const other = ALL.find((o) => o.id === id)
    assert.ok(other)
    return turnedTo(
      s,
      { at: { ...other.at, z: other.at.z + 0.62 }, nods: 0 },
      { eye: SEATED.wide, wall: board ? 'board' : null },
    )
  }

  it('is turned to the side of the page that is on', () => {
    const left = ALL.find((s) => s.id === 'left1')
    const right = ALL.find((s) => s.id === 'right1')
    assert.ok(left && right)
    const [a, b] = [to(left, 'right1'), to(right, 'left1')]
    assert.ok(a.yaw + a.body > 0.4 && b.yaw + b.body < -0.4)
  })

  it('looks down at the table, and level at each other', () => {
    const down = turnedTo(me, { at: { x: 0, y: -1, z: 0.78 }, nods: 0 }, { eye: SEATED.wide, wall: null })
    assert.ok(down.pitch > 0.1 && Math.abs(to(me, 'right2').pitch) < 0.05)
  })

  it('has its back to who looks at the board from behind it', () => {
    const at = { x: 0, y: 5.09, z: 2 }
    for (const s of ALL) {
      const { body } = turnedTo(s, { at, nods: 0 }, { eye: { x: 0, y: -4, z: 2.1 }, wall: 'board' })
      assert.ok(Math.abs(body) > 2, `${s.id}: ${String(body)}`)
    }
  })

  it('never turns a head farther than a neck does', () => {
    for (const s of ALL)
      for (const o of ALL.filter((other) => other !== s))
        for (const board of [false, true]) assert.ok(Math.abs(to(s, o.id, board).yaw) <= 0.92)
  })
})
