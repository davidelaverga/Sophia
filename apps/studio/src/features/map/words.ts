// Puts every word on the model where its solid is (docs/plans/project-map.md). Each says its place on the map
// (data-placed) and whether it lies there (data-lies) or stands up; for every look its place on the stage is worked out here
// and written on it alone, so a move costs what is placed and nothing else on the page: by variables every word inherits, it
// took the browser three times as long. A word whose solid rises or sinks goes with it, in the same time and on the same
// curve as scene/ takes. Outside React: the camera tells it every look, and a render that something may stand elsewhere.
import { lieOf, type Camera, type View } from './camera.ts'
import { lagging, leanOf, moving, sendTo, still, valueAt, type Going } from './scene/tween.ts'
import { onStrike, stirred, swellAt } from './touch.ts'

/** Where in what a word says its place is. */
const AT = { x: 0, y: 1, z: 2 }
/** Where, after that and what it stands off by, how large its piece is. */
const SIZE = { w: 5, h: 6 }

/** Something by its corner, by its middle, or a goal's name, which is printed larger the farther it is. */
type Lies = 'corner' | 'middle' | 'name'

/** Where something stands, in the map's own units and how high over its ground, for what is written there. */
export const placed = ({ x, y }: { x: number; y: number }, z = 0) => ({
  'data-placed': `${String(x)} ${String(y)} ${String(z)}`,
})

/** The same, for what lies on the model as its solid does. */
export const lying = (at: { x: number; y: number }, z: number, how: Lies = 'corner') => ({
  ...placed(at, z),
  'data-lies': how,
})

/** How large the piece is that something is written on, so it is seen only as far as that has grown. */
export const sized = ({ w, h }: { w: number; h: number }) => ({ 'data-size': `${String(w)} ${String(h)}` })

/** What stands off a place by so much of the screen, whatever the look: as large as --p in map.css has it. */
interface Off {
  x: number
  y: number
  w: number
}

/** Something that stands beside a place of the model. */
export const beside = (at: { x: number; y: number }, z: number, off: Off) => ({
  'data-placed': [at.x, at.y, z, off.x, off.y].join(' '),
})

/** A point on the edge of a solid, and which side of it that is. */
export interface Edge {
  x: number
  y: number
  z: number
  side: 1 | -1
}

/** A thread from the edge of a solid to the edge of what stands beside a place at the same height. */
export const threadTo = (from: Edge, at: { x: number; y: number }, off: Off) => ({
  'data-thread': [from.x, from.y, from.z, at.x, at.y, off.x - (from.side * off.w) / 2, off.y, from.side].join(' '),
})

