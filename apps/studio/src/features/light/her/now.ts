// What happens to her wherever she is seen, in all of the app (docs/plans/one-sophia.md): that she can't be reached, that she works at something
// the person asked or waits to read, that it went well, or was lost. What she does in one place alone, as listening in a call, is told by that place.
import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { linkNow, onGoing, onLink } from '../../../api/going.ts'
import type { Near } from '../../personal/face/told.ts'
import { followsReads } from './reads.ts'

export interface HerNow {
  near: Near
  /** Something that was asked is on its way, or something of the page is being read: 1; or 0. */
  works: number
  /** How many times something went well, or was tried again. */
  glad: number
  tried: number
  /** Something was just lost. */
  lost: boolean
  /** It is still in front of the person as it was, and hasn't been set right. */
  troubled: boolean
  /** Something of the page couldn't be read, and is still missing. */
  unread: boolean
  /** The same, while it is read again too. */
  missing: boolean
}

let now: HerNow = {
  near: 'here',
  works: 0,
  glad: 0,
  tried: 0,
  lost: false,
  troubled: false,
  unread: false,
  missing: false,
}
const told = new Set<() => void>()
function set(next: Partial<HerNow>): void {
  now = { ...now, ...next }
  for (const one of told) one()
}
export const herNow = (): HerNow => now

const NEAR = { here: 'here', quiet: 'weak', offline: 'far' } as const
/** Nobody answers, or not for something the page needs: it is the same to whoever waits for it. */
const nearNow = (unread: boolean): Near => {
  const near = NEAR[linkNow().is]
  return near === 'here' && unread ? 'weak' : near
}
/** For so long what was lost is seen in her. */
const TROUBLED = 2200
/** So often it is looked whether what was pressed for it is still there. */
const LOOKS = 500
/** What answers at once isn't worked at: it would only flicker. */
const AFTER = 180

/** How much was asked and is on its way; and whether something of the page is being read. */
let [on, reading] = [0, false]
const atWork = (): number => (on > 0 || reading ? 1 : 0)
/** She is at it once it takes more than a moment, and not after it. */
const works = (): void => {
  if (atWork() === 0) return set({ works: 0 })
  setTimeout(() => now.works !== atWork() && set({ works: atWork() }), AFTER)
}
/** She is seen at what the page still has to read, wherever she is; and what couldn't be is out of her reach, until it is. */
export const readsSeen = (client: QueryClient): (() => void) =>
  followsReads(client, ({ reading: reads, failed, missing, recovered }) => {
    reading = reads
    if (recovered > 0) set({ glad: now.glad + 1 })
    if (failed !== now.unread || missing !== now.missing) set({ unread: failed, missing, near: nearNow(failed) })
    works()
  })

let stops: (() => void) | null = null
function follow(): () => void {
  let [lost, looks]: (ReturnType<typeof setTimeout> | undefined)[] = []
  const over = () => {
    clearInterval(looks)
    if (now.troubled) set({ troubled: false })
  }
  const near = () => {
    const is = nearNow(now.unread)
    if (is !== now.near) set({ near: is, ...(is === 'here' && { glad: now.glad }) })
  }
  const quiet = [
    onLink(near),
    onGoing(({ by, asked, is }) => {
      if (is === 'slow' || is === 'waits') return
      on = Math.max(0, on + (is === 'works' ? 1 : -1))
      if (is === 'works') return works()
      // What nobody pressed, as that something was seen, isn't felt.
      if (!asked || is === 'refused') return set({ works: atWork() })
      if (is === 'done') {
        over()
        return set({ works: atWork(), glad: now.glad + 1, lost: false })
      }
      clearTimeout(lost)
      clearInterval(looks)
      if (by) looks = setInterval(() => !(by.isConnected && by.checkVisibility()) && over(), LOOKS)
      set({ works: atWork(), lost: true, troubled: by !== null })
      lost = setTimeout(() => set({ lost: false }), TROUBLED)
    }),
  ]
  near()
  return () => {
    for (const one of quiet) one()
    clearTimeout(lost)
    clearInterval(looks)
    on = 0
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
/** How near she is where a place says it by itself, too: what it doesn't know of is seen in her all the same. */
export const useNear = (near: Near): Near => {
  const reached = useHerNow().near
  return near === 'here' && reached === 'weak' ? reached : near
}
export const useHerNow = (): HerNow => useSyncExternalStore(onHer, herNow)
