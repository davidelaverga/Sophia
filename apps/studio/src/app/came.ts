// What someone came from their Home for (docs/plans/where-it-takes-me.md): Home says it as it goes, and the project has it before
// all the rest it knows. It is so until they are on their Home again, whatever they look at meanwhile; a reload forgets it.
import { goesWithAccount } from './own-things.ts'
import { clock, dayLabel } from './time-words.ts'

/** Where a line of it is opened. */
export type Opens =
  | { is: 'report'; artifactId: string }
  | { is: 'task'; todoId: string }
  | { is: 'message'; messageId: string }
  | { is: 'brief' }

export interface CameLine {
  key: string
  text: string
  /** What there is to say of it, in a word or two. */
  says: string
  opens: Opens
}

export interface Came {
  projectId: string
  /** What there is of it, for the room's board to say first. */
  lines: readonly CameLine[]
  /** The meeting they came to: its name, and when it is. */
  meets?: { title: string; from: string; to: string }
  /** The one task they came for. */
  todoId?: string
}

/** Something of their Home that was settled where it took them: it is there as done, once. */
export interface Settled {
  id: string
  words: string
  done: string
}
let settled: readonly Settled[] = []
export const settles = (is: Settled): void => {
  settled = [is, ...settled.filter((s) => s.id !== is.id)]
}
export function takeSettled(): readonly Settled[] {
  const all = settled
  settled = []
  return all
}

let came: Came | null = null

const MINUTE = 60_000
export const SINCE = 'Since your last visit'

/** What the board says before all of it; null where what they came for isn't told there. */
export function headOf({ lines, meets }: Came, now: number): string | null {
  if (!meets) return lines.length > 0 ? SINCE : null
  const minutes = Math.ceil((Date.parse(meets.from) - now) / MINUTE)
  const name = `“${meets.title}”`
  if (minutes <= 0) return `${name} has begun`
  if (minutes < 60) return `${name} begins in ${String(minutes)} min`
  const from = new Date(meets.from)
  const near = from.toDateString() === new Date(now).toDateString()
  return `${name} is ${near ? 'today' : dayLabel(from, now).toLowerCase()} at ${clock(from)}`
}

/** Under its name: when it is, and that one can go in already, and to whom. `people`: who is there; null while that isn't known. */
export function noteOf({ meets }: Came, people: readonly string[] | null): string | null {
  if (!meets) return null
  const [a = '', b = '', ...others] = people ?? []
  const all =
    b === ''
      ? a
      : `${a}${others.length > 0 ? ',' : ' and'} ${b}${others.length > 0 ? ` and ${String(others.length)} more` : ''}`
  const who = people && (a === '' ? 'nobody is in it yet' : `${all} ${b === '' ? 'is' : 'are'} in it`)
  return `${clock(meets.from)} to ${clock(meets.to)}. The room is already open${who === null ? '' : `, and ${who}`}.`
}

export const comesFor = (is: Came | null): void => {
  came = is
}
export const cameFor = (projectId: string): Came | null => (came?.projectId === projectId ? came : null)

let asked = false
/** To their own notes: Personal comes with them open, once. */
export const asksForNotes = (): void => {
  asked = true
}
export function takeNotesAsked(): boolean {
  const was = asked
  asked = false
  return was
}

goesWithAccount(() => {
  settled = []
  came = null
  asked = false
})