export interface Words {
  /** The camera is here now. */
  /** `nears`: how near it is to come, while it is on its way into a section: what is written is out of sight until it is all but there, and has that
   * size from the first (docs/plans/no-catch.md). */
  look: (c: Camera, view: View, nears?: number) => void
  /** Something may have been given another place, or be new. */
  follow: () => void
  stop: () => void
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const short = (n: number) => String(Math.round(n * 1e5) / 1e5)

/** 1 while pieces are too far to be read, 0 once they can be: as --afar in map.css. */
const afarOf = (k: number) => Math.max(0, Math.min(1, (0.7 - k) * 4))

/** How large what stands beside a sheet is drawn: as --p in map.css. */
const besideOf = (k: number) => Math.max(0.5, Math.min(1, k * 1.3))
/** From here out what a report cites can't be read, so it isn't drawn: its threads cross the model instead (scene/). */
const UNREAD = 0.52
/** And from here what is on a card is written larger on it, and less of it (map.css). */
const SMALL = 0.8
/** And from so far, on a tablet held upright, there is room for one line of each. */
const TINY = 0.62

const OWN: Readonly<Record<string, (k: number) => string>> = {
  middle: () => ' translate(-50%, -50%)',
  name: (k) => ` scale(${short(1 + 0.54 * afarOf(k))})`,
}

type Lie = ReturnType<typeof lieOf>

/** Written as it lies: where, and, in the air, how it leans. */
function write(
  el: HTMLElement,
  [x = 0, y = 0, z = 0, dx = 0, dy = 0]: readonly number[],
  { lie, k, lean }: { lie: Lie; k: number; lean?: readonly [number, number] | undefined },
) {
  const { at, lies } = lie(x, y, z, lean)
  const p = besideOf(k)
  el.style.translate = `${short(at.x + dx * p)}px ${short(at.y + dy * p)}px`
  const how = el.dataset.lies
  if (how) el.style.transform = `matrix(${lies.map(short).join(',')},0,0)${OWN[how]?.(k) ?? ''}`
  else el.style.setProperty('--at', `${short(at.x)}px`)
}

/** It leaves one edge straight and meets the other straight, however they lie: never a line that only comes near. */
function draw(el: Element, on: readonly number[], lie: Lie, k: number) {
  const [fx = 0, fy = 0, z = 0, x = 0, y = 0, dx = 0, dy = 0, side = 1] = on
  const [from, at, p] = [lie(fx, fy, z).at, lie(x, y, z).at, besideOf(k)]
  const to = { x: at.x + dx * p, y: at.y + dy * p }
  const bend = side * Math.max(10, Math.abs(to.x - from.x) * 0.52)
  const by = [from.x + bend, from.y, to.x - bend, to.y, to.x, to.y].map(short).join(' ')
  el.setAttribute('d', `M${short(from.x)} ${short(from.y)}C${by}`)
}

const pointOf = ([x = 0, y = 0]: readonly number[]) => ({ x, y })
const risen = (at: readonly number[], by: number) => (by === 0 ? at : at.map((n, i) => (i === AT.z ? n + by : n)))

/** The piece it is written on: its own, or the one its page is of. */
const keyOf = (el: Element) => (el instanceof HTMLElement ? (el.dataset.key ?? el.dataset.rides) : undefined)

/** Whether what is written here is on a piece, which can leave the floor, and not in an outline there. */
const isPiece = (el: Element) => keyOf(el) !== undefined && !(el instanceof HTMLElement && 'place' in el.dataset)

/** All that an element says of its place, as one. */
function saidBy(el: Element): string {
  if (!(el instanceof HTMLElement)) return el.getAttribute('data-thread') ?? ''
  const { placed: at = '', size } = el.dataset
  return size === undefined ? at : `${at} 0 0 ${size}`
}

/** Where every word is on its way to, by what it says of its place. */
function goings(stage: HTMLElement) {
  /** Into the lines of what is set out straight the names go down first and then across; out of them, the other way round. */
  const sent = (el: Element, was: Going, to: readonly number[], now: number) => {
    const goes = sendTo(was, to, now, AT, isPiece(el))
    if (!el.classList.contains('land-name')) return goes
    return lagging(was, goes, stage.hasAttribute('data-clear') ? AT.x : AT.y, now)
  }
  const known = new WeakMap<Element, { said: string; going: Going }>()
  // A piece that goes to another part of the table is written anew there, and comes from where it was.
  const pieces = new Map<string, Going>()
  return (el: Element, now: number): Going => {
    const said = saidBy(el)
    const word = known.get(el)
    if (word?.said === said) return word.going
    const to = said.split(' ').map(Number)
    const key = keyOf(el)
    const was = word?.going ?? (key === undefined ? undefined : pieces.get(key))
    const going = was && !calm() ? sent(el, was, to, now) : still(to)
    known.set(el, { said, going })
    if (key !== undefined) pieces.set(key, going)
    return going
  }
}

/** A page is seen as far as its piece has grown, and all of it once that is there. */
function uncover(el: HTMLElement, going: Going, now: number) {
  const [is, whole] = [valueAt(going, now), going.to]
  const off = (i: number) => Math.max(0, ((whole[i] ?? 0) - (is[i] ?? 0)) / 2)
  el.style.clipPath = moving(going, now) ? `inset(${short(off(SIZE.h))}px ${short(off(SIZE.w))}px round 13px)` : ''
}

/** A piece that crosses the table has its words put out as it leaves and written as it lands: from one pile, or into another, all of
 * them would be on each other. One that goes no farther than this, in the map's units, is read all the way. */
const FADES = { far: 240, until: 0.36, out: 110, in: 220 }
const lights = new WeakMap<HTMLElement, { is: number; at: number }>()
function fade(el: HTMLElement, going: Going, now: number) {
  const way = Math.hypot(
    (going.to[AT.x] ?? 0) - (going.from[AT.x] ?? 0),
    (going.to[AT.y] ?? 0) - (going.from[AT.y] ?? 0),
  )
  const crosses = moving(going, now) && way > FADES.far && now < going.began + going.ms * FADES.until
  // Written anew on a piece that is on its way, it was never seen where it sets out from.
  const was = lights.get(el) ?? { is: crosses ? 0 : 1, at: now }
  const dt = Math.min(50, now - was.at)
  const is = Math.min(1, Math.max(0, was.is + (crosses ? -dt / FADES.out : dt / FADES.in)))
  lights.set(el, { is, at: now })
  if (is !== was.is) el.style.opacity = is === 1 ? '' : short(is)
}

/** How far something has still to go, in the map's units. */
function leftOf(going: Going, now: number): number {
  if (!moving(going, now)) return 0
  const at = valueAt(going, now)
  return Math.hypot((going.to[AT.x] ?? 0) - (at[AT.x] ?? 0), (going.to[AT.y] ?? 0) - (at[AT.y] ?? 0))
}
/** Where two goals' names come on each other as they go, the one with farther to go is put out until it is past the other. */
const YIELDS = { is: 0.06, ms: 90, by: 2 }
interface Named {
  el: HTMLElement
  left: number
}
const touches = (a: DOMRect, b: DOMRect) =>
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > YIELDS.by &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > YIELDS.by
function yielding(names: readonly Named[], now: number) {
  // Where they are is read once, after all of them are written.
  const order = names
    .toSorted((a, b) => a.left - b.left)
    .map(({ el, left }) => ({ el, left, at: el.getBoundingClientRect() }))
  order.forEach(({ el, left, at }, i) => {
    const was = lights.get(el) ?? { is: 1, at: now }
    const under = left > 0 && order.slice(0, i).some((o) => touches(o.at, at))
    const by = Math.min(50, now - was.at) / YIELDS.ms
    const is = Math.min(1, Math.max(YIELDS.is, was.is + (under ? -by : by)))
    lights.set(el, { is, at: now })
    if (is !== was.is) el.style.opacity = is === 1 ? '' : short(is)
  })
}

/** A piece's words go with the hand over it, and lean as it flies; what is on the floor, or in an outline there, stays. */
function writeOn(el: HTMLElement, going: Going, { lie, k, now }: { lie: Lie; k: number; now: number }) {
  const at = valueAt(going, now)
  if (el.dataset.rides !== undefined) uncover(el, going, now)
  if (!isPiece(el)) return write(el, at, { lie, k })
  fade(el, going, now)
  const swell = swellAt(pointOf(at), Number.parseFloat(el.style.width) || 0, now)
  return write(el, risen(at, swell), { lie, k, lean: leanOf(going, now, AT) })
}

export function wordsOn(stage: HTMLElement): Words {
  const goingOf = goings(stage)
  let last: { c: Camera; view: View } | null = null
  let [k, said] = [0, 0]
  let frame = 0

  /** Writes them all, and says whether any is still on its way. */
  const put = (): boolean => {
    if (!last) return false
    const now = performance.now()
    const lie = lieOf(last.c, last.view)
    let on = stirred(now)
    const names: Named[] = []
    for (const el of stage.querySelectorAll<HTMLElement>('[data-placed]')) {
      const going = goingOf(el, now)
      writeOn(el, going, { lie, k, now })
      on ||= moving(going, now)
      if (el.classList.contains('land-name')) names.push({ el, left: leftOf(going, now) })
    }
    if (names.some((n) => n.left > 0 || (lights.get(n.el)?.is ?? 1) < 1)) yielding(names, now)
    for (const el of stage.querySelectorAll('[data-thread]')) {
      const going = goingOf(el, now)
      draw(el, valueAt(going, now), lie, last.c.k)
      on ||= moving(going, now)
    }
    return on
  }
  const step = () => {
    frame = put() ? requestAnimationFrame(step) : 0
  }
  const wake = () => {
    if (frame === 0) frame = requestAnimationFrame(step)
  }
  const quiet = onStrike(wake)
  return {
    look: (c, view, nears = c.k) => {
      last = { c, view }
      // What fades or grows with nearness reads this, and with it all that is on the stage is worked out again; a move that comes no nearer leaves it.
      if (nears !== said) {
        stage.style.setProperty('--k', short(nears))
        stage.toggleAttribute('data-afar', nears < UNREAD)
        stage.toggleAttribute('data-small', nears < SMALL)
        stage.toggleAttribute('data-tiny', nears < TINY)
      }
      said = nears
      k = c.k
      if (put()) wake()
    },
    follow: () => {
      cancelAnimationFrame(frame)
      step()
    },
    stop: () => {
      quiet()
      cancelAnimationFrame(frame)
    },
  }
}
