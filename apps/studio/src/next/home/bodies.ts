// One thing on Home as it moves (use-float.ts): where it stands, how far it is off there, and how far up it is from the
// piece of the model it was lifted from. Each step works out where it heads and writes it on the element; nothing here
// reads the page.
import { atRest, laid, readable, rising, sprung, still } from './float.ts'
import type { Lie, Matrix, Spring, Stuff } from './float.ts'
import type { Box } from './scatter.ts'

export interface Body {
  readonly id: string
  readonly el: HTMLElement
  /** Where it stands in the air, and how large the layout made it. */
  place: Box
  /** Off its place, and turned by the hand that passes or carries it. */
  x: Spring
  y: Spring
  tilt: Spring
  lean: Spring
  size: Spring
  /** 0 lying on its piece, 1 standing. */
  up: Spring
  /** Not lifted before this moment; null once it was. */
  waits: number | null
  /** Its press settled it: it goes back to its piece. */
  going: boolean
  /** Home is being left: it lies down on its piece whole, at once. */
  leaves: boolean
}

export const bodyOf = (id: string, el: HTMLElement, place: Box, waits: number | null): Body => ({
  id,
  el,
  place,
  x: still(0),
  y: still(0),
  tilt: still(0),
  lean: still(0),
  size: still(1),
  up: still(waits === null ? 1 : 0),
  waits,
  going: false,
  leaves: false,
})

/** Where one heads now. */
export interface Heading {
  x: number
  y: number
  size: number
  /** 1 while it is out of the way of the one that was opened. */
  away: number
  /** In the hand: it follows closely, and leans into the way it is carried. */
  held: boolean
}

const SOFT: Stuff = { pull: 130, drag: 17 }
const HAND: Stuff = { pull: 620, drag: 38 }
const LIFT: Stuff = { pull: 78, drag: 13.5 }
const FALL: Stuff = { pull: 150, drag: 21 }
const DOWN: Stuff = { pull: 330, drag: 35 }
const TURN: Stuff = { pull: 150, drag: 12 }

const clamp = (n: number, most: number) => Math.max(-most, Math.min(most, n))

/** Whether it is up or down as it should be, on its place, and turned no more. */
const settled = (body: Body, to: Heading, up: number, [turn, lean]: readonly [number, number]): boolean =>
  body.waits === null &&
  atRest(body.up, up, 0.002) &&
  atRest(body.x, to.x) &&
  atRest(body.y, to.y) &&
  atRest(body.size, to.size, 0.0006) &&
  atRest(body.tilt, turn, 0.02) &&
  atRest(body.lean, lean, 0.02)

const fallOf = ({ going, leaves }: Body): Stuff => {
  if (leaves) return DOWN
  return going ? FALL : LIFT
}

/** Everything about it a step later; true while any of it is still on its way. */
export function stepBody(body: Body, to: Heading, dt: number): boolean {
  const stuff = to.held ? HAND : SOFT
  body.x = sprung(body.x, to.x, dt, stuff)
  body.y = sprung(body.y, to.y, dt, stuff)
  body.size = sprung(body.size, to.size, dt, SOFT)
  const up = body.going || body.leaves ? 0 : 1
  if (body.waits === null) body.up = sprung(body.up, up, dt, fallOf(body))
  const [turn, lean] = to.held ? [clamp(body.x.v * 0.006, 7), clamp(-body.y.v * 0.006, 9)] : [0, 0]
  body.tilt = sprung(body.tilt, turn, dt, TURN)
  body.lean = sprung(body.lean, lean, dt, TURN)
  return !settled(body, to, up, [turn, lean])
}

/** Where it ends, at once. */
export function restBody(body: Body, to: Heading) {
  body.waits = null
  body.x = still(to.x)
  body.y = still(to.y)
  body.size = still(to.size)
  body.tilt = still(0)
  body.lean = still(0)
  body.up = still(body.going || body.leaves ? 0 : 1)
}

/** What is left of it once a press settled it: the pill that says so, in its middle. */
const PILL = { w: 200, h: 46 }

/** The way it lies on its piece: the whole of it, or, going back, the pill. */
function lieOf({ place, going }: Body, lie: Lie, air: { left: number; top: number }): Matrix {
  const [w, h] = [place.right - place.left, place.bottom - place.top]
  const [left, top] = [air.left + place.left, air.top + place.top]
  if (!going) return laid(lie, w, h, left, top)
  const [ox, oy] = [(w - PILL.w) / 2, (h - PILL.h) / 2]
  const [a, b, c, d, e, f] = laid(lie, PILL.w, PILL.h, left + ox, top + oy)
  return [a, b, c, d, e + ox - a * ox - c * oy, f + oy - b * ox - d * oy]
}

const at = (n: number) => String(Math.round(n * 1000) / 1000)

/** Writes it on the page. `rests` puts it on whole pixels: its words are sharp. */
export function drawBody(body: Body, to: Heading, lie: Lie | null, air: { left: number; top: number }, rests: boolean) {
  const { el, place, up } = body
  const px = (n: number) => (rests ? Math.round(n) : n)
  const [x, y] = [px(body.x.at), px(body.y.at)]
  const [w, h] = [place.right - place.left, place.bottom - place.top]
  const flies = lie !== null && (!rests || body.going)
  const m: Matrix = flies ? rising(lieOf(body, lie, air), up.at, x, y) : [1, 0, 0, 1, x, y]
  const turned = rests
    ? ''
    : ` translate(${at(w / 2)}px,${at(h / 2)}px) perspective(1100px) rotateX(${at(body.lean.at)}deg) rotateY(${at(body.tilt.at)}deg) scale(${at(body.size.at)}) translate(${at(-w / 2)}px,${at(-h / 2)}px)`
  el.style.transform = `matrix(${m.map(at).join(',')})${turned}`
  const there = body.waits === null ? Math.min(1, body.going ? up.at * 5 : 0.25 + up.at * 5) : 0
  el.style.opacity = to.away > 0 ? at(Math.max(0, 1 - Math.hypot(x, y) / 260)) : there >= 1 ? '' : at(there)
  el.style.setProperty('--seen', body.going ? '1' : at(readable(up.at)))
}
