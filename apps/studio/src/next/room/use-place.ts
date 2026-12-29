// Where a talk with her is seen in a project: at the foot of it, over the bar, as it is at the foot of Home. Which part of the page that is, and how high the
// bar goes there: on a phone it has more lines, and one more while someone is at the door.
import { useLayoutEffect, useState } from 'react'
import type { View } from '../../app/route.ts'

export interface SaidAt {
  el: HTMLElement
  /** The Studio has her in the middle of its table; every other section by its name, from where she comes down to the talk. */
  is: 'section' | 'studio'
  /** From the foot of that up to over its bar, in pixels. */
  over: number
  /** On a phone it is on the bar, in place of what is there otherwise: over it there is no room for one line more. */
  onBar: boolean
}
/** As narrow as the bar takes a phone to be (features/voice/Ledge.tsx). */
const PHONE = 600
const PLACES = [
  { at: '.map:not([data-covered])', is: 'section', bar: '.map-as, .map-room, .map-room .door, .map-field-box' },
  { at: '.room-stage', is: 'studio', bar: '.dock, .room-tools, .panel-toggles, .dock-wrap .door' },
] as const
/** What of the bar isn't at the foot, as one switch of it on a phone, isn't the bar's height. */
const LOW = 0.6
function overBar(el: HTMLElement, bar: string): number {
  const { bottom, height, top: head } = el.getBoundingClientRect()
  const tops = [...el.querySelectorAll(bar)]
    .filter((one) => one.checkVisibility({ visibilityProperty: true }))
    .map((one) => one.getBoundingClientRect())
    .filter(({ height: tall, top }) => tall > 0 && top > head + height * LOW)
    .map(({ top }) => top)
  return Math.round(bottom - Math.min(bottom, ...tops))
}
function find(): SaidAt | null {
  for (const { at, is, bar } of PLACES) {
    const el = document.querySelector<HTMLElement>(at)
    if (el) return { el, is, over: overBar(el, bar), onBar: el.clientWidth <= PHONE }
  }
  return null
}
const same = (a: SaidAt | null, b: SaidAt | null) => a?.el === b?.el && a?.over === b?.over && a?.onBar === b?.onBar
/** From one section to the next it is another one, and comes a moment after. */
const LOOKS = 120
export function usePlace(view: View, on: boolean): SaidAt | null {
  const [at, setAt] = useState<SaidAt | null>(null)
  useLayoutEffect(() => {
    if (!on) return undefined
    const look = () => {
      const is = find()
      setAt((was) => (same(was, is) ? was : is))
    }
    look()
    const looks = setInterval(look, LOOKS)
    return () => clearInterval(looks)
  }, [view, on])
  return on && at?.el.isConnected ? at : null
}
