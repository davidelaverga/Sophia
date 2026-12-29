// The foot of a section (docs/plans/one-place-two-ways.md) has the room in its middle, where the Studio has its dock: the shell, which has the
// call, puts its small dock there while there is such a foot, and in the bar where there is none. Outside React.
import { useSyncExternalStore } from 'react'

export interface Foot {
  el: HTMLElement
  /** Who is in the call, by name, before one joins them; null where that isn’t known, or has no room to be said. */
  who: readonly string[] | null
}

let foot: Foot | null = null
let head: HTMLElement | null = null
let door: HTMLElement | null = null
const told = new Set<() => void>()

export function haveFoot(next: Foot | null): void {
  foot = next
  for (const tell of told) tell()
}

const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}

export const useFoot = (): Foot | null =>
  useSyncExternalStore(
    listen,
    () => foot,
    () => null,
  )

/** On the foot too, beside the call, is told who is at its door (features/access/DoorLine.tsx): a ref for where. */
export function haveDoor(next: HTMLElement | null): void {
  door = next
  for (const tell of told) tell()
}
/** Someone is at it, and it is said there: on a phone it is one more line of the foot, that the page leaves room for. */
let knocks = false
export function tellKnocks(is: boolean): void {
  knocks = is
  for (const tell of told) tell()
}
export const useKnocks = (): boolean =>
  useSyncExternalStore(
    listen,
    () => knocks,
    () => false,
  )
export const useDoor = (): HTMLElement | null =>
  useSyncExternalStore(
    listen,
    () => door,
    () => null,
  )

/** At the head of a section, beside her light, is told whether she hears anyone (call/HerHere.tsx): a ref for where. */
export function haveHead(next: HTMLElement | null): void {
  head = next
  for (const tell of told) tell()
}
export const useHead = (): HTMLElement | null =>
  useSyncExternalStore(
    listen,
    () => head,
    () => null,
  )
