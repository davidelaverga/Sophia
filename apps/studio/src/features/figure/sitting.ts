// Every figure in a box, alive (docs/plans/table-figures.md): each is drawn on its own canvas, and again only when something
// of it changed. Where nothing should move, or a card is too slow for it, they sit still and only their light says who is
// heard. Whoever has them says what each attends to: the table (map/use-seated.ts), and the room (StageFigures.tsx).
import { AT_REST, born, live, samePose, type Attends, type Living, type Pose } from './alive.ts'
import { moved, posed, type Moved } from './gestures.ts'
import { figureOf } from './kept.ts'
import type { Look } from './look.ts'
import { figureStudio, type Studio } from './studio.ts'

/** Between one drawing and the next, in milliseconds. */
const PACE = 38
/** The most dots there are for one of the page's, and across a figure however large it is shown. */
const DOTS = { each: 2, across: 420 }
/** How lit someone is who speaks where nothing moves, and the least of it where it does, between two words. */
const STEADY = 0.6
const LEAST = 0.16

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** How loud someone is who has a voice now; between two words they still have it. */
export const heardAt = (level: number) => Math.max(LEAST, level)

/** Whoever has come nearer than their own seat sees them so much larger (map/set/look.ts): they are drawn finer by halves, so a way there
 * has them drawn anew only once or twice. */
const nearerBy = (canvas: HTMLCanvasElement): number => {
  const larger = Number(canvas.closest<HTMLElement>('[data-table]')?.style.getPropertyValue('--go-k') ?? 1)
  return Math.max(1, Math.ceil(larger * 2 - 0.2) / 2)
}

/** As many dots as it is shown with; true when that changed, and what was drawn is gone. */
export function sized(canvas: HTMLCanvasElement): boolean {
  const each = Math.min(DOTS.each, window.devicePixelRatio || 1)
  const size = Math.min(DOTS.across, Math.round(canvas.offsetWidth * each * nearerBy(canvas)))
  if (canvas.width === size && canvas.height === size) return false
  Object.assign(canvas, { width: size, height: size })
  return true
}

/** Someone who sits still: turned as they rest, whoever speaks, and lit while they are heard. */
const stillOf = ({ loud, body = 0 }: Attends, yaw: number) => ({
  ...AT_REST,
  yaw,
  body,
  voice: loud === null ? 0 : STEADY,
})

/** How a figure is now, for who shows it elsewhere than on the page: which drawing of it this is, how far up the whole of
 * them is, and how much they give, in parts of their size. */
export interface Shown {
  turn: number
  up: number
  tall: number
}
const AS_THEY_SIT: Shown = { turn: 0, up: 0, tall: 0 }
const shown = new WeakMap<HTMLCanvasElement, Shown>()
export const shownOn = (canvas: HTMLCanvasElement): Shown => shown.get(canvas) ?? AS_THEY_SIT

const told = new Set<() => void>()
/** Told whenever a figure is another than it was. */
export function onFace(tell: () => void): () => void {
  told.add(tell)
  return () => told.delete(tell)
}

/** Who asks with a hand up sits up for it, by this much of their size. */
const SITS_UP = 0.055

function become(canvas: HTMLCanvasElement, does: Moved | null, { upL, upR }: Pose, drawn: boolean) {
  const was = shownOn(canvas)
  const [up, tall] = [(does?.hop ?? 0) + SITS_UP * Math.max(upL, upR), does?.stretch ?? 0]
  if (!drawn && was.up === up && was.tall === tall) return
  shown.set(canvas, { turn: was.turn + (drawn ? 1 : 0), up, tall })
  for (const tell of told) tell()
}

export type Lives = Map<string, Living>

interface Sitting {
  /** Told before all of them are drawn, once each time. */
  before?: () => void
  /** What the one drawn there attends to; null while they are not there. */
  attends: (canvas: HTMLCanvasElement) => Attends | null
  /** Which way they are turned with nobody to attend to; left out, to the front. */
  rests?: (canvas: HTMLCanvasElement) => number
}

interface Drawn {
  look: Look
  pose: Pose
}
const isDrawn = (last: Drawn | undefined, look: Look, pose: Pose) => last?.look === look && samePose(last.pose, pose)

function drawnOn(studio: Studio, lives: Lives, { attends, rests = () => 0 }: Sitting) {
  const drawn = new WeakMap<HTMLCanvasElement, Drawn>()
  return (canvas: HTMLCanvasElement, now: number, dt: number, still: boolean) => {
    const id = canvas.dataset.figure ?? ''
    const [look, to] = [figureOf(id), attends(canvas)]
    if (!look || !to) return
    const was = lives.get(id) ?? born(now, Math.random)
    const is = still ? { ...was, pose: stillOf(to, rests(canvas)) } : live(was, to, now, dt, Math.random)
    lives.set(id, is)
    const does = to.doing && !still ? moved(to.doing.gesture, now - to.doing.since) : null
    const pose = does ? posed(is.pose, does, to.side) : is.pose
    const same = isDrawn(drawn.get(canvas), look, pose)
    const again = sized(canvas) || !same
    if (again) {
      studio.draw(canvas, look, pose)
      drawn.set(canvas, { look, pose })
    }
    become(canvas, does, is.pose, again)
  }
}

/** Draws those in `box` until told to stop; undefined where none can be drawn. */
export function sitting(box: HTMLElement, lives: Lives, how: Sitting): (() => void) | undefined {
  const studio = figureStudio()
  if (!studio) return undefined
  const draw = drawnOn(studio, lives, how)
  let [frame, last] = [0, performance.now()]
  const step = (now: number) => {
    frame = requestAnimationFrame(step)
    if (now - last < PACE) return
    const [dt, still] = [Math.min(200, now - last), calm() || studio.slow()]
    last = now
    // Out of sight nothing has a size, nor a way to look at anything: they go on when they are seen again.
    if (box.clientWidth === 0) return
    how.before?.()
    for (const canvas of box.querySelectorAll<HTMLCanvasElement>('canvas[data-figure]')) draw(canvas, now, dt, still)
  }
  frame = requestAnimationFrame(step)
  return () => cancelAnimationFrame(frame)
}
