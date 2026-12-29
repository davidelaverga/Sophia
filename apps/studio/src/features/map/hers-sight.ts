// What Sophia speaks of is seen as she does (hers.ts). A phone's sections go on under the window, and so does a list: what is out of sight there is brought in,
// by no more than that takes, and left there. What is seen already never moves for it.
import { useEffect, useRef, type RefObject } from 'react'
import { calm } from '../home/moves.ts'
import { carry, onStageAll, type Camera, type View } from './camera.ts'
import { usePieceOfHers } from './hers.ts'
import { boxAround, type Box, type Chart, type Spot } from './map-layout.ts'
import type { Flying } from './use-camera.ts'
import { footOf } from './use-hers.ts'
import { hiddenOf, shows } from './use-roll.ts'

/** Over what is brought in, and under it, where what is written goes out before the bar; and how much of it may be out for it to be seen all the same. */
const [AIR, UNDER, OUT] = [18, 32, 0.34]
/** What isn't straight over the stage comes as far as it has to in a few times. */
const TIMES = 3

/** How far what is from `top` to `bottom` has to go to be all between those two, its top before its end; 0 where most of it is. */
export function wayIn({ top, bottom }: Pick<Box, 'top' | 'bottom'>, from: number, to: number): number {
  const out = Math.max(0, from - top) + Math.max(0, bottom - to)
  if (out <= (bottom - top) * OUT) return 0
  if (top < from) return from + AIR - top
  return -Math.min(bottom + UNDER - to, Math.max(0, top - from - AIR))
}

/** The look that has it in sight, from the one there is or is gone to; null where that has it. */
export function bringsIn(from: Camera, view: View, box: Box, foot: number): Camera | null {
  const middle = view.w / 2
  let c = from
  for (let nth = 0; nth < TIMES; nth += 1) {
    const by = wayIn(onStageAll(c, view, [box]), view.clear.top, foot)
    if (by === 0) break
    c = carry(c, view, { x: middle, y: view.h / 2 }, { x: middle, y: view.h / 2 + by })
  }
  return c === from ? null : c
}

interface Showing {
  chart: Chart
  spots: ReadonlyMap<string, Spot>
  view: View
  roll: RefObject<HTMLElement | null>
}
/** Each time she goes to something. Set out anew, or gone to another section, it is looked for once more. */
export function useShowsHers({ chart, spots, view, roll }: Showing, camera: Flying): void {
  const key = usePieceOfHers()
  const spot = key === null ? undefined : spots.get(key)
  const show = useRef(() => {})
  useEffect(() => {
    show.current = () => {
      if (!spot) return
      const box = boxAround([spot])
      const foot = Math.min(view.h - view.clear.bottom, footOf())
      if (!chart.look?.rolls) {
        const c = bringsIn(camera.bound(), view, box, foot)
        if (c) camera.to(c)
        return
      }
      // A list goes by its own scroll, and the camera with it.
      const list = roll.current
      if (
        !list ||
        wayIn({ top: box.top - list.scrollTop, bottom: box.bottom - list.scrollTop }, 0, foot - view.clear.top) === 0
      )
        return
      const free = { ...view, clear: { ...view.clear, bottom: view.h - foot } }
      const top = Math.min(hiddenOf(view, chart.box), shows(list.scrollTop, box, free))
      list.scrollTo({ top, behavior: calm() ? 'auto' : 'smooth' })
    }
  })
  const isThere = spot !== undefined
  useEffect(() => {
    // After whatever else goes somewhere for the same.
    const timer = setTimeout(() => show.current(), 0)
    return () => clearTimeout(timer)
  }, [key, isThere])
}
