// The Studio's room in the world (docs/plans/studio-room.md): how much of it is there, how it lies about the map, how far
// Sophia has woken in it, who sits there, and whose light is on the table. Pure but for the time it is given.
import { ease, onMap, type Camera, type View } from '../camera.ts'
import { atSeat, eyeBetween, fromMap, leftBy, lieBetween, sameLie, type Eye3, type Left, type Lie } from '../set/lie.ts'
import { HERS as HERS_AT, lightOf, SEATED, type Place3, type Which } from '../set/place.ts'
import type { Office } from '../set/office.ts'
import { PLACES, type PlaceIn } from '../set/places-in.ts'
import { rooming, type Rooms3, type RoomsShown } from './rooming.ts'
import { headFor, moving, still, valueAt, type Going } from './tween.ts'

export interface Hall {
  which: Which
  /** Whose room it is, and how it is furnished. */
  room: string
  office: Office
  /** What is on the map is on its table, or on its board. */
  lie: Lie
  /** Her orb there is the page's own, as in the Studio: it isn't drawn a second time. */
  own: boolean
  /** The person is in the room, and she with them. */
  awake: boolean
  /** It was there already, as the picture one came in by (features/home/moves.ts): it doesn't come up again. */
  seen?: boolean | undefined
  /** Something stands before it, as faces on video do: it is out of focus, as behind a camera's. */
  behind: boolean
  /** It is one of those that are seen from outside (rooming.ts), and it lies as the one the eye goes into does. */
  rooms?: Rooms3 | undefined
  /** All of it is looked at from over its walls (order-above.ts), which are cut down for that. */
  above?: boolean | undefined
}

/** Two parts of the board, each by its left, top, width and height, 0…1 of it: the step she is at, and what she is at work on. */
export interface Works {
  step: Part4
  sheet: Part4
}
interface Part4 {
  x: number
  y: number
  w: number
  h: number
}

/** Someone on a seat who is heard, or has the floor. */
export interface Voice {
  side: -1 | 1
  seat: number
  /** How much of a light they have on the table, 0…1. */
  gives: number
  /** How loud they are now, 0…1; left out, they only have the floor. */
  loud?: (() => number) | undefined
}

/** Someone on their seat: where that is in the room, how large they are, in metres, and the picture of them. */
export interface Seated3 {
  /** Whose seat it is: who wasn't there comes up onto it, and who leaves goes down from it. */
  id: string
  from: HTMLCanvasElement
  at: Place3
  size: number
  /** Which drawing of them it is now, and how far up they are and how much they give, in parts of their size. */
  is: () => { turn: number; up: number; tall: number }
}

/** The room at one moment, as it is drawn. */
export interface HallShown {
  office: Office
  lie: Lie
  /** It is on its way to lying otherwise: what flies from one to the other is before all of it. */
  swings: boolean
  own: boolean
  there: number
  /** One goes from one of the rooms into another: how much of this one is lost in the light between them, 0…1. */
  mist: number
  /** How far out of focus it is, 0…1. */
  soft: number
  /** How far the lights are turned up, 0…1: where one reads, the evening is less dark than where one talks. */
  reads: number
  /** How far its walls are open, and what is in it gone down, 0…1. */
  open: number
  /** How much of what furnishes it is paper, 0…1: from her light outwards (hall-shader.ts). */
  bare: number
  /** How far a ring of her light has gone out over it, 0…1; 0 when there is none. */
  ring: number
  /** Where she is in it; and what of its board her light is on while she works there, and how much. */
  her: Place3
  works: { on: Works; gives: number } | null
  /** Both go out from where she is in it, and have come so far, in metres. */
  from: Place3
  front: number
  rings: number
  /** How strong her light is. */
  hers: number
  /** Of each light on the table: where, in metres from its middle, how much, and how far its wave has gone, 0…1. */
  voices: readonly number[]
  seats: readonly Sat3[]
  /** What of it is pointed at, as PLACES counts them, and how much the light is on that, 0…1. */
  points: readonly [number, number]
  /** How much of what is written on its board is there, 0…1. */
  ink: number
  /** How much of what is on the map is seen, 0…1: between inside and outside it isn't yet where the tables are. */
  pieces: number
  /** The rooms as they are seen from outside, it among them; null in the room. */
  rooms: RoomsShown | null
}

