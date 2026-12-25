// One is on the way into one of the rooms that are seen from outside (scene/rooming.ts): until one is there the room draws
// Sophia's light itself, and what the page has in it waits (section-stage.css).
/** The project is still to be read, and may have no room to come to; and once it has one, the way there. */
const TAKES = { read: 3000, there: 1250 }

const landed = new Set<() => void>()
let landing: ReturnType<typeof setTimeout> | undefined
/** The room it is into is known, and the eye is on its way there: what is asked of that room meanwhile begins nothing anew. */
let comes = false

export const goesIn = (): boolean => landing !== undefined

export function onLanded(tell: () => void): () => void {
  landed.add(tell)
  return () => landed.delete(tell)
}

export function lands(): void {
  comes = false
  if (landing === undefined) return
  clearTimeout(landing)
  landing = undefined
  document.documentElement.removeAttribute('data-goes-in')
  for (const tell of landed) tell()
}

export function setsOut(ms = TAKES.read): void {
  comes = ms !== TAKES.read
  clearTimeout(landing)
  document.documentElement.setAttribute('data-goes-in', '')
  landing = setTimeout(lands, ms)
}

/** Someone has the room now: from inside, or from outside again. `was`: until this moment it was seen from outside, and whoever
 * has it now asked for it before that was let go of. */
export function comesTo(outside: boolean, was = false): void {
  if (outside) lands()
  else if (was || (goesIn() && !comes)) setsOut(TAKES.there)
}
