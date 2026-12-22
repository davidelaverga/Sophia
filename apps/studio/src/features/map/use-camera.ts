// Moves the map's camera and tells the words on the stage of every look (words.ts), so a move redraws the page without
// React; the drawing under them (scene/) is told in the same breath, so the two never part. A press flies there; the wheel, a
// drag or two fingers move it by hand, and where that leaves it is told once it rests. The eye leans a little with the pointer, as a head does
// over a model. With reduced motion every move is where it ends, and the eye keeps still.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import { carry, ease, held, pathOf, timeOf, viewBetween, zoomAt, type Camera, type View } from './camera.ts'
import type { Box, Point } from './map-layout.ts'
import { wordsOn, type Words } from './words.ts'

/** How long after the last move by hand it is at rest. */
const REST = 170

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export interface Flying {
  /** Goes there, in the time that far takes, or in `ms`; at once when that is 0. */
  to: (camera: Camera, ms?: number) => void
  /** Comes to its first look: from the one the room was seen by until now, or from a little farther off. */
  open: (camera: Camera, ms: number) => void
  now: () => Camera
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
    (c: Camera, view: View) => {
      if (stage.current) (words.current ??= wordsOn(stage.current)).look(c, view)
    },
    [stage],
  )
}

/** The flight itself: one at a time, each from wherever the last one had got to. */
function useFlight(stage: RefObject<HTMLElement | null>, bounds: RefObject<Bounds>) {
  const at = useRef<Camera>({ x: 0, y: 0, k: 0.3 })
  const lean = useRef<Point>({ x: 0, y: 0 })
  const frame = useRef(0)
  const place = useWords(stage)
  // The view another section left, while it is on its way to being this one's; and the last one drawn.
  const leaving = useRef<View | null>(null)
  const drawn = useRef<View | null>(null)
  const draw = useCallback(
    (to: Camera, t = 1) => {
      const c = { ...to, lean: lean.current }
      const own = bounds.current.view
      const view = leaving.current && t < 1 ? viewBetween(leaving.current, own, ease(t)) : own
      at.current = c
      drawn.current = view
      place(c, view)
      bounds.current.seen(c, view)
    },
    [place, bounds],
  )
  const halt = useCallback(() => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
  }, [])
  const to = useCallback(
    (target: Camera, ms?: number) => {
      halt()
      if (ms === 0 || calm()) {
        leaving.current = null
        return draw(target)
      }
      // From the view it is seen by now, which another section, a panel or a turn on the way may have left otherwise.
      leaving.current = drawn.current === bounds.current.view ? null : drawn.current
      const path = pathOf(at.current, target)
      const began = performance.now()
      const takes = ms ?? timeOf(path)
      const step = () => {
        const t = (performance.now() - began) / takes
        draw(path.at(t), t)
        if (t >= 1) leaving.current = null
        frame.current = t < 1 ? requestAnimationFrame(step) : 0
      }
      frame.current = requestAnimationFrame(step)
      return undefined
    },
    [draw, halt, bounds],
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
    },
    [bounds, draw, to],
  )
  useEffect(() => halt, [halt])
  return { at, lean, draw, to, open, halt, flying: () => frame.current !== 0 }
}

type Flight = ReturnType<typeof useFlight>

/** How soon the eye is most of the way to where the pointer leans it, in ms. */
const LEANS = 190

/** The eye leans with a pointer that hovers, a little: what is nearer moves more, and the model is seen to be there. */
function useLean(stage: RefObject<HTMLElement | null>, { at, lean, draw, flying }: Flight) {
  const drawn = useRef({ draw, flying })
  useEffect(() => {
    drawn.current = { draw, flying }
  })
  useEffect(() => {
    const el = stage.current
    if (!el || calm()) return undefined
    let to: Point = { x: 0, y: 0 }
    let frame = 0
    let last = 0
    const step = (now: number) => {
      const by = 1 - Math.exp(-Math.min(60, now - last) / LEANS)
      last = now
      const next = {
        x: lean.current.x + (to.x - lean.current.x) * by,
        y: lean.current.y + (to.y - lean.current.y) * by,
      }
      const there = Math.abs(to.x - next.x) + Math.abs(to.y - next.y) < 0.004
      lean.current = there ? to : next
      // A flight draws every frame itself, and takes the lean with it.
      if (!drawn.current.flying()) drawn.current.draw(at.current)
      frame = there ? 0 : requestAnimationFrame(step)
    }
    const head = (p: Point) => {
      to = p
      if (frame !== 0) return
      last = performance.now()
      frame = requestAnimationFrame(step)
    }
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons !== 0) return
      head({ x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 })
    }
    const leave = () => head({ x: 0, y: 0 })
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    return () => {
      cancelAnimationFrame(frame)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
    }
  }, [stage, at, lean])
}

interface Finger extends Point {
  id: number
}

const spread = (f: readonly Finger[]) => Math.hypot((f[0]?.x ?? 0) - (f[1]?.x ?? 0), (f[0]?.y ?? 0) - (f[1]?.y ?? 0))
const centre = (f: readonly Finger[]): Point => ({
  x: f.reduce((n, p) => n + p.x, 0) / f.length,
  y: f.reduce((n, p) => n + p.y, 0) / f.length,
})