/** How much of them has come up, and how much of the hand is on them, 0…1. */
export interface Sat3 extends Seated3 {
  there: number
  near: number
}

/** As many lights as the table has at once. */
export const VOICES = 8
/** How long it takes to come, to go, for her to wake and for a voice to be seen. */
const TIMES = {
  opens: 1500,
  comes: 1500,
  goes: 700,
  wakes: 2400,
  voice: 620,
  soft: 900,
  swings: 1250,
  ink: 360,
  clears: 900,
  bares: 1900,
}
/** Its walls go down as the eye goes up out of it; and up again only once the eye is in: never before it. */
const CUTS = { falls: 460, rises: 560, after: 900 }
/** From one of the rooms into another: this one goes, and then that one is there, seen from a step behind one's seat. */
const THROUGH = { goes: 240, comes: 620, behind: 0.9 }
/** One comes into the Studio from a few steps behind one's seat, and a little higher: the room is walked into. */
const FROM_BEHIND: Eye3 = atSeat({ ...SEATED.wide, y: SEATED.wide.y - 1.15, z: SEATED.wide.z + 0.22 })
/** It opens as it is seen from high over it: the eye goes up while the walls lie down, and only then is it gone. */
const HIGH: Eye3 = atSeat({ x: 0, y: -0.7, z: 27, turn: 0, down: 1.54 })
const OPENED = 1000

/** One section leaves it a moment before the next has it: so long it waits to be asked for, unless it is known that nobody
 * will (`gone`). */
const HELD = 700
/** From outside one goes into a project that has still to be read. */
const READS = 2600
/** After the room she is in: her light comes up last. */
const AFTER = 420
/** Her light over the table: asleep, with people, and how much more at her loudest. */
const HERS = { asleep: 0.34, awake: 0.78, voice: 1.5 }

/** How often a voice sends a wave over the table; and how much of its light is there between two words. */
const WAVES = 1500
const BETWEEN = 0.5

const whole = (g: Going | undefined, now: number) => Math.min(1, Math.max(0, valueAt(g ?? still([0]), now)[0] ?? 0))
const nameOf = ({ side, seat }: Voice) => side * (seat + 1)

/** Left by who had it, it is seen from where it was; or, as it opens, from ever higher. */
function waiting(last: Left, to: Lie, opened: number, look: { c: Camera; view: View }): Lie {
  const up = 1 - (1 - Math.min(1, opened)) ** 2.4
  return lieBetween({ ...last, eye: eyeBetween(last.eye, HIGH, up) }, to, 0, look)
}

const cameFromOut = (from: { left: Left } | null) => from?.left.out === true

