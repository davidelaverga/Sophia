// Whoever drives the browser (docs/plans/she-goes-out.md): it has the pages, is told what the person asks of them, and tells what is known of each. There is none in the
// app today, and with none there is no browser; the pilot's fixture page has one (fixtures/table-stay.ts), and computer use would be another. All of it is
// plain words and numbers, so that it can come from another computer.
import { useSyncExternalStore } from 'react'

/** A page, as whoever drives them has it. */
export interface PageOut {
  id: string
  title: string
  address: string
  /** Its own mark, as a picture. */
  icon: string
  el: HTMLElement
}
/** What is known of a page besides itself; what isn't told stays as it was. */
export interface Known {
  /** What Sophia learned of it, in a few words. */
  note: string
  loads: boolean
  /** What is written there is read by nobody on its way. */
  isSafe: boolean
  /** Which one of those that were looked for, and of how many. */
  found: { nth: number; of: number } | null
  /** 1: as it was made. */
  zoom: number
  isKept: boolean
  sound: 'none' | 'on' | 'hushed'
  /** What it would like of the person's, as «know where you are»: nothing of it is given until it is answered. */
  asks: string
  /** Why it isn't there. */
  fails: string
  /** What the person marked on it. */
  marked: string
  /** What it was opened for, as «Évora»: those of one are seen together. */
  about: string
  /** What it uses of this computer, in megabytes; 0 where nobody measures it. */
  uses: number
  /** It does nothing, and uses nothing, until one goes back to it. */
  asleep: boolean
  /** Something was written in it that would be lost. */
  isWritten: boolean
}
export const UNKNOWN: Known = {
  note: '',
  loads: false,
  isSafe: true,
  found: null,
  zoom: 1,
  isKept: false,
  sound: 'none',
  asks: '',
  fails: '',
  marked: '',
  about: '',
  uses: 0,
  asleep: false,
  isWritten: false,
}
/** What the person asks of a page. */
export type Order =
  | { is: 'again' | 'stop' | 'save' }
  | { is: 'find'; text: string; by: -1 | 0 | 1 }
  | { is: 'zoom'; to: number }
  | { is: 'keep' | 'hush' | 'sleep'; on: boolean }
  | { is: 'answer'; yes: boolean }
/** Something that came down from a page. */
export interface FileOut {
  id: string
  name: string
  /** How large it is, in words. */
  size: string
  /** How much of it is here, 0…1. */
  here: number
}
/** Somewhere one may mean by what is written so far. */
export interface Offer {
  title: string
  address: string
  icon: string
  isKept?: boolean
  /** How it looked the last time, to be seen only; one that was never opened has none. */
  shows?: () => HTMLElement
}
export interface Driver {
  /** The page at what was written where the address is. */
  goes: (text: string) => PageOut
  offers: (text: string) => readonly Offer[]
  orders: (page: string, order: Order) => void
  /** What is known of a page as it is opened; the rest is told as it comes to be known. */
  knows: (page: string) => Partial<Known>
  /** A file is opened: as a page, or wherever it is read. */
  reads: (file: string) => void
  /** The person has a hand on a page, or turned to another. */
  touched: () => void
  /** Sophia is asked for something here. */
  asks: (text: string) => void
  talks: () => void
  ends: () => void
}

let driver: Driver | null = null
const told = new Set<() => void>()
export const driverNow = (): Driver | null => driver
export function drives(is: Driver | null): void {
  driver = is
  for (const tell of told) tell()
}
const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
export const useDriver = (): Driver | null => useSyncExternalStore(listen, driverNow, () => null)
