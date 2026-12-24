// Where someone at the table looks (docs/plans/studio-room.md): at whoever speaks, each a little after the other, with a
// glance now and then at what lies on the table or at someone else, and a nod; who speaks looks round at the others. With
// nobody speaking they look at what is on the table and at each other. It is how people sit at a table, the same for all of
// them, and says nothing of what the person themself looks at. Pure: the time is given, and chance is each one's own.
import { ON_LEDGE } from '../map/set/lie.ts'
import { HERS, TABLE, type Place3 } from '../map/set/place.ts'
import type { Attends } from './alive.ts'

export interface Sat {
  id: string
  at: Place3
}

/** What there is to look at in the room now. */
export interface Sight3 {
  all: readonly Sat[]
  /** Who speaks, since when, and who did before. */
  speaks: { id: string | null; since: number; was: string | null }
  sophia: boolean
  /** Something of the project lies on the table. */
  laid: boolean
  /** Her light is over the table, as in the Studio; elsewhere it is at the head of the page. */
  hers: boolean
  /** They are before the board, the shelves or the window, and what there is to look at is there. */
  wall: 'board' | 'shelf' | 'ledge' | null
  /** Something is made on the board, which is behind them: they turn to it as far as one does who still talks to the others; and
   * where she is, who may be there. */
  made?: { her: Place3 } | null
  /** From where the room is seen: a figure is drawn as it is from there. */
  eye: Place3
}

/** Who speaks, kept with who did before and since when. */
export function following() {
  let speaks: Sight3['speaks'] = { id: null, since: -1e6, was: null }
  return (id: string | null, now: number) => {
    if (id !== speaks.id) speaks = { id, since: now, was: speaks.id }
    return speaks
  }
}

/** The same for the same words, and as if by chance: 0…1. */
export function chanceOf(words: string): number {
  let n = 2166136261
  for (const c of words) n = Math.imul(n ^ (c.codePointAt(0) ?? 0), 16777619)
  n = Math.imul(n ^ (n >>> 15), 2246822507)
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296
}

/** How long each stays with one thing, in milliseconds: who speaks, who listens, and with nobody speaking. */
const STAYS = { speaks: [2100, 1900], hears: [4600, 4400], rests: [4200, 4600] } as const
/** How soon someone turns to who began to speak. */
const LATE = { least: 90, more: 420 }
/** While they listen: how long a glance elsewhere takes, how many of their turns have one, and when they nod. */
const GLANCE = { takes: 1300, often: 0.45 }
const NOD = { from: 1500, takes: 950, deep: 0.13 }

/** Their head over their seat, and how high what they look at is over the wood. */
const HEAD = 0.62
const LAID = { x: 0.95, y: -1, deep: 0.3, z: TABLE.z + 0.04 }
const BOARD = { x: 1.9, y: 5.09, low: 1.5, high: 2.7 }
const SHELVES = { x: -5, y: 0.125, wide: 1.5, low: 1.4, tall: 1.1 }
const HER_PLACE: Place3 = { x: -2.6, y: 2.6, z: 2.5 }

/** Where in one of their turns they are, which one it is, and what falls to it. */
function turnOf(id: string, now: number, [least, more]: readonly [number, number]) {
  const long = least + more * chanceOf(id)
  const at = now / long + chanceOf(`${id} begins`)
  const nth = Math.floor(at)
  const of = (what: string) => chanceOf(`${id} ${what} ${String(nth)}`)
  return { into: (at - nth) * long, of }
}
type Turn = ReturnType<typeof turnOf>

/** Somewhere in what is on the table, or on the board. */
const thingFor = ({ of }: Turn, { wall: before, made }: Sight3): Place3 => {
  const wall = made ? 'board' : before
  const [across, up] = [of('across') * 2 - 1, of('up')]
  if (wall === 'shelf')
    return { x: SHELVES.x, y: SHELVES.y + across * SHELVES.wide, z: SHELVES.low + SHELVES.tall * up }
  if (wall === 'board') return { x: across * BOARD.x, y: BOARD.y, z: BOARD.low + (BOARD.high - BOARD.low) * up }
  if (wall === 'ledge') return { ...ON_LEDGE, z: ON_LEDGE.z + 0.3 * up }
  return { x: across * LAID.x, y: LAID.y + (up - 0.5) * LAID.deep, z: LAID.z }
}

const headOf = ({ at }: Sat): Place3 => ({ ...at, z: at.z + HEAD })
const herPlace = ({ hers, made }: Sight3) => made?.her ?? (hers ? HERS : HER_PLACE)

