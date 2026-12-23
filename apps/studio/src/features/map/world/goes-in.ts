// One is on the way into one of the rooms that are seen from outside (scene/rooming.ts): until one is there the room draws
// Sophia's light itself, and what the page has in it waits (section-stage.css).
/** The project is still to be read, and may have no room to come to; and once it has one, the way there. */
const TAKES = { read: 3000, there: 1250 }

const landed = new Set<() => void>()
let landing: ReturnType<typeof setTimeout> | undefined

export const goesIn = (): boolean => landing !== undefined

export function onLanded(tell: () => void): () => void {
  landed.add(tell)
  return () => landed.delete(tell)
}

export function lands(): void {
  if (landing === undefined) return
  clearTimeout(landing)
  landing = undefined
  document.documentElement.removeAttribute('data-goes-in')
  for (const tell of landed) tell()
}

export function setsOut(ms = TAKES.read): void {
  clearTimeout(landing)
  document.documentElement.setAttribute('data-goes-in', '')
  landing = setTimeout(lands, ms)
}

/** Someone has the room now: from inside, or from outside again. */
export function comesTo(outside: boolean): void {
  if (outside) lands()
  else if (goesIn()) setsOut(TAKES.there)
}
