// What Sophia is making in the person's own space, for whoever isn't there to see it: their Home says what she is at, that it is ready, or that
// she couldn't. Told by the space (src/next/self/acts.ts), of this page and this moment; nothing of it is kept.
import { useSyncExternalStore } from 'react'

export interface Making {
  /** What it is called: «Letter to Inés». */
  name: string
  is: 'making' | 'ready' | 'stuck'
  /** As it is said by her name: «Sophia is writing the letter». */
  says: string
}
let making: Making | null = null
const heard = new Set<() => void>()
export function makes(is: Making | null): void {
  making = is
  for (const hear of heard) hear()
}
export const makingNow = (): Making | null => making
/** What she does by its name: at it, she couldn't, or it is done as she goes on with something else. Pure. */
export function madeOf(was: Making | null, does: { at: string | null; mode: string; says: string }): Making | null {
  if (does.at !== null && (does.mode === 'write' || does.mode === 'check'))
    return { name: does.at, is: 'making', says: `Sophia ${does.says}` }
  if (was?.is !== 'making') return was
  if (does.mode === 'stuck' || does.mode === 'offline' || does.mode === 'stopped')
    return does.mode === 'stuck' ? { ...was, is: 'stuck', says: `Sophia ${does.says}` } : was
  return { ...was, is: 'ready', says: 'It’s ready' }
}
/** One is there to see it: that it is ready isn't news any more. */
export const seesMade = (): void => {
  if (making?.is === 'ready') makes(null)
}

function listen(hear: () => void) {
  heard.add(hear)
  return () => {
    heard.delete(hear)
  }
}
export const useMaking = (): Making | null => useSyncExternalStore(listen, makingNow)