function otherFor(me: Sat, { of }: Turn, { all }: Sight3): Place3 | null {
  const others = all.filter((s) => s.id !== me.id)
  const other = others[Math.floor(of('who') * others.length)]
  return other ? headOf(other) : null
}

/** With nobody to listen to: what is there, each other, or her light. */
function idles(me: Sat, now: number, on: Sight3): Place3 {
  const turn = turnOf(me.id, now, STAYS.rests)
  const [is, things] = [turn.of('what'), on.laid || on.wall || on.made ? 0.56 : 0]
  if (is < things) return thingFor(turn, on)
  return (is < things + (1 - things) * 0.62 && otherFor(me, turn, on)) || herPlace(on)
}

/** Who speaks speaks to them all: one after another, and to what it is about. */
function addresses(me: Sat, now: number, on: Sight3): Place3 {
  const turn = turnOf(me.id, now, STAYS.speaks)
  if ((on.laid || on.wall) && turn.of('what') < 0.28) return thingFor(turn, on)
  return otherFor(me, turn, on) ?? herPlace(on)
}

interface Look3 {
  at: Place3
  nods: number
}

/** Who listens looks at who speaks; for a moment, elsewhere. */
function listens(me: Sat, to: Place3, now: number, on: Sight3): Look3 {
  const turn = turnOf(me.id, now, STAYS.hears)
  const glances = turn.into < GLANCE.takes && turn.of('glances') < GLANCE.often
  if (glances) return { at: on.laid || on.wall ? thingFor(turn, on) : (otherFor(me, turn, on) ?? to), nods: 0 }
  const nod = (turn.into - NOD.from) / NOD.takes
  const nods = turn.of('nods') < 0.6 && nod > 0 && nod < 1 ? NOD.deep * Math.sin(nod * 2 * Math.PI) ** 2 : 0
  return { at: to, nods }
}

export function looksAt(me: Sat, now: number, on: Sight3): Look3 {
  if (on.sophia) return listens(me, herPlace(on), now, on)
  const { id, since, was } = on.speaks
  // Nobody turns at the same moment.
  const late = now - since < LATE.least + LATE.more * chanceOf(`${me.id} turns`)
  const who = late ? was : id
  if (who === me.id) return { at: addresses(me, now, on), nods: 0 }
  const speaks = on.all.find((s) => s.id === who)
  return speaks ? listens(me, headOf(speaks), now, on) : { at: idles(me, now, on), nods: 0 }
}

/** How much of the way to what is before all of them someone's body is turned: at the table their face stays in sight. */
const FACES = { table: 0.5, wall: 1, made: 0.34 }
const BEFORE = {
  table: { x: 0, y: 0, z: 0 },
  board: { x: 0, y: BOARD.y, z: 0 },
  shelf: { x: SHELVES.x, y: SHELVES.y, z: 0 },
  ledge: ON_LEDGE,
}
/** How much of what is left the body takes, and the most a head turns on it. */
const BODY = 0.34
const NECK = { most: 0.92, up: -0.24, down: 0.36, less: 0.8 }

const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))
const wrapped = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/** How far round something is from the way to the eye, to the right of the page. */
function roundTo(from: Place3, to: Place3, eye: Place3): number {
  const [ex, ey] = [eye.x - from.x, eye.y - from.y]
  const [tx, ty] = [to.x - from.x, to.y - from.y]
  return Math.atan2(-ey * tx + ex * ty, ex * tx + ey * ty)
}

/** Someone on their seat turned to a place of the room, as they are seen from the eye. */
export function turnedTo(
  me: Sat,
  { at, nods }: Look3,
  { eye, wall: before, made }: Pick<Sight3, 'eye' | 'wall' | 'made'>,
): Required<Pick<Attends, 'yaw' | 'pitch' | 'body'>> {
  const wall = made ? 'board' : before
  const base = roundTo(me.at, BEFORE[wall ?? 'table'], eye) * (made ? FACES.made : wall ? FACES.wall : FACES.table)
  const off = wrapped(roundTo(me.at, at, eye) - base)
  const body = base + off * BODY
  const far = Math.hypot(at.x - me.at.x, at.y - me.at.y)
  const down = Math.atan2(me.at.z + HEAD - at.z, far)
  return {
    yaw: between(off * (1 - BODY), -NECK.most, NECK.most),
    pitch: between(down * NECK.less, NECK.up, NECK.down) + nods,
    body,
  }
}