/** The room on its way to lying otherwise: one eye in it goes from where the last look had it to where the next has it. */
function lying() {
  let to: Lie | null = null
  let from: { left: Left; began: number } | null = null
  /** Left by who had it: whatever the map does then, the eye stays where it was in here. */
  let waits = false
  /** Since when it opens, seen from ever higher. */
  let opens: number | null = null
  let last: Left | null = null
  return {
    be: (next: Lie, now: number, quick: boolean) => {
      if (to && sameLie(to, next) && !waits) return
      waits = false
      opens = null
      from = last && !quick ? { left: last, began: now } : null
      to = next
    },
    left: (quick: boolean, now: number, opened: boolean) => {
      waits = last !== null && !quick
      opens = opened && waits ? now : null
    },
    /** Into another of the rooms: one comes in from a step behind where one sits, or stands. */
    through: (next: Lie, now: number, quick: boolean) => {
      const seat = SEATED.wide
      to = next
      waits = false
      opens = null
      from = quick
        ? null
        : { left: { eye: atSeat({ ...seat, y: seat.y - THROUGH.behind }), metre: next.metre }, began: now }
    },
    /** As it was last seen, whatever the map does. */
    was: (at: Lie, look: { c: Camera; view: View }): Lie => (last ? lieBetween(last, at, 0, look) : at),
    /** It isn't there: one comes in at the seat, and from there to wherever the next has them; never by the floor. */
    gone: (next: Lie, quick: boolean, opened: boolean) => {
      to = next
      last = quick ? null : { eye: opened ? HIGH : FROM_BEHIND, metre: next.metre }
      waits = !quick
      opens = null
    },
    /** The eye is over another of the rooms, so far from the one it was over: it is where it was, and so is all it sees. */
    over: (next: Lie, { x, y }: { x: number; y: number }) => {
      const seen = (was: Left): Left => ({
        ...was,
        eye: { ...was.eye, at: [was.eye.at[0] - x, was.eye.at[1] - y, was.eye.at[2]] },
      })
      if (last) last = seen(last)
      if (from) from = { ...from, left: seen(from.left) }
      to = next
    },
    goes: (now: number) => from !== null && now - from.began < TIMES.swings,
    /** How far it is on its way, 0…1. */
    part: (now: number) => (from ? Math.min(1, Math.max(0, (now - from.began) / TIMES.swings)) : 1),
    /** What is on the map isn't where the room has its table or its board: it is before all of the room. */
    apart: (now: number) => waits || (from !== null && now - from.began < TIMES.swings),
    is: (now: number, look: { c: Camera; view: View; out: boolean }): Lie | null => {
      if (waits && to && last) return waiting(last, to, opens === null ? 0 : (now - opens) / TIMES.opens, look)
      const t = from ? (now - from.began) / TIMES.swings : 1
      if (t >= 1) from = null
      const lie = to && from ? lieBetween(from.left, to, ease(Math.max(0, t)), look) : to
      // On its way it is still outside, for whoever turns it back.
      last = lie && leftBy(lie, { ...look, out: look.out || cameFromOut(from) })
      return lie
    },
  }
}

/** Who sits there: each comes up onto their seat a little after the one before, and one who leaves goes down from it. From one
 * section to the next they are given anew, and stay. */
const SITS = { comes: 760, goes: 520, each: 70, arrive: 300, stays: 420, near: 420 }
/** In the next section their picture is another, with nothing on it yet: until it is drawn they are as they were last seen. */
function asSeen(who: Seated3, was: Seated3 | undefined): Seated3 {
  if (!was || was.from === who.from) return who
  const [last, sat] = [was.from, was.is()]
  const drawn = () => who.is().turn > 0
  return {
    ...who,
    get from() {
      return drawn() ? who.from : last
    },
    is: () => (drawn() ? who.is() : sat),
  }
}

function seating() {
  const all = new Map<string, { who: Seated3; going: Going }>()
  const nears = new Map<string, Going>()
  return {
    /** How far up onto their seat someone is, 0…1. */
    sits: (id: string, now: number) => whole(all.get(id)?.going, now),
    /** The hand is on one of them, or on nobody. */
    near: (id: string | null, now: number, quick: boolean) => {
      for (const one of new Set([...nears.keys(), ...(id === null ? [] : [id])]))
        nears.set(one, headFor(nears.get(one) ?? still([0]), [one === id ? 1 : 0], now, quick ? 0 : SITS.near))
    },
    seat: (next: readonly Seated3[], now: number, quick: boolean) => {
      const here = new Map(next.map((s) => [s.id, s]))
      // Into a room with nobody at the table they come one by one, and are seen to.
      const each = all.size === 0 ? SITS.arrive : SITS.each
      let nth = 0
      for (const [id, who] of here) {
        const was = all.get(id)
        const [from, ms] = [was?.going ?? still([quick ? 1 : 0]), quick ? 0 : SITS.comes]
        all.set(id, { who: asSeen(who, was?.who), going: headFor(from, [1], now, ms, was ? 0 : (nth += 1) * each) })
      }
      for (const [id, one] of all)
        if (!here.has(id))
          all.set(id, { ...one, going: quick ? still([0]) : headFor(one.going, [0], now, SITS.goes, SITS.stays) })
    },
    goes: (now: number) =>
      [...all.values()].some(({ going }) => moving(going, now) || going.began > now) ||
      [...nears.values()].some((one) => moving(one, now)),
    sit: (now: number): Sat3[] => {
      for (const [id, { going }] of all)
        if (going.to[0] === 0 && !moving(going, now) && going.began <= now) all.delete(id)
      return [...all.values()].map(({ who, going }) => ({
        ...who,
        there: whole(going, now),
        near: whole(nears.get(who.id), now),
      }))
    },
  }
}

