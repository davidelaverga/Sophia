// The wheel over a place that has no hand of its own (docs/plans/project-map.md): Home and a person's projects are seen
// whole, so a turn there is only ever a way to the next place (cross.ts): farther to what is around it, nearer to what is
// under the pointer.
import { useEffect, useRef } from 'react'
import { modalOnScreen } from '../../app/shortcuts.ts'
import type { Camera } from './camera.ts'
import { crossing, stepOf, type Way } from './cross.ts'
import type { Point } from './map-layout.ts'
import type { Flying } from './use-camera.ts'

/** What is over a place takes its own turns. */
const OWN = '[role="dialog"], [role="menu"], [role="listbox"], textarea, [data-own]'

/** Whether something under the pointer still has more of itself to show that way: then it scrolls, as it always did. */
function scrolls(e: WheelEvent): boolean {
  for (let el = e.target instanceof Element ? e.target : null; el; el = el.parentElement) {
    const more = e.deltaY > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop > 1 : el.scrollTop > 1
    const root = el === document.documentElement
    if (more && (root || /auto|scroll/.test(getComputedStyle(el).overflowY))) return true
  }
  return false
}

/** Where a place without a look of its own to move leads, from a point of the window. */
export interface Ways {
  way: (farther: boolean, at: Point) => Way | null
  /** The look it comes nearer to; as much nearer to all of it where none is given. */
  nearer?: (at: Point) => Camera | null
  /** It was let go of, or it crossed. */
  back?: () => void
}

/** How far it gives before it crosses. */
const GIVES = { farther: 0.9, nearer: 1.14, towards: 0.34 }
const BACK = 460

const between = (a: Camera, b: Camera, t: number): Camera => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  k: a.k * (b.k / a.k) ** t,
})

/** The look as it gives, this much of the way to crossing. */
const giving = (rests: Camera, near: Camera | null, farther: boolean, part: number): Camera =>
  near
    ? between(rests, near, part * GIVES.towards)
    : between(rests, { ...rests, k: rests.k * (farther ? GIVES.farther : GIVES.nearer) }, part)

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export function useTurns(ways: Ways | null, gaze: Flying, aim: Camera | null) {
  const latest = useRef({ ways, aim })
  useEffect(() => {
    latest.current = { ways, aim }
  })
  const on = ways !== null
  useEffect(() => {
    if (!on) return undefined
    let at: Point = { x: 0, y: 0 }
    const hand = crossing({
      way: (farther) => latest.current.ways?.way(farther, at) ?? null,
      pulled: (part, farther) => {
        const { aim: rests, ways: leads } = latest.current
        if (part === null) leads?.back?.()
        const near = part === null || farther ? null : leads?.nearer?.(at)
        if (!rests || calm()) return
        if (part === null) gaze.to(rests, BACK)
        else gaze.to(giving(rests, near ?? null, farther, part), 0)
      },
    })
    const wheel = (e: WheelEvent) => {
      if (e.target instanceof Element && e.target.closest(OWN)) return
      if (modalOnScreen() || scrolls(e)) return
      e.preventDefault()
      at = { x: e.clientX, y: e.clientY }
      hand.turn(stepOf(e), true)
    }
    window.addEventListener('wheel', wheel, { passive: false })
    return () => {
      hand.stop()
      window.removeEventListener('wheel', wheel)
    }
  }, [on, gaze])
}
