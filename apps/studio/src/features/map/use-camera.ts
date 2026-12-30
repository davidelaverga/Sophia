// Moves the map's camera and tells the words on the stage of every look (words.ts), so a move redraws the page without
// React; the drawing under them (scene/) is told in the same breath, so the two never part. A press flies there, with the
// speed it had if it was on its way elsewhere; the wheel, a drag or two fingers move it by hand (use-hand.ts), and where that
// leaves it is told once it rests. The eye leans a little with the pointer, as a head does over a model. With reduced motion
// every move is where it ends, and the eye keeps still.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { ease, held, onMap, pathOf, timeOf, viewBetween, type Camera, type Path, type View } from './camera.ts'
import { crossing, type Way } from './cross.ts'
import type { Box, Point } from './map-layout.ts'
import { carried, isPast, partOf } from './momentum.ts'
import { handAt } from './touch.ts'
import { useHand, type Hand } from './use-hand.ts'
import { wordsOn, type Words } from './words.ts'

/** How long after the last move by hand it is at rest. */
const REST = 170
/** How long it takes to come back from past its edge. */
const BACK = 520

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export interface Flying {
  /** Goes there, in the time that far takes, or in `ms`; at once when that is 0. */
  to: (camera: Camera, ms?: number) => void
  /** Comes to its first look: from the one the room was seen by until now, or from a little farther off. */
  open: (camera: Camera, ms: number) => void
  now: () => Camera
  /** Where it is going, or is as it stands. */
  bound: () => Camera
}

/** A look the room is seen by. */
export interface Look {
  c: Camera
  view: View
}

/** From where the first look of all comes, as a part of how near it ends. */
const AFAR = 0.82

interface Bounds {
  view: View
  /** The map's own edge, and the furthest it is looked at from. */
  box: Box
  least: number
  /** Told of every look, to draw it. */
  seen: (c: Camera, view: View) => void
  /** The look the section before this one left the room at, in this stage's own terms (world/). */
  before?: (() => Look | null) | undefined
  /** Where one comes to who goes on going farther than that. */
  beyond?: Way | null | undefined
}

/** What only a hand asks of a look: how far it may go. */
const NOWHERE = { box: { left: 0, top: 0, right: 0, bottom: 0 }, least: 0 }

/** The words on the stage, each kept on its place through every look and whatever the page draws anew. */
function useWords(stage: RefObject<HTMLElement | null>) {
  const words = useRef<Words | null>(null)
  // Whatever the page has drawn anew, or given another place, is put there before it is seen.
  useLayoutEffect(() => words.current?.follow())
  useEffect(
    () => () => {
      words.current?.stop()
      words.current = null
    },
    [],
  )
  return useCallback(
    (c: Camera, view: View, nears?: number) => {
      if (stage.current) (words.current ??= wordsOn(stage.current)).look(c, view, nears)
    },
    [stage],
  )
}

/** How fast a look goes: over the map, and nearer. */
interface Pace extends Point {
  k: number
}
const STILL: Pace = { x: 0, y: 0, k: 0 }
/** Drawn longer ago than this, it is standing. */
const STANDS = 70

const paceOf = (a: Camera, b: Camera, ms: number): Pace => ({
  x: (b.x - a.x) / ms,
  y: (b.y - a.y) / ms,
  k: Math.log(b.k / a.k) / ms,
})

/** A flight that begins as fast as the camera was going, and not at its own pace: it turns, and never jerks. */
function turning(path: Path, takes: number, had: Pace): (t: number) => Camera {
  const own = paceOf(path.at(0), path.at(0.001), 0.001 * takes)
  const [x, y, k] = [had.x - own.x, had.y - own.y, had.k - own.k]
  return (t) => {
    const c = path.at(t)
    if (t >= 1) return c
    const ms = t * takes
    return { ...c, x: c.x + carried(x, ms), y: c.y + carried(y, ms), k: c.k * Math.exp(carried(k, ms)) }
  }
}

/** Where on the stage the pointer is, as the model feels it: it follows a little behind, and comes and goes softly. */
interface Touch extends Point {
  there: number
}

/** Where the camera is, and how it is told to the page and the drawing: every look goes through here. */
function useLook(stage: RefObject<HTMLElement | null>, bounds: RefObject<Bounds>) {
  const at = useRef<Camera>({ x: 0, y: 0, k: 0.3 })
  const lean = useRef<Point>({ x: 0, y: 0 })
  const touch = useRef<Touch>({ x: 0, y: 0, there: 0 })
  const pace = useRef<Pace & { at: number }>({ ...STILL, at: 0 })
  const place = useWords(stage)
  // The view another section left, while it is on its way to being this one's; and the last one drawn.
  const leaving = useRef<View | null>(null)
  const drawn = useRef<View | null>(null)
  // How near it is to come, on its way into a section.
  const nears = useRef<number | undefined>(undefined)
  const draw = useCallback(
    (to: Camera, t = 1) => {
      const c = { ...to, lean: lean.current }
      const own = bounds.current.view
      const view = leaving.current && t < 1 ? viewBetween(leaving.current, own, ease(t)) : own
      const now = performance.now()
      const since = now - pace.current.at
      if (since > 2) pace.current = { ...(since < STANDS ? paceOf(at.current, c, since) : STILL), at: now }
      at.current = c
      handAt(onMap(c, view, touch.current), touch.current.there)
      drawn.current = view
      place(c, view, t < 1 ? nears.current : undefined)
      bounds.current.seen(c, view)
    },
    [place, bounds],
  )
  const had = useCallback((now: number): Pace => (now - pace.current.at < STANDS ? pace.current : STILL), [])
  return { at, lean, touch, leaving, drawn, nears, draw, had }
}