/** Its walls on their way down, or up again after whoever goes in. */
function cutting(was: Going, { above }: Hall, now: number, atOnce: { quick: boolean; opens: boolean }): Going {
  if (atOnce.quick || atOnce.opens) return still([above ? 1 : 0])
  return above ? headFor(was, [1], now, CUTS.falls) : headFor(was, [0], now, CUTS.rises, CUTS.after)
}

/** What of it comes and goes by itself: all of it, her light, how far out of focus it is, and the light to read by. */
function coming() {
  let is = {
    there: still([0]),
    hers: still([0]),
    soft: still([0]),
    reads: still([0]),
    open: still([0]),
    clears: still([0]),
    cut: still([0]),
  }
  return {
    now: () => is,
    /** How far its walls are down. */
    cut: (now: number) => whole(is.cut, now),
    /** How far each of them has come. */
    shown: (now: number, loud: number) => ({
      soft: whole(is.soft, now),
      reads: whole(is.reads, now),
      open: whole(is.open, now),
      hers: (valueAt(is.hers, now)[0] ?? 0) + HERS.voice * loud,
      // In the Studio the table is clear: the map's own pieces are on it where they have their words.
      pieces: 1 - whole(is.clears, now),
    }),
    gone: (now: number) => whole(is.there, now) < 0.01,
    /** Its walls lie down, and then it goes. */
    opens: (now: number, quick: boolean) => {
      is = { ...is, open: headFor(is.open, [1], now, quick ? 0 : TIMES.opens) }
    },
    opened: (now: number) => whole(is.open, now) > 0.5,
    /** Another of the rooms: it comes once this one has gone. */
    through: (now: number) => {
      is = { ...is, there: headFor(still([0]), [1], now, THROUGH.comes, THROUGH.goes), clears: still([0]) }
    },
    go: (now: number, quick: boolean, held: number) => {
      is = { ...is, there: headFor(is.there, [0], now, quick ? 0 : TIMES.goes, quick ? 0 : held) }
    },
    come: (hall: Hall, now: number, quick: boolean) => {
      const { behind, own, awake, seen = false } = hall
      const ms = (n: number) => (quick ? 0 : n)
      const opens = whole(is.there, now) < 0.01
      const reads = [own ? 0 : 1]
      is = {
        there: is.there.to[0] === 1 && !quick ? is.there : headFor(is.there, [1], now, seen ? 0 : ms(TIMES.comes)),
        clears: headFor(is.clears, [own ? 1 : 0], now, ms(TIMES.clears)),
        open: headFor(is.open, [0], now, ms(TIMES.opens)),
        cut: cutting(is.cut, hall, now, { quick, opens }),
        soft: headFor(is.soft, [behind ? 1 : 0], now, ms(TIMES.soft)),
        reads: opens ? still(reads) : headFor(is.reads, reads, now, ms(TIMES.swings)),
        hers: headFor(
          opens ? still([0]) : is.hers,
          [awake ? HERS.awake : HERS.asleep],
          now,
          ms(TIMES.wakes),
          opens ? ms(AFTER) : 0,
        ),
      }
    },
  }
}

const loudsOf = (all: readonly Voice[], quick: boolean) =>
  new Map(all.flatMap((v) => (v.loud && !quick ? [[nameOf(v), v.loud] as const] : [])))

