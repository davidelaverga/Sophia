// The figures this device knows, each by its person's id (look.ts): one's own, kept here until the profile has a place for
// it, which is the API's to give. Storage may refuse: they then last as long as the page.
import { useSyncExternalStore } from 'react'
import { readLook, type Look } from './look.ts'

const KEY = 'sophia.figure.v1.'

const known = new Map<string, Look | null>()
const told = new Set<() => void>()
let turn = 0

function stored(id: string): Look | null {
  try {
    const text = localStorage.getItem(`${KEY}${id}`)
    return text === null ? null : readLook(JSON.parse(text))
  } catch {
    return null
  }
}

export function figureOf(id: string): Look | null {
  const had = known.get(id)
  if (had !== undefined) return had
  const look = stored(id)
  known.set(id, look)
  return look
}

/** Anyone at all has one here: it is worth getting ready to draw them before they are seen. */
export function someFigure(): boolean {
  for (const look of known.values()) if (look) return true
  try {
    return Object.keys(localStorage).some((key) => key.startsWith(KEY))
  } catch {
    return false
  }
}

/** Whoever shows figures shows them again. */
export const tellFigures = (): void => {
  turn += 1
  for (const t of told) t()
}

/** This is their figure from now on; null, they are their light again. */
export function keepFigure(id: string, look: Look | null): void {
  known.set(id, look)
  try {
    if (look) localStorage.setItem(`${KEY}${id}`, JSON.stringify(look))
    else localStorage.removeItem(`${KEY}${id}`)
  } catch {
    // Kept for as long as the page lives.
  }
  tellFigures()
}

/** Changed in another tab. */
function elsewhere(e: StorageEvent) {
  if (!e.key?.startsWith(KEY)) return
  known.delete(e.key.slice(KEY.length))
  tellFigures()
}

function listen(t: () => void) {
  if (told.size === 0) window.addEventListener('storage', elsewhere)
  told.add(t)
  return () => {
    told.delete(t)
    if (told.size === 0) window.removeEventListener('storage', elsewhere)
  }
}

/** Draws again whenever a figure is made, changed or put away; ask `figureOf` for each. */
export const useFigures = (): number => useSyncExternalStore(listen, () => turn)