/** The flight itself: one at a time, each from wherever the last one had got to. */
function useFlight(stage: RefObject<HTMLElement | null>, bounds: RefObject<Bounds>) {
  const { at, lean, touch, leaving, drawn, nears, draw, had } = useLook(stage, bounds)
  const frame = useRef(0)
  const goal = useRef<Camera | null>(null)
  const halt = useCallback(() => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
  }, [])
  const to = useCallback(
    (target: Camera, ms?: number) => {
      halt()
      nears.current = undefined
      if (ms === 0 || calm()) {
        leaving.current = null
        return draw(target)
      }
      // From the view it is seen by now, which another section, a panel or a turn on the way may have left otherwise.
      leaving.current = drawn.current === bounds.current.view ? null : drawn.current
      const path = pathOf(at.current, target)
      goal.current = target
      const began = performance.now()
      const takes = ms ?? timeOf(path)
      const way = turning(path, takes, had(began))
      const step = () => {
        const t = (performance.now() - began) / takes
        draw(way(t), t)
        if (t >= 1) leaving.current = null
        frame.current = t < 1 ? requestAnimationFrame(step) : 0
      }
      frame.current = requestAnimationFrame(step)
      return undefined
    },
    [draw, halt, had, bounds, at, leaving, drawn, nears],
  )
  const open = useCallback(
    (target: Camera, ms: number) => {
      const before = calm() ? null : (bounds.current.before?.() ?? null)
      if (before) {
        at.current = before.c
        leaving.current = before.view
        drawn.current = before.view
      } else draw({ ...target, k: target.k * AFAR })
      to(target, ms)
      nears.current = target.k
    },
    [bounds, draw, to, at, leaving, drawn, nears],
  )
  useEffect(() => halt, [halt])
  const bound = useCallback(() => (frame.current !== 0 && goal.current) || at.current, [at])
  return { at, lean, touch, draw, to, open, halt, bound, flying: () => frame.current !== 0 }
}

type Flight = ReturnType<typeof useFlight>

/** How soon the eye is most of the way to where the pointer leans it, in ms; and the model under a hand, sooner. */
const LEANS = { eye: 190, hand: 70, comes: 120 }
/** How far what is under a press gives way, against how far it had risen. */
const PRESSED = -0.75

const towards = (from: Point, to: Point, by: number) => ({
  x: from.x + (to.x - from.x) * by,
  y: from.y + (to.y - from.y) * by,
})
const near = (a: Point, b: Point, least: number) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < least

/** What a pointer does to the look, until it has come to where the pointer has it. */
function leaning({ lean, touch }: Flight, again: () => void) {
  let to: Point = { x: 0, y: 0 }
  let hand: Touch = { x: 0, y: 0, there: 0 }
  let frame = 0
  let last = 0
  const step = (now: number) => {
    const dt = Math.min(60, Math.max(1, now - last))
    last = now
    const [eye, felt] = [towards(lean.current, to, partOf(dt, LEANS.eye)), touch.current]
    const next = {
      ...towards(felt, hand, partOf(dt, LEANS.hand)),
      there: felt.there + (hand.there - felt.there) * partOf(dt, LEANS.comes),
    }
    const there = near(to, eye, 0.004) && near(hand, next, 0.4) && Math.abs(hand.there - next.there) < 0.01
    lean.current = there ? to : eye
    touch.current = there ? hand : next
    again()
    frame = there ? 0 : requestAnimationFrame(step)
  }
  const wake = () => {
    if (frame !== 0) return
    last = performance.now()
    frame = requestAnimationFrame(step)
  }
  return {
    lean: (p: Point) => {
      to = p
      wake()
    },
    /** Felt here; from nowhere it comes up where the pointer is, and never from where the last one left. */
    feel: (p: Point, there: number) => {
      hand = { ...p, there }
      if (Math.abs(touch.current.there) < 0.05) touch.current = { ...p, there: touch.current.there }
      wake()
    },
    gone: () => {
      to = { x: 0, y: 0 }
      hand = { ...hand, there: 0 }
      wake()
    },
    stop: () => {
      cancelAnimationFrame(frame)
      touch.current = { x: 0, y: 0, there: 0 }
      handAt(touch.current, 0)
    },
  }
}

