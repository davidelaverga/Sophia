// The hand on the map (docs/plans/project-map.md): the wheel, a drag, two fingers, and what the map does of itself after them
// (momentum.ts): it comes nearer in one move however the wheel turns, goes on when it is thrown, and is caught by a press.
// A press sends a wave through what stands there (touch.ts).
import { useEffect, type RefObject } from 'react'
import { carry, onMap, zoomAt, type Camera, type View } from './camera.ts'
import type { Box, Point } from './map-layout.ts'
import { stepOf, type Crossing } from './cross.ts'
import { pinchOf } from './crossing.ts'
import { gives, isPast, speedOf, throwStep, zoomOn, zoomStep, type Trace, type Zooming } from './momentum.ts'
import { strike } from './touch.ts'

/** What a hand asks of a look: how far it may go. */
export interface Reach {
  view: View
  /** The map's own edge, and the furthest it is looked at from. */
  box: Box
  least: number
}

export interface Hand {
  look: () => Camera
  reach: () => Reach
  /** The camera is there now. */
  move: (to: Camera) => void
  /** It is left where it is. */
  rest: () => void
  /** Past the farthest there is what is around it. */
  beyond: Crossing
}

interface Finger extends Point {
  id: number
}

const spread = (f: readonly Finger[]) => Math.hypot((f[0]?.x ?? 0) - (f[1]?.x ?? 0), (f[0]?.y ?? 0) - (f[1]?.y ?? 0))
const centre = (f: readonly Finger[]): Point => ({
  x: f.reduce((n, p) => n + p.x, 0) / f.length,
  y: f.reduce((n, p) => n + p.y, 0) / f.length,
})

/** What on the stage takes its own presses and its own scroll; and as a list all of it does (use-roll.ts). */
const OWN = '[data-own], .map[data-rows] *'
/** How high the wave of a press goes. */
const PRESS = 19
/** The first step of a glide is drawn with the turn of the wheel that began it. */
const AT_ONCE = 14
/** How much of its speed a throw keeps from one step to the next past the map's edge. */
const DRAGS = 0.7

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const nearer = (hand: Hand, at: Point, by: number) => {
  const { view, box, least } = hand.reach()
  const c = hand.look()
  hand.move(gives(c, zoomAt(c, view, at, by, least), box))
}
const across = (hand: Hand, from: Point, to: Point) => {
  const { view, box } = hand.reach()
  const c = hand.look()
  hand.move(gives(c, carry(c, view, from, to), box))
}

/** What the map does of itself, until it is still or a hand is on it again. */
function gliding(hand: Hand) {
  let zoom: Zooming | null = null
  let thrown: { at: Point; speed: Point } | null = null
  let frame = 0
  let last = 0
  const go = (dt: number) => {
    if (zoom) {
      const { by, next } = zoomStep(zoom, dt)
      nearer(hand, zoom.at, by)
      zoom = next
    }
    if (thrown) {
      const { at, speed } = thrown
      const { by, next } = throwStep(speed, dt)
      across(hand, at, { x: at.x + by.x, y: at.y + by.y })
      const keeps = isPast(hand.look(), hand.reach().box) ? DRAGS : 1
      thrown = next && { at, speed: { x: next.x * keeps, y: next.y * keeps } }
    }
  }
  const step = (now: number) => {
    go(Math.min(50, Math.max(1, now - last)))
    last = now
    frame = zoom || thrown ? requestAnimationFrame(step) : 0
    if (frame === 0) hand.rest()
  }
  const run = () => {
    if (frame !== 0) return
    last = performance.now()
    go(AT_ONCE)
    frame = requestAnimationFrame(step)
  }
  return {
    zoom: (at: Point, by: number) => {
      thrown = null
      if (calm()) {
        nearer(hand, at, by)
        hand.rest()
        return
      }
      zoom = zoomOn(zoom, at, by, hand.look().k, hand.reach().least)
      run()
    },
    fling: (at: Point, speed: Point) => {
      thrown = { at, speed }
      run()
    },
    /** Stops it where it is, and says whether it was on its way. */
    stop: (): boolean => {
      const was = frame !== 0
      cancelAnimationFrame(frame)
      frame = 0
      zoom = null
      thrown = null
      return was
    },
  }
}

type Glide = ReturnType<typeof gliding>

const within = (stage: HTMLElement, p: Point): Point => {
  const box = stage.getBoundingClientRect()
  return { x: p.x - box.left, y: p.y - box.top }
}

/** Whether it is seen from as far as it is from here. */
const atEdge = (hand: Hand) => hand.look().k <= hand.reach().least * 1.01

