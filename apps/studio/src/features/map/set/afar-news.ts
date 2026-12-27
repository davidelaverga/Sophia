// What is new, as the room says it from over it (docs/plans/map-from-above.md): the window it is left by is behind the eye there,
// so Sophia says how much there is, and it is marked where it is. To see it there isn't to have seen it: Updates says what it is.
import type { Told } from '../use-digest.ts'

/** Null while it is on its way: that nothing is new is said only once all of it was read. */
export function newsSaid({ count, read }: { count: number; read: Told['read'] }): string | null {
  if (read === 'coming') return null
  if (count > 0) return `${String(count)} new since you last looked`
  return read === 'failed' ? 'See Updates' : 'Nothing new since you last looked'
}

export const newReports = (n: number): string => `${String(n)} new ${n === 1 ? 'report' : 'reports'}`
export const newTasks = (n: number): string => `${String(n)} new`
