// Every figure in a box, alive (docs/plans/table-figures.md): each is drawn on its own canvas, and again only when something
// of it changed. Where nothing should move, or a card is too slow for it, they sit still and only their light says who is
// heard. Whoever has them says what each attends to: the table (map/use-seated.ts), and the room (StageFigures.tsx).
import { AT_REST, born, live, samePose, type Attends, type Living } from './alive.ts'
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

/** As many dots as it is shown with; true when that changed, and what was drawn is gone. */
export function sized(canvas: HTMLCanvasElement): boolean {
  const size = Math.min(DOTS.across, Math.round(canvas.offsetWidth * Math.min(DOTS.each, window.devicePixelRatio || 1)))
  if (canvas.width === size && canvas.height === size) return false
  Object.assign(canvas, { width: size, height: size })
  return true
}

/** Someone who sits still: turned as they rest, whoever speaks, and lit while they are heard. */
const stillOf = ({ loud }: Attends, yaw: number) => ({ ...AT_REST, yaw, voice: loud === null ? 0 : STEADY })

export type Lives = Map<string, Living>

interface Sitting {
  /** What the one drawn there attends to; null while they are not there. */
  attends: (canvas: HTMLCanvasElement) => Attends | null
  /** Which way they are turned with nobody to attend to; left out, to the front. */
  rests?: (canvas: HTMLCanvasElement) => number
}

function drawnOn(studio: Studio, lives: Lives, { attends, rests = () => 0 }: Sitting) {
  const drawn = new WeakMap<HTMLCanvasElement, Look>()
  return (canvas: HTMLCanvasElement, now: number, dt: number, still: boolean) => {
    const id = canvas.dataset.figure ?? ''
    const [look, to] = [figureOf(id), attends(canvas)]
    if (!look || !to) return
    const was = lives.get(id) ?? born(now, Math.random)
    const is = still ? { ...was, pose: stillOf(to, rests(canvas)) } : live(was, to, now, dt, Math.random)
    lives.set(id, is)
    const fresh = sized(canvas)
    if (!fresh && drawn.get(canvas) === look && samePose(was.pose, is.pose)) return
    studio.draw(canvas, look, is.pose)
    drawn.set(canvas, look)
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
    for (const canvas of box.querySelectorAll<HTMLCanvasElement>('canvas[data-figure]')) draw(canvas, now, dt, still)
  }
  frame = requestAnimationFrame(step)
  return () => cancelAnimationFrame(frame)
}