/** What on the stage takes its own presses and its own scroll. */
const OWN = '[data-own]'

interface Hand {
  move: (change: (c: Camera, b: Bounds) => Camera) => void
  rest: () => void
}

/** The wheel over the map: closer or further, around the pointer. */
function onWheel(stage: HTMLElement, hand: Hand) {
  return (e: WheelEvent) => {
    if (e.target instanceof Element && e.target.closest(OWN)) return
    e.preventDefault()
    const box = stage.getBoundingClientRect()
    const by = Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * (e.ctrlKey ? 0.009 : 0.0021))
    const at = { x: e.clientX - box.left, y: e.clientY - box.top }
    hand.move((c, b) => zoomAt(c, b.view, at, by, b.least))
    hand.rest()
  }
}

/** A drag, or two fingers. A press that moved is not a press: the click that ends it is swallowed. */
function dragging(stage: HTMLElement, hand: Hand) {
  let fingers: Finger[] = []
  let moved = 0
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target instanceof Element && e.target.closest(OWN))) return
    fingers = [...fingers.filter((f) => f.id !== e.pointerId), { id: e.pointerId, x: e.clientX, y: e.clientY }]
    moved = 0
  }
  const move = (e: PointerEvent) => {
    if (!fingers.some((f) => f.id === e.pointerId)) return
    const before = fingers
    fingers = fingers.map((f) => (f.id === e.pointerId ? { id: f.id, x: e.clientX, y: e.clientY } : f))
    const [a, b] = [centre(before), centre(fingers)]
    moved += Math.hypot(b.x - a.x, b.y - a.y) + (fingers.length > 1 ? 4 : 0)
    if (moved < 5) return
    if (!stage.hasPointerCapture(e.pointerId)) stage.setPointerCapture(e.pointerId)
    stage.dataset.held = ''
    const box = stage.getBoundingClientRect()
    const by = fingers.length > 1 ? spread(fingers) / Math.max(1, spread(before)) : 1
    const [was, at] = [a, b].map((p) => ({ x: p.x - box.left, y: p.y - box.top })) as [Point, Point] // oxlint-disable-line typescript/no-unsafe-type-assertion
    hand.move((c, bounds) => {
      const dragged = carry(c, bounds.view, was, at)
      return zoomAt(dragged, bounds.view, at, by, bounds.least)
    })
  }
  const up = (e: PointerEvent) => {
    const wasDown = fingers.some((f) => f.id === e.pointerId)
    fingers = fingers.filter((f) => f.id !== e.pointerId)
    if (!wasDown || fingers.length > 0) return
    delete stage.dataset.held
    if (moved >= 5) hand.rest()
  }
  const click = (e: MouseEvent) => {
    if (moved < 5) return
    moved = 0
    e.preventDefault()
    e.stopPropagation()
  }
  return { down, move, up, click }
}

/** Listens to the hand on the stage while it is on the page. */
function useHand(stage: RefObject<HTMLElement | null>, hand: Hand) {
  useEffect(() => {
    const el = stage.current
    if (!el) return undefined
    const wheel = onWheel(el, hand)
    const drag = dragging(el, hand)
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('pointerdown', drag.down)
    el.addEventListener('pointermove', drag.move)
    el.addEventListener('pointerup', drag.up)
    el.addEventListener('pointercancel', drag.up)
    el.addEventListener('click', drag.click, true)
    return () => {
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('pointerdown', drag.down)
      el.removeEventListener('pointermove', drag.move)
      el.removeEventListener('pointerup', drag.up)
      el.removeEventListener('pointercancel', drag.up)
      el.removeEventListener('click', drag.click, true)
    }
  }, [stage, hand])
}

/** A look that no hand moves: it flies where it is told, and leans with the pointer over `page` (Home's table). */
export function useGaze(
  stage: RefObject<HTMLElement | null>,
  page: RefObject<HTMLElement | null>,
  bounds: Pick<Bounds, 'view' | 'seen' | 'before'>,
): Flying {
  const known = useRef<Bounds>({ ...bounds, ...NOWHERE })
  const flight = useFlight(stage, known)
  const { at, to, open } = flight
  useLean(page, flight)
  useLayoutEffect(() => {
    known.current = { ...bounds, ...NOWHERE }
  })
  return useMemo(() => ({ to, open, now: () => at.current }), [to, open, at])
}

/** `onRest` is told where a move by hand left the camera. */
export function useCamera(stage: RefObject<HTMLElement | null>, bounds: Bounds, onRest: (c: Camera) => void): Flying {
  const known = useRef(bounds)
  const rested = useRef(onRest)
  const flight = useFlight(stage, known)
  const { at, draw, to, open, halt } = flight
  useLean(stage, flight)
  useEffect(() => {
    known.current = bounds
    rested.current = onRest
  })
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const hand = useMemo<Hand>(
    () => ({
      move: (change) => {
        halt()
        draw(held(change(at.current, known.current), known.current.box))
      },
      rest: () => {
        clearTimeout(timer.current)
        timer.current = setTimeout(() => rested.current(at.current), REST)
      },
    }),
    [at, draw, halt],
  )
  useHand(stage, hand)
  useEffect(() => () => clearTimeout(timer.current), [])
  return useMemo(() => ({ to, open, now: () => at.current }), [to, open, at])
}
