// Each room as this person has furnished it (office.ts), kept on this device as their figure is (figure/kept.ts), until the
// profile and the project have a place for it. Storage may refuse: it then lasts as long as the page.
import { useSyncExternalStore } from 'react'
import { goesWithAccount, ofOwner } from '../../../app/own-things.ts'
import { OWN, readOffice, type Office } from './office.ts'

const KEY = 'sophia.office.v1.'
const keyOf = (room: string) => `${KEY}${ofOwner()}${room}`
const known = new Map<string, Office>()
const told = new Set<() => void>()
let turn = 0

function stored(room: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(keyOf(room)) ?? 'null')
  } catch {
    return null
  }
}

export function officeOf(room: string): Office {
  const had = known.get(room)
  if (had) return had
  const own = stored(room) ?? stored(OWN)
  const is = readOffice(own, room)
  known.set(room, is)
  return is
}

function tell() {
  turn += 1
  for (const t of told) t()
}

/** As they have it from now on; null, as it came. */
export function keepOffice(room: string, office: Office | null): void {
  // What every other room is like may have changed with it.
  known.clear()
  if (office) known.set(room, office)
  try {
    if (office) localStorage.setItem(keyOf(room), JSON.stringify(office))
    else localStorage.removeItem(keyOf(room))
  } catch {
    // Kept for as long as the page lives.
  }
  tell()
}

function elsewhere(e: StorageEvent) {
  if (!e.key?.startsWith(keyOf(''))) return
  known.delete(e.key.slice(keyOf('').length))
  tell()
}

function listen(t: () => void) {
  if (told.size === 0) window.addEventListener('storage', elsewhere)
  told.add(t)
  return () => {
    told.delete(t)
    if (told.size === 0) window.removeEventListener('storage', elsewhere)
  }
}

goesWithAccount(() => known.clear())

/** Again whenever a room is furnished otherwise; ask `officeOf` for each. */
export const useOffices = (): number => useSyncExternalStore(listen, () => turn)

/** The project one is in, by the page's own address: its room is the one that is round it. */
export const roomHere = (): string => /\/p\/([^/?#]+)/u.exec(window.location.pathname)?.[1] ?? ''