/** What is being read keeps still under the pointer. */
const onPage = (e: PointerEvent) => e.target instanceof Element && e.target.closest('[data-rides]') !== null

/**
 * The eye leans with a pointer that hovers over `page`, a little: what is nearer moves more, and the model is seen to be
 * there. What stands under the pointer rises to it, and gives way under a press (touch.ts).
 */
function useLean(page: RefObject<HTMLElement | null>, stage: RefObject<HTMLElement | null>, flight: Flight) {
  const now = useRef(flight)
  useEffect(() => {
    now.current = flight
  })
  useEffect(() => {
    const el = page.current
    if (!el || calm()) return undefined
    // A flight draws every frame itself, and takes the lean with it.
    const leans = leaning(now.current, () => {
      const { flying, draw, at } = now.current
      if (!flying()) draw(at.current)
    })
    const on = (e: PointerEvent): Point => {
      const box = stage.current?.getBoundingClientRect()
      return { x: e.clientX - (box?.left ?? 0), y: e.clientY - (box?.top ?? 0) }
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons !== 0) return
      if (onPage(e)) return leans.gone()
      leans.lean({ x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 })
      return leans.feel(on(e), 1)
    }
    const press = (e: PointerEvent) => {
      if (e.button === 0 && !onPage(e)) leans.feel(on(e), PRESSED)
    }
    const letGo = (e: PointerEvent) => leans.feel(on(e), e.pointerType === 'mouse' && !onPage(e) ? 1 : 0)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerdown', press)
    el.addEventListener('pointerup', letGo)
    el.addEventListener('pointercancel', leans.gone)
    el.addEventListener('pointerleave', leans.gone)
    return () => {
      leans.stop()
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerdown', press)
      el.removeEventListener('pointerup', letGo)
      el.removeEventListener('pointercancel', leans.gone)
      el.removeEventListener('pointerleave', leans.gone)
    }
  }, [page, stage])
}

/** A look that no hand moves: it flies where it is told, and leans with the pointer over `page` (Home's table). */
export function useGaze(
  stage: RefObject<HTMLElement | null>,
  page: RefObject<HTMLElement | null>,
  bounds: Pick<Bounds, 'view' | 'seen' | 'before'>,
): Flying {
  const known = useRef<Bounds>({ ...bounds, ...NOWHERE })
  const flight = useFlight(stage, known)
  const { at, to, open, bound } = flight
  useLean(page, stage, flight)
  useLayoutEffect(() => {
    known.current = { ...bounds, ...NOWHERE }
  })
  return useMemo(() => ({ to, open, bound, now: () => at.current }), [to, open, at, bound])
}

/** How much farther it gives before it crosses to what is around it. */
const GIVES = 0.12

/** The hand past the farthest look: the map gives, and comes back to where it was unless it crosses. */
function useBeyond({ at, draw, to, halt }: Flight, known: RefObject<Bounds>) {
  const beyond = useMemo(() => {
    let from: Camera | null = null
    return crossing({
      way: (farther) => (farther ? (known.current.beyond ?? null) : null),
      pulled: (part) => {
        from ??= at.current
        if (part === null) {
          to(from, BACK)
          from = null
        } else if (!calm()) {
          halt()
          draw({ ...from, k: from.k * (1 - GIVES * part) })
        }
      },
    })
  }, [at, draw, to, halt, known])
  useEffect(() => beyond.stop, [beyond])
  return beyond
}

/** `onRest` is told where a move by hand left the camera. */
export function useCamera(stage: RefObject<HTMLElement | null>, bounds: Bounds, onRest: (c: Camera) => void): Flying {
  const known = useRef(bounds)
  const rested = useRef(onRest)
  const flight = useFlight(stage, known)
  const { at, draw, to, open, halt, bound } = flight
  useLean(stage, stage, flight)
  const beyond = useBeyond(flight, known)
  useEffect(() => {
    known.current = bounds
    rested.current = onRest
  })
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const settles = useRef<() => void>(() => {})
  const hand = useMemo<Hand>(
    () => ({
      look: () => at.current,
      reach: () => known.current,
      move: (next) => {
        halt()
        draw(next)
      },
      rest: () => {
        clearTimeout(timer.current)
        // Pulled past the edge it comes back, and that is where it is left.
        const [c, { box }] = [at.current, known.current]
        const is = held(c, box)
        if (isPast(c, box)) to(is, BACK)
        timer.current = setTimeout(() => rested.current(is), REST)
      },
      beyond,
    }),
    [at, draw, halt, to, beyond],
  )
  useHand(stage, hand, settles)
  useEffect(() => () => clearTimeout(timer.current), [])
  // Sent somewhere, it stops doing what a hand left it doing.
  return useMemo(() => {
    const sent =
      <A extends unknown[]>(go: (...how: A) => void) =>
      (...how: A) => {
        settles.current()
        go(...how)
      }
    return { to: sent(to), open: sent(open), bound, now: () => at.current }
  }, [to, open, at, bound])
}
