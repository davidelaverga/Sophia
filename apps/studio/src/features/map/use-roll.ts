// A list is longer than the window (docs/plans/project-map.md): it goes under it by the page's own scroll, so the wheel, a
// finger, the keyboard and a screen reader move it as they move any list, and the camera follows. The part that says where
// is pure.
import { useCallback, useEffect, useRef, type RefObject } from 'react'
import type { Camera, View } from './camera.ts'
import type { Box, Chart } from './map-layout.ts'
import type { Flying } from './use-camera.ts'

/** What is left under the last row. */
const AFTER = 40
/** Around what is brought into sight. */
const AIR = 18

const roomIn = ({ h, clear }: View) => Math.max(1, h - clear.top - clear.bottom)
const acrossIn = ({ w, clear }: View) => Math.max(1, w - clear.left - clear.right)

/** The look at a list that has gone up this far: as large as it is written, its first row under the head. */
export const rolledTo = (view: View, box: Box, by: number): Camera => ({
  // By its left edge, whatever is open in it reaches to.
  x: box.left + acrossIn(view) / 2,
  y: box.top + roomIn(view) / 2 + by,
  k: 1,
})

/** How much longer than the window all of it is. */
export const hiddenOf = (view: View, box: Box): number => Math.max(0, box.bottom - box.top + AFTER - roomIn(view))

/** How far it has to go for this to be in sight: no farther than that, and its top before its end. */
export function shows(by: number, { top, bottom }: Pick<Box, 'top' | 'bottom'>, view: View): number {
  const room = roomIn(view)
  const from = Math.max(0, top - AIR)
  if (by > from) return from
  return bottom + AIR > by + room ? Math.min(from, bottom + AIR - room) : by
}

export interface Rolling {
  /** The look now; with `open`, once that is in sight, and from its first row on where `anew` is another list. */
  aim: (chart: Chart, view: View, open: Pick<Box, 'top' | 'bottom'> | null, anew: string) => Camera
}

export function useRoll(el: RefObject<HTMLElement | null>): Rolling & {
  follow: (camera: Flying, chart: Chart, view: View) => void
} {
  /** Where it was sent by this, which is flown to and not followed; and which list it was. */
  const sent = useRef<number | null>(null)
  const was = useRef<string | null>(null)
  const latest = useRef<{ camera: Flying; chart: Chart; view: View } | null>(null)
  const aim = useCallback<Rolling['aim']>(
    (chart, view, open, anew) => {
      const box = el.current
      const at = was.current === anew ? (box?.scrollTop ?? 0) : 0
      was.current = anew
      const to = Math.round(Math.min(hiddenOf(view, chart.box), open ? shows(at, open, view) : at))
      if (box && Math.abs(box.scrollTop - to) >= 1) {
        sent.current = to
        box.scrollTop = to
      }
      return rolledTo(view, chart.box, to)
    },
    [el],
  )
  const follow = useCallback((camera: Flying, chart: Chart, view: View) => {
    latest.current = { camera, chart, view }
  }, [])
  useEffect(() => {
    const box = el.current
    if (!box) return undefined
    const on = () => {
      const now = latest.current
      const own = sent.current !== null && Math.abs(box.scrollTop - sent.current) < 1
      sent.current = null
      if (own || !now?.chart.look?.rolls) return
      now.camera.to(rolledTo(now.view, now.chart.box, box.scrollTop), 0)
    }
    box.addEventListener('scroll', on, { passive: true })
    return () => box.removeEventListener('scroll', on)
  }, [el])
  return { aim, follow }
}