/** Each light on its way to how much it is to be. */
function hearing(voices: Map<number, Going>, all: readonly Voice[], now: number, quick: boolean) {
  const on = new Map(all.map((v) => [nameOf(v), v.gives]))
  for (const name of new Set([...voices.keys(), ...on.keys()]))
    voices.set(name, headFor(voices.get(name) ?? still([0]), [on.get(name) ?? 0], now, quick ? 0 : TIMES.voice))
}

/** The light of each who is heard, or has the floor, as HallShown has them. */
function lightsOf(
  voices: ReadonlyMap<number, Going>,
  louds: ReadonlyMap<number, () => number>,
  which: Which,
  now: number,
): readonly number[] {
  const lights = [...voices].flatMap(([name, g]) => {
    const { x, y } = lightOf(which, name < 0 ? -1 : 1, Math.abs(name) - 1)
    const says = louds.get(name)
    const lit = says ? BETWEEN + (1.35 - BETWEEN) * Math.min(1, says()) : 1
    return [x, y, whole(g, now) * lit, says ? ((now + name * 370) % WAVES) / WAVES : 0]
  })
  return lights.slice(0, VOICES * 4)
}

/** Gone as one sets out, and there again as one arrives. */
const piecesAt = (part: number) => Math.min(1, Math.max(0, 1 - part * 7, (part - 0.62) / 0.3))

/** What is on it for the person: the light goes to what is pointed at, and stays on the last of it while it goes out; and
 * what is written on the board comes and goes, and what furnishes it. */
const POINTS = 240
const RINGS = 1500
const WORKS = 700
function marking() {
  let [at, on, ink] = [0, still([0]), still([0])]
  let bare = { from: 0, to: 0, began: 0, ms: 0 }
  /** It sets out and arrives softly, whichever way it goes: one watches it come. */
  const bareAt = (now: number) => {
    const t = bare.ms === 0 ? 1 : Math.min(1, Math.max(0, (now - bare.began) / bare.ms))
    return bare.from + (bare.to - bare.from) * (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) ** 2)
  }
  let rang = Number.NEGATIVE_INFINITY
  let her: Place3 = HERS_AT
  let [works, gives]: [Works | null, Going] = [null, still([0])]
  const ringAt = (now: number) => {
    const t = (now - rang) / RINGS
    return t > 0 && t < 1 ? t : 0
  }
  return {
    points: (place: PlaceIn | null, now: number, quick: boolean) => {
      if (place) at = PLACES.indexOf(place) + 1
      on = headFor(on, [place ? 1 : 0], now, quick ? 0 : POINTS)
    },
    writes: (is: boolean, now: number, quick: boolean) => {
      ink = headFor(ink, [is ? 1 : 0], now, quick ? 0 : TIMES.ink)
    },
    /** Office or clear: it goes there by itself, or is as far as a hand has it. */
    bares: (to: number, now: number, how: 'goes' | 'is') => {
      if (how === 'goes' && bare.to === to) return
      const from = how === 'is' ? to : bareAt(now)
      bare = { from, to, began: now, ms: TIMES.bares * Math.abs(to - from) ** 0.6 }
    },
    /** Where she is: over the table, or on her way to the board. */
    her: (place: Place3) => {
      her = place
    },
    /** Her light is on what she works on, and goes out where it was once she doesn't. */
    works: (next: Works | null, now: number, quick: boolean) => {
      works = next ?? works
      gives = headFor(gives, [next ? 1 : 0], now, quick ? 0 : WORKS)
    },
    lives: () => works !== null && gives.to[0] === 1,
    /** She says something without a word: a ring of her light goes out over all of it. */
    rings: (now: number) => {
      rang = now
    },
    goes: (now: number) =>
      moving(on, now) || moving(ink, now) || moving(gives, now) || now < bare.began + bare.ms || now - rang < RINGS,
    is: (now: number): Pick<HallShown, 'points' | 'ink' | 'bare' | 'ring' | 'her' | 'works'> => ({
      points: [at, whole(on, now)],
      ink: whole(ink, now),
      bare: bareAt(now),
      ring: ringAt(now),
      her,
      works: works && whole(gives, now) > 0 ? { on: works, gives: whole(gives, now) } : null,
    }),
  }
}