/** The wheel over the map: closer or further, around the pointer; and from the farthest on, to what is around it. */
function onWheel(stage: HTMLElement, hand: Hand, glide: Glide) {
  return (e: WheelEvent) => {
    if (e.target instanceof Element && e.target.closest(OWN)) return
    e.preventDefault()
    if (hand.beyond.turn(stepOf(e), e.deltaY > 0 && atEdge(hand))) return
    const by = Math.exp(-Math.max(-160, Math.min(160, e.deltaY)) * (e.ctrlKey ? 0.009 : 0.0021))
    glide.zoom(within(stage, { x: e.clientX, y: e.clientY }), by)
  }
}

/** A drag, or two fingers. A press that moved is not a press: the click that ends it is swallowed. */
function dragging(stage: HTMLElement, hand: Hand, glide: Glide) {
  let fingers: Finger[] = []
  let trail: Trace[] = []
  let moved = 0
  let caught = false
  // Two fingers that began to close where there is no farther to go: how far apart they were.
  let pinched: number | null = null
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target instanceof Element && e.target.closest(OWN))) return
    caught = glide.stop() || caught
    fingers = [...fingers.filter((f) => f.id !== e.pointerId), { id: e.pointerId, x: e.clientX, y: e.clientY }]
    trail = []
    moved = 0
    pinched = fingers.length === 2 && atEdge(hand) ? spread(fingers) : null
  }
  const move = (e: PointerEvent) => {
    if (!fingers.some((f) => f.id === e.pointerId)) return
    const before = fingers
    fingers = fingers.map((f) => (f.id === e.pointerId ? { id: f.id, x: e.clientX, y: e.clientY } : f))
    const [a, b] = [centre(before), centre(fingers)]
    trail = [...trail.slice(-11), { ...b, t: performance.now() }]
    moved += Math.hypot(b.x - a.x, b.y - a.y) + (fingers.length > 1 ? 4 : 0)
    if (moved < 5) return
    if (!stage.hasPointerCapture(e.pointerId)) stage.setPointerCapture(e.pointerId)
    stage.dataset.held = ''
    const closes = pinched === null ? 0 : pinchOf(pinched, spread(fingers))
    if (closes > 0) return hand.beyond.pinch(closes)
    const [was, at] = [within(stage, a), within(stage, b)]
    across(hand, was, at)
    if (fingers.length > 1) nearer(hand, at, spread(fingers) / Math.max(1, spread(before)))
  }
  const up = (e: PointerEvent) => {
    const wasDown = fingers.find((f) => f.id === e.pointerId)
    fingers = fingers.filter((f) => f.id !== e.pointerId)
    if (!wasDown) return
    if (pinched !== null) hand.beyond.letGo()
    pinched = null
    // One finger of two let go: the other goes on from where it is, and what the two did is no throw.
    if (fingers.length > 0) {
      trail = []
      return
    }
    delete stage.dataset.held
    const speed = speedOf(trail, performance.now())
    if (moved >= 5 && e.type === 'pointerup' && !calm() && (speed.x !== 0 || speed.y !== 0))
      glide.fling(within(stage, wasDown), speed)
    else if (moved >= 5 || caught) hand.rest()
    caught = false
  }
  const click = (e: MouseEvent) => {
    if (moved >= 5) {
      moved = 0
      e.preventDefault()
      e.stopPropagation()
      return
    }
    // A key presses too, and has no place of its own.
    if (e.detail === 0 || (e.target instanceof Element && e.target.closest(OWN))) return
    strike(onMap(hand.look(), hand.reach().view, within(stage, { x: e.clientX, y: e.clientY })), PRESS)
  }
  return { down, move, up, click }
}

/** Listens to the hand on the stage while it is on the page; `stop` ends what the map does of itself. */
export function useHand(stage: RefObject<HTMLElement | null>, hand: Hand, stop: RefObject<() => void>) {
  useEffect(() => {
    const el = stage.current
    if (!el) return undefined
    const glide = gliding(hand)
    const wheel = onWheel(el, hand, glide)
    const drag = dragging(el, hand, glide)
    stop.current = glide.stop
    el.addEventListener('wheel', wheel, { passive: false })
    el.addEventListener('pointerdown', drag.down)
    el.addEventListener('pointermove', drag.move)
    el.addEventListener('pointerup', drag.up)
    el.addEventListener('pointercancel', drag.up)
    el.addEventListener('click', drag.click, true)
    return () => {
      glide.stop()
      stop.current = () => {}
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('pointerdown', drag.down)
      el.removeEventListener('pointermove', drag.move)
      el.removeEventListener('pointerup', drag.up)
      el.removeEventListener('pointercancel', drag.up)
      el.removeEventListener('click', drag.click, true)
    }
  }, [stage, hand, stop])
}
