// Has something of the page hang on the wall of the room (shown.ts), drawn by its own transform: it comes from where someone sits, goes to its
// place there and to another when it has one, and back to them when it is over. Whatever it is on its way to, it turns from where it is; and it
// goes with the wall as the eye moves. Outside React: each is a frame of its own, and nothing of the page is laid out again.
import { lapse } from '../../../app/spring.ts'
import { cornersNow, onSeen, type Corners } from '../set/look.ts'
import { matrixOf, onto } from '../make/quad.ts'
import { resting, rests, sprung, type Part } from '../../voice/ledge.ts'
import type { Rect } from '../make/laid.ts'
import { between, cornersOf } from './shown.ts'

/** How long it takes to come from a seat, in milliseconds, and how far over the straight way it goes, in the page's pixels. */
const COMES = 860
const LIFT = 70
/** The spring is of the page's pixels: a part of the board is so many. */
const FINE = 1000
const part = ({ x, y, w, h }: Rect): Part => ({ x: x * FINE, y: y * FINE, w: w * FINE, h: h * FINE, r: 0 })
const rect = ({ x, y, w, h }: Part): Rect => ({ x: x / FINE, y: y / FINE, w: w / FINE, h: h / FINE })

const TURNS = 420
/** Turned a quarter in all of the window under the bar, as large as it can be there: its own upper left is at the upper right of that. */
function turnedIn(el: HTMLElement, own: { w: number; h: number }): Corners {
  const on = el.offsetParent?.getBoundingClientRect() ?? new DOMRect()
  const tall = window.innerHeight - on.top
  const k = Math.min(tall / own.w, window.innerWidth / own.h)
  const [w, h] = [own.h * k, own.w * k]
  const [x, y] = [(window.innerWidth - w) / 2 - on.left, (tall - h) / 2]
  return [
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
    { x, y },
  ]
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface Hanging {
  /** Its own size, in its own pixels. */
  own: { w: number; h: number }
  /** Where whoever shows it sits, on the stage; null where nobody sees them. */
  seat: () => Rect | null
  /** It is back where it came from. */
  gone: () => void
  /** Told where its corners are on the stage, each time it is drawn: what is said of it is on the page, beside it. */
  tells: (at: Corners, turned: boolean) => void
}

export interface Hangs {
  goes: (to: Rect, own: Hanging['own']) => void
  /** On a phone it has the whole window once it is opened, turned a quarter: it is read by turning the phone. */
  turns: (is: boolean) => void
  /** Back to whoever shows it, or on the wall again. */
  leaves: (is: boolean) => void
  /** Drawn again where it is. */
  again: () => void
  stop: () => void
}

/** The page has it there; what is written on it is as large as on the page, however far off that is. */
function lays(el: HTMLElement, at: Corners, { w, h }: Hanging['own'], come: number): void {
  el.style.transform = matrixOf(onto(at, w, h))
  el.toggleAttribute('data-flying', come < 1)
  el.style.opacity = String(Math.min(1, come * 5))
  el.style.setProperty('--k', String(w / Math.max(1, Math.hypot(at[1].x - at[0].x, at[1].y - at[0].y))))
}

export function hangs(el: HTMLElement, first: Rect, { own: sized, seat, gone, tells }: Hanging): Hangs {
  let own = sized
  let is = resting(part(first))
  let [come, to] = [calm() ? 1 : 0, 1]
  let [frame, last, home] = [0, 0, seat()]
  let [turned, turnsTo] = [0, 0]
  const draw = () => {
    const wall = cornersNow(rect(is.at))
    el.toggleAttribute('data-hung', wall !== null)
    if (!wall) return
    home = seat() ?? home
    const hung = come >= 1 || !home ? wall : between(cornersOf(home), wall, come, LIFT)
    const at = turned === 0 ? hung : between(hung, turnedIn(el, own), turned, 0)
    lays(el, at, own, come)
    tells(at, turned > 0.5)
  }
  const step = (now: number) => {
    const dt = last === 0 ? 16 : lapse(now, last, 64)
    last = now
    come = calm() ? to : to > come ? Math.min(to, come + dt / COMES) : Math.max(to, come - dt / (COMES * 0.7))
    is = calm() ? resting(is.to) : sprung(is, dt / 1000)
    turned = calm() ? turnsTo : turned + Math.sign(turnsTo - turned) * Math.min(Math.abs(turnsTo - turned), dt / TURNS)
    draw()
    const there = come === to && turned === turnsTo && rests(is)
    frame = there ? 0 : requestAnimationFrame(step)
    if (!there) return
    last = 0
    if (to === 0) gone()
  }
  const go = () => {
    if (frame === 0) frame = requestAnimationFrame(step)
  }
  const quiet = onSeen(() => {
    if (frame === 0) draw()
  })
  draw()
  go()
  return {
    goes: (next, size) => {
      own = size
      is = { ...is, to: part(next) }
      go()
    },
    turns: (whole) => {
      turnsTo = whole ? 1 : 0
      go()
    },
    leaves: (away) => {
      to = away ? 0 : 1
      go()
    },
    again: draw,
    stop: () => {
      cancelAnimationFrame(frame)
      quiet()
    },
  }
}
