// What happens to her wherever she is seen, in all of the app (docs/plans/one-sophia.md): that she can't be reached, that she works at something
// the person asked, that it went well, or was lost. What she does in one place alone, as listening in a call, is told by that place.
import { useSyncExternalStore } from 'react'
import { linkNow, onGoing, onLink } from '../../../api/going.ts'
import type { Near } from '../../personal/face/told.ts'

export interface HerNow {
  near: Near
  /** How much of what was asked is on its way. */
  works: number
  /** How many times something went well, or was tried again. */
  glad: number
  tried: number
  /** Something was just lost. */
  lost: boolean
}

let now: HerNow = { near: 'here', works: 0, glad: 0, tried: 0, lost: false }
const told = new Set<() => void>()
function set(next: Partial<HerNow>): void {
  now = { ...now, ...next }
  for (const one of told) one()
}
export const herNow = (): HerNow => now

const NEAR = { here: 'here', quiet: 'weak', offline: 'far' } as const
/** For so long what was lost is seen in her. */
const TROUBLED = 2200
/** What answers at once isn't worked at: it would only flicker. */
const AFTER = 180

let stops: (() => void) | null = null
function follow(): () => void {
  let [on, lost]: [number, ReturnType<typeof setTimeout> | undefined] = [0, undefined]
  const near = () => {
    const is = NEAR[linkNow().is]
    if (is !== now.near) set({ near: is, ...(is === 'here' && { glad: now.glad }) })
  }
  const quiet = [
    onLink(near),
    onGoing(({ by, is }) => {
      if (is === 'slow' || is === 'waits') return
      if (is === 'works') {
        on += 1
        setTimeout(() => on > 0 && now.works === 0 && set({ works: 1 }), AFTER)
        return
      }
      on = Math.max(0, on - 1)
      const works = on > 0 ? 1 : 0
      // What nobody pressed, as that something was seen, isn't felt.
      if (!by || is === 'refused') return set({ works })
      if (is === 'done') return set({ works, glad: now.glad + 1, lost: false })
      clearTimeout(lost)
      set({ works, lost: true })
      lost = setTimeout(() => set({ lost: false }), TROUBLED)
    }),
  ]
  near()
  return () => {
    for (const one of quiet) one()
    clearTimeout(lost)
  }
}

/** Something she had a hand in went well, by whoever knows it. */
export const gladOfIt = (): void => set({ glad: now.glad + 1 })

export function onHer(listen: () => void): () => void {
  told.add(listen)
  stops ??= follow()
  return () => {
    told.delete(listen)
    if (told.size > 0) return
    stops?.()
    stops = null
  }
}
export const useHerNow = (): HerNow => useSyncExternalStore(onHer, herNow)
