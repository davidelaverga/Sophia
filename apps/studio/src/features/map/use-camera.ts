// Moves the map's camera and writes it to the stage as a few numbers (where its origin is, how close, and how the ground
// lies) that everything on it is placed by, so a move redraws the page without React; the drawing under it (scene/) is told in
// the same breath, so the two never part. A press flies there; the wheel, a drag or two fingers move it by
// hand, and where that leaves it is told once it rests. With reduced motion every move is where it ends.
import { useCallback, useEffect, useMemo, useRef, type RefObject } from 'react'
import { held, onTheWay, origin, panBy, planeOf, zoomAt, type Camera, type View } from './camera.ts'
import type { Box, Point } from './map-layout.ts'

const FLIGHT = 1050
/** How long after the last move by hand it is at rest. */
const REST = 170

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export interface Flying {
  /** Goes there; at once when `ms` is 0. */
  to: (camera: Camera, ms?: number) => void
  now: () => Camera
}

interface Bounds {
  view: View
  /** The map's own edge, and the furthest it is looked at from. */
  box: Box
  least: number
  /** Told of every look, to draw it. */
  seen: (c: Camera, view: View) => void
}

const write = (stage: HTMLElement, c: Camera, view: View) => {
  const o = origin(c, view)
  stage.style.setProperty('--cx', o.x.toFixed(2))
  stage.style.setProperty('--cy', o.y.toFixed(2))
  stage.style.setProperty('--k', c.k.toFixed(4))
  const p = planeOf(c.k, view)
  stage.style.setProperty('--ax', p.a.toFixed(5))
  stage.style.setProperty('--ay', p.b.toFixed(5))
  stage.style.setProperty('--bx', p.c.toFixed(5))
  stage.style.setProperty('--by', p.d.toFixed(5))
  stage.style.setProperty('--up', p.lift.toFixed(5))
  stage.style.setProperty('--tilt', p.tilt.toFixed(4))
}

/** The flight itself: one at a time, each from wherever the last one had got to. */
function useFlight(stage: RefObject<HTMLElement | null>, bounds: RefObject<Bounds>) {
  const at = useRef<Camera>({ x: 0, y: 0, k: 0.3 })
  const frame = useRef(0)
  const draw = useCallback(
    (c: Camera) => {
      at.current = c
      if (stage.current) write(stage.current, c, bounds.current.view)
      bounds.current.seen(c, bounds.current.view)
    },
    [stage, bounds],
  )
  const to = useCallback(
    (target: Camera, ms = FLIGHT) => {
      cancelAnimationFrame(frame.current)
      if (ms === 0 || calm()) return draw(target)
      const from = at.current
      const began = performance.now()
      const step = () => {
        const t = (performance.now() - began) / ms
        draw(onTheWay(from, target, t))
        if (t < 1) frame.current = requestAnimationFrame(step)
      }
      frame.current = requestAnimationFrame(step)
      return undefined
    },
    [draw],
  )
  const halt = useCallback(() => cancelAnimationFrame(frame.current), [])
  useEffect(() => halt, [halt])
  return { at, draw, to, halt }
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
    const at = { x: b.x - box.left, y: b.y - box.top }
    hand.move((c, bounds) => {
      const dragged = panBy(c, bounds.view, { x: b.x - a.x, y: b.y - a.y })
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

/** `onRest` is told where a move by hand left the camera. */
export function useCamera(stage: RefObject<HTMLElement | null>, bounds: Bounds, onRest: (c: Camera) => void): Flying {
  const known = useRef(bounds)
  const rested = useRef(onRest)
  const { at, draw, to, halt } = useFlight(stage, known)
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
  return useMemo(() => ({ to, now: () => at.current }), [to, at])
}
