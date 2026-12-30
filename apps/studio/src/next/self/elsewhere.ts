// A talk with Sophia that goes on where the person goes: it is seen on Home as it is in their own space (home/talk/HomeTalk.tsx). She hears
// nobody who can't see that she does: where the talk isn't shown soon after it was carried there, it ends.
import { goesWithAccount } from '../../app/own-things.ts'
import type { Mode } from './store.ts'
import { useSyncExternalStore } from 'react'
import { directorNow } from './director.ts'
import { hers, rest } from './acts.ts'
import { now } from './store.ts'

/** From where on it is this talk: what was said before that is in their own space. */
export interface Since {
  /** The last turn that was served then, and how many lines there were beside those. */
  turn: number
  lines: number
}
const SHOWN = 3000
let since: Since | null = null
let seen = false
let waits: ReturnType<typeof setTimeout> | undefined
const heard = new Set<() => void>()
function tells(is: Since | null): void {
  since = is
  for (const hear of heard) hear()
}
const listen = (hear: () => void) => {
  heard.add(hear)
  return () => {
    heard.delete(hear)
  }
}
/** She is talked with on Home: there, what she makes is seen only where it is open. */
export const isElsewhere = (): boolean => since !== null
export const useElsewhere = (): Since | null => useSyncExternalStore(listen, () => since)

const LINES = 2
/** One goes on with it on Home: with what was said last there. */
export function carriesHome(): void {
  seen = false
  tells({ turn: Infinity, lines: Math.max(0, now().live.length - LINES) })
  clearTimeout(waits)
  waits = setTimeout(() => {
    if (!seen && now().talks) directorNow()?.ends()
  }, SHOWN)
}
/** She is spoken to from Home. */
export function comesHome(turn: number): void {
  if (since !== null) return
  // Of what was said before only what she still asks is seen.
  const { live, choices } = now()
  tells({ turn, lines: live.length - (choices.length > 0 ? 1 : 0) })
}
/**
 * She goes with one into a project (docs/plans/sophia-in-projects.md): the talk is that person's there too, and nobody else hears it or sees it. In the
 * call she is everyone's, and it is over. From which line on it is said there.
 */
let inRoom: number | null = null
/** A project takes longer to be there than Home. */
const OPENS = 10_000
export function carriesToRoom(): void {
  inRoom = now().live.length
  seen = false
  tells(null)
  clearTimeout(waits)
  waits = setTimeout(() => {
    if (!seen) leavesRoom()
  }, OPENS)
}
/** Into a project with a talk on: she goes along where she can know of it; else the talk is over there, and it is said where one can talk with her. */
export function goesToRoom(): void {
  const { talks } = now()
  if (!talks || directorNow()?.inProject) return carriesToRoom()
  directorNow()?.ends()
  comesToRoom()
  hers('stopped', '', {
    name: 'The talk ended as you came in',
    short: 'You can talk with Sophia on Home and in Personal.',
    acts: [{ label: 'OK', quiet: true, run: rest }],
  })
}
/** She is spoken to there. */
export function comesToRoom(): void {
  if (inRoom !== null) return
  inRoom = now().live.length
  tells(null)
}
export const useInRoom = (): number | null => useSyncExternalStore(listen, () => inRoom)
export const isInRoom = (): boolean => inRoom !== null
/** It is over there: she hears nobody then. */
export function leavesRoom(): void {
  if (inRoom === null) return
  if (now().talks) directorNow()?.ends()
  clearTimeout(waits)
  inRoom = null
  tells(null)
}

/** Out of a project, or into another: a talk aloud goes on wherever they go, if that is a place she is with them. What was written is over. */
export function goesOnFrom(path: string): void {
  if (inRoom === null) return
  if (!now().talks || !(path === '/' || path === '/personal' || path.startsWith('/p/'))) return leavesRoom()
  clearTimeout(waits)
  inRoom = null
  if (path === '/') return carriesHome()
  if (path !== '/personal') return goesToRoom()
  tells(null)
}

/** It is there to be seen. */
export const isShown = (): void => {
  seen = true
}
export function leavesHome(): void {
  looksAt(null)
  tells(null)
}

/** What of Home she speaks of now: one of its pieces, and of that the line she is at. She goes there, and it comes first (features/home). */
export interface Looks {
  piece: 'today' | 'notes' | 'projects' | 'waits'
  /** By what it is called there: «meets:0», «task:2», «note:0»; or a button by its words, «act:Send it by itself». */
  item: string | null
  /** She is by it now; else she is by what is said, and it only stays first. */
  by: boolean
  /** With what waits, which of it: by words of its own. */
  about?: string
}
let looks: Looks | null = null
const saw = new Set<() => void>()
export function looksAt(is: Looks | null): void {
  looks = is
  for (const see of saw) see()
}
const watch = (see: () => void) => {
  saw.add(see)
  return () => {
    saw.delete(see)
  }
}
/** With nothing under way, or where something is wrong, she is by what is said of that, and not at the piece. */
const BY_WORDS: ReadonlySet<Mode> = new Set(['rest', 'stuck', 'offline', 'stopped', 'yours'])
export const isAt = (is: Looks | null, mode: Mode): boolean => is?.by === true && !BY_WORDS.has(mode)
export const useLooks = (): Looks | null => useSyncExternalStore(watch, () => looks)
export const looksNow = (): Looks | null => looks

goesWithAccount(() => {
  clearTimeout(waits)
  since = null
  inRoom = null
  looks = null
})
