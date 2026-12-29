// What happens to her wherever she is seen, in all of the app (docs/plans/one-sophia.md): that she can't be reached, that she works at something
// the person asked or waits to read, that it went well, or was lost. What she does in one place alone, as listening in a call, is told by that place.
import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import { linkNow, onGoing, onLink } from '../../../api/going.ts'
import type { Near } from '../../personal/face/told.ts'
import { followsReads, readsNow } from './reads.ts'

export interface HerNow {
  near: Near
  /** Something that was asked is on its way, or something of the page is being read: 1; or 0. */
  works: number
  /** How many times something went well, or was tried again. */
  glad: number
  /** And how many times what couldn't be read could be, after all. */
  back: number
  tried: number
  /** Something was just lost, or refused. */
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
  back: 0,
  tried: 0,
  lost: false,
  troubled: false,
  unread: false,
  missing: false,
}
const told = new Set<() => void>()
/** When something last went well. */
let gladAt = -Infinity
function set(next: Partial<HerNow>): void {
  if ((next.glad ?? 0) > now.glad) gladAt = performance.now()
  now = { ...now, ...next }
  for (const one of told) one()
}
export const herNow = (): HerNow => now
/** It went well just now: whoever sees her come to another place sees it there too. */
const JUST = 1200
export const isJustGlad = (): boolean => performance.now() - gladAt < JUST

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
/** What was pressed can be gone as it is said how it went: it is in front of the person as long as what it was in is. */
const HELD_IN = '.side-panel, .map-side, .hb-piece, [role="dialog"], form'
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
let account: QueryClient | null = null
export function readsSeen(client: QueryClient): () => void {
  account = client
  const stopsReading = followsReads(client, ({ reading: reads, failed, missing, recovered }) => {
    reading = reads
    if (recovered > 0) set({ glad: now.glad + 1, back: now.back + 1 })
    if (failed !== now.unread || missing !== now.missing) set({ unread: failed, missing, near: nearNow(failed) })
    works()
  })
  return () => {
    if (account === client) account = null
    stopsReading()
  }
}
/** One presses to try again: what is missing is asked for now, and that she is reached for is seen in her. */
export function triesAgain(): void {
  if (!account) return
  set({ tried: now.tried + 1 })
  void readsNow(account)
}

let stops: (() => void) | null = null
function follow(): () => void {
  let [lost, looks]: (ReturnType<typeof setTimeout> | undefined)[] = []
  /** What each press was in, as it was pressed. */
  const heldIn = new WeakMap<HTMLElement, HTMLElement>()
  const over = () => {
    clearInterval(looks)
    if (now.troubled) set({ troubled: false })
  }
  // Lost or refused, it isn't done: it is with her for as long as it is in front of the person.
  const goesWrong = (by: HTMLElement | null) => {
    const held = by && heldIn.get(by)
    clearTimeout(lost)
    if (held) {
      clearInterval(looks)
      looks = setInterval(() => !(held.isConnected && held.checkVisibility()) && over(), LOOKS)
    }
    set({ works: atWork(), lost: true, troubled: Boolean(held) || now.troubled })
    lost = setTimeout(() => set({ lost: false }), TROUBLED)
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
      if (is === 'works') {
        if (by) heldIn.set(by, by.closest<HTMLElement>(HELD_IN) ?? by)
        return works()
      }
      // What nobody pressed, as that something was seen, isn't felt.
      if (!asked) return set({ works: atWork() })
      if (is === 'done') {
        over()
        return set({ works: atWork(), glad: now.glad + 1, lost: false })
      }
      goesWrong(by)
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
/** What went well, for a place that counts its own: she is glad too that what it couldn't read is there. */
export const useGlad = (own: number): number => own + useHerNow().back
export const useHerNow = (): HerNow => useSyncExternalStore(onHer, herNow)