/** What goes out from her light goes all through the room from over its table. Where a section has her beside its name it sets
 * out from there, over what the section lies on, and as evenly over the window as it does over that room: what is far off is
 * small, and would take most of the time. */
const ALL_OF_IT = 8.2
interface Looked {
  c: Camera
  view: View
  lamp?: { x: number; y: number } | null
}
const apart = (a: Place3, b: Place3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
/** Past the last corner by then, so that all of it is over the edge of what goes out. */
const PAST = 1.12
function goesOut(
  lie: Lie,
  own: boolean,
  { c, view, lamp }: Looked,
  { bare, ring, her }: Pick<HallShown, 'bare' | 'ring' | 'her'>,
) {
  if (own || !lamp) return { from: her, front: bare * ALL_OF_IT, rings: ring * ALL_OF_IT }
  const under = (x: number, y: number) => fromMap(lie, onMap(c, view, { x, y }))
  const from = under(lamp.x, lamp.y)
  const [x, y] = [lamp.x < view.w / 2 ? view.w : 0, lamp.y < view.h / 2 ? view.h : 0]
  const as = (t: number) =>
    t <= 0 ? 0 : apart(from, under(lamp.x + (x - lamp.x) * t * PAST, lamp.y + (y - lamp.y) * t * PAST))
  // What is out of sight is paper too, once all that is in it is.
  return { from, front: bare === 1 ? ALL_OF_IT : Math.min(ALL_OF_IT, as(bare)), rings: Math.min(ALL_OF_IT, as(ring)) }
}

/** How long it waits for whoever is next. */
function heldFor(next: null | 'gone' | 'opens', at: Hall | null): number {
  if (next === null) return at?.rooms ? READS : HELD
  return next === 'opens' ? OPENED : 0
}

/** Who is heard at the table, and their lights on it. */
function listening() {
  let voices = new Map<number, Going>()
  let louds = new Map<number, () => number>()
  return {
    hear: (all: readonly Voice[], now: number, quick: boolean) => {
      louds = loudsOf(all, quick)
      hearing(voices, all, now, quick)
    },
    stop: () => {
      voices = new Map()
    },
    speaks: () => louds.size > 0,
    goes: (now: number) => [...voices.values()].some((g) => moving(g, now) || g.began > now),
    lights: (which: Which, now: number) => lightsOf(voices, louds, which, now),
  }
}

/** From one of the rooms into another: the one is lost in the light of the door, and out of that comes the other. */
function passing() {
  let left: { hall: Hall; until: number } | null = null
  let on = false
  return {
    from: (hall: Hall, now: number, quick: boolean) => {
      left = quick ? null : { hall, until: now + THROUGH.goes }
      on = !quick
    },
    stop: () => {
      left = null
      on = false
    },
    /** `is` is how far the one that comes is there. */
    now: (now: number, is: number): { left: Hall | null; there: number; mist: number } => {
      if (left && now >= left.until) left = null
      if (is >= 1) on = false
      if (left) return { left: left.hall, there: 1, mist: 1 - (left.until - now) / THROUGH.goes }
      return on ? { left: null, there: 1, mist: 1 - is } : { left: null, there: is, mist: 0 }
    },
  }
}

/** Looked at from outside, one of many or by itself. */
const isOutside = ({ rooms, above }: Hall) => rooms !== undefined || above === true
/** By itself it is as from inside, but for its walls. */
const cutDown = ({ room, office }: Hall, cut: number): RoomsShown | null =>
  cut <= 0.001 ? null : { apart: 0, cut, all: [{ id: room, office, x: 0, y: 0, lit: 0, hers: 0, voices: [] }] }

const isLeaving = (next: Hall | null | 'gone' | 'opens'): next is null | 'gone' | 'opens' =>
  next === null || next === 'gone' || next === 'opens'
/** One goes into a room that isn't the one one is in; to look at all of them from outside is not that. */
const isOther = (at: Hall, next: Hall) => at.room !== next.room && !(next.rooms && at.rooms)

interface Parts {
  passes: ReturnType<typeof passing>
  voices: ReturnType<typeof listening>
  lies: ReturnType<typeof lying>
  comes: ReturnType<typeof coming>
}
/** Nobody asks for it any more: it is seen from where it was, and goes. */
function leave(
  { passes, voices, lies, comes }: Parts,
  next: null | 'gone' | 'opens',
  at: Hall | null,
  { now, quick }: { now: number; quick: boolean },
) {
  passes.stop()
  voices.stop()
  lies.left(quick, now, next === 'opens')
  if (next === 'opens') comes.opens(now, quick)
  comes.go(now, quick, heldFor(next, at))
}

export function hallOn() {
  let at: Hall | null = null
  const [lies, comes, crowd, rooms, marks] = [lying(), coming(), seating(), rooming(), marking()]
  const [passes, voices] = [passing(), listening()]
  return {
    /** Nobody asks for it: it goes from where it is; at once, when nobody is about to. */
    be: (next: Hall | null | 'gone' | 'opens', now: number, quick: boolean) => {
      if (isLeaving(next)) {
        leave({ passes, voices, lies, comes }, next, at, { now, quick })
        return
      }
      if (at && isOther(at, next) && !comes.gone(now)) {
        passes.from(at, now, quick)
        lies.through(next.lie, now + THROUGH.goes, quick || isOutside(next))
        comes.through(now)
      }
      at = next
      const moved = rooms.be(next.rooms, now, quick || comes.gone(now))
      if (moved) lies.over(next.lie, moved)
      // Seen from outside it is there at once: one doesn't come out of a room one wasn't in.
      if (comes.gone(now)) lies.gone(next.lie, quick || isOutside(next), comes.opened(now))
      lies.be(next.lie, now, quick)
      comes.come(next, now, quick)
    },
    hear: voices.hear,
    seat: (all: readonly Seated3[], now: number, quick: boolean) => crowd.seat(all, now, quick),
    people: crowd,
    marks,
    /** Someone at the table is heard: their light goes on. */
    speaks: voices.speaks,
    goes: (now: number) =>
      voices.goes(now) ||
      lies.goes(now) ||
      rooms.goes(now) ||
      marks.goes(now) ||
      crowd.goes(now) ||
      Object.values(comes.now()).some((g) => moving(g, now) || g.began > now),
    /** It covers the room behind it. */
    whole: (now: number) => at !== null && whole(comes.now().there, now) > 0.999,
    /** It has leaves that stir. */
    isGreen: () => at?.office.building === 'garden',
    /** `loud` is how loud she is, 0…1; `look`, how the map is looked at, and where in the window she is. */
    shows: (now: number, loud: number, look: Looked): HallShown | null => {
      const is = whole(comes.now().there, now)
      const { left, ...seen } = passes.now(now, is)
      if (!at || seen.there <= 0.001) return null
      const lie = lies.is(now, { ...look, out: isOutside(at) }) ?? at.lie
      const [outside, is3] = [rooms.shows(now), marks.is(now)]
      return {
        ...seen,
        office: (left ?? at).office,
        lie: left ? lies.was(left.lie, look) : lie,
        swings: lies.apart(now),
        own: at.own,
        ...comes.shown(now, loud * is),
        voices: voices.lights(at.which, now),
        seats: crowd.sit(now),
        rooms: outside ? { ...outside, cut: Math.max(outside.cut, comes.cut(now)) } : cutDown(at, comes.cut(now)),
        ...is3,
        ...goesOut(lie, at.own, look, is3),
        ...(outside && { pieces: piecesAt(lies.part(now)) }),
      }
    },
  }
}

export type HallOn = ReturnType<typeof hallOn>
