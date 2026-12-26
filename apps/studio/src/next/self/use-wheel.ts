// The wheel, or a finger, turns back what was said (docs/plans/personal-face-to-face.md): up from now, all of it as one page, and down past
// its end, now again. A sheet that rolls by itself keeps it while it can.
import { useEffect, type RefObject } from 'react'
import { busy, readsBack, toNow } from './acts.ts'
import { now, set } from './store.ts'
import type { Laid } from './views.ts'

const near = 2
/** Whether what is under the hand has something of its own to roll, that way. */
function rollsItself(target: EventTarget | null, by: number): boolean {
  if (!(target instanceof Element)) return true
  const own = target.closest<HTMLElement>('.self-thing[data-open], textarea, .self-did, [role="menu"]')
  // What she says, at its beginning: further up is what was said before it.
  const said = target.closest<HTMLElement>('.self-said[data-rolls]')
  if (said && !now().reads) return by >= 0 || said.scrollTop > 0
  return own !== null && !(now().reads && own.matches('.self-thing')) && own.scrollHeight > own.clientHeight + near
}

export function useWheel(root: RefObject<HTMLElement | null>, last: RefObject<Laid | null>, off: boolean): void {
  useEffect(() => {
    const el = root.current
    if (!el || off) return undefined
    const turn = (by: number) => {
      const { reads, open } = now()
      if (!reads) {
        if (by < 0 && !(open !== null && busy())) readsBack()
        return
      }
      const roll = last.current?.roll
      if (!roll) return
      if (by > 0 && roll.to >= roll.now - near) return toNow()
      set({ held: Math.max(roll.least, Math.min(roll.most, roll.to + by)), back: null })
    }
    let from: number | null = null
    const wheel = (e: WheelEvent) => {
      if (!rollsItself(e.target, e.deltaY)) turn(e.deltaY)
    }
    const starts = (e: TouchEvent) => {
      from = rollsItself(e.target, 0) ? null : (e.touches[0]?.clientY ?? null)
    }
    const moves = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY
      if (from === null || y === undefined) return
      turn(from - y)
      from = y
    }
    el.addEventListener('wheel', wheel, { passive: true })
    el.addEventListener('touchstart', starts, { passive: true })
    el.addEventListener('touchmove', moves, { passive: true })
    return () => {
      el.removeEventListener('wheel', wheel)
      el.removeEventListener('touchstart', starts)
      el.removeEventListener('touchmove', moves)
    }
  }, [root, last, off])
}
