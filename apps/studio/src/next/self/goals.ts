// What she is at, one line for each thing that was asked of her, by what the service keeps of it (docs/plans/real-results.md): the events of SC1-GOAL/1 say how far it is,
// in order, and its own words say what it is. Three things are said here that nothing on the page said before: that it waits for another, that a change was heard and isn't
// in it yet, and that it is being checked. Pure.
import type { Done, Work } from './store.ts'

/** What was asked, as the service has it, in words that may be shown. */
export interface GoalSeen {
  id: string
  what: string
  /** Others that have to be done first. */
  dependsOn: readonly string[]
}
/** Of an event only what is needed here; `at` is when the service wrote it down. */
export interface GoalEvent {
  type: string
  goal?: string
  at: number
}
type How = 'waits' | 'works' | 'checks' | 'pauses' | 'stopped' | 'failed' | 'lost' | 'done' | 'gone'
interface Stands {
  how: How
  since: number
  /** Something of it is there already. */
  isPartly: boolean
  /** They asked for something else in it: heard, and then in it. */
  change: 'heard' | 'in' | null
}
const NEW: Stands = { how: 'waits', since: 0, isPartly: false, change: null }
const HOW: Readonly<Record<string, How>> = {
  accepted: 'waits',
  ack: 'works',
  running: 'works',
  resumed: 'works',
  model: 'works',
  tool: 'works',
  evidence: 'works',
  partial: 'works',
  submitted: 'checks',
  verified: 'checks',
  // What it rested on isn't so any more: it is looked at once again.
  invalidated: 'checks',
  complete: 'done',
  paused: 'pauses',
  stopped: 'stopped',
  failed: 'failed',
  rejected: 'failed',
  lost: 'lost',
  superseded: 'gone',
}
function after(was: Stands, { type, at }: GoalEvent): Stands {
  if (type === 'steer.received') return { ...was, change: 'heard' }
  if (type === 'steer.incorporated') return { ...was, change: 'in', isPartly: false }
  const how = HOW[type]
  // What was spent, what is looked at and what is remembered is no news of how far it is.
  if (how === undefined) return was
  // A change that is heard only while it is checked isn't lost by that: it stays said until it is in it.
  const change = how === 'done' ? null : was.change
  return { how, since: was.since === 0 ? at : was.since, isPartly: was.isPartly || type === 'partial', change }
}
export function standsOf(goal: string, events: readonly GoalEvent[]): Stands {
  return events.reduce((was, event) => (event.goal === goal ? after(was, event) : was), NEW)
}

const SAID: Readonly<Partial<Record<How, string>>> = { checks: 'being checked', pauses: 'on hold' }
function stepOf({ how, change, isPartly }: Stands, waitsFor: string | null): string {
  if (how === 'waits') return waitsFor === null ? '' : `waits for “${waitsFor}”`
  // Whoever asked for a change wants to know of that first.
  if (change === 'heard') return 'your change goes in next'
  if (SAID[how] !== undefined) return SAID[how]
  if (change === 'in') return 'with your change'
  return isPartly ? 'some of it is there' : ''
}
const OVER: ReadonlySet<How> = new Set<How>(['done', 'gone', 'stopped', 'failed', 'lost'])
const ENDED: Readonly<Partial<Record<How, { how: Done['how']; says: string }>>> = {
  done: { how: 'ok', says: 'is done' },
  stopped: { how: 'stop', says: 'was stopped' },
  failed: { how: 'no', says: 'didn’t work' },
  lost: { how: 'no', says: 'broke off' },
}
export interface Going {
  works: readonly Work[]
  /** Those that are over, each with how, by its id. */
  ended: ReadonlyMap<string, Done>
}
/** `clock` is how far the page's own clock is behind that of the day: when each began is told by the page's. */
export function goingOf(goals: readonly GoalSeen[], events: readonly GoalEvent[], clock: number): Going {
  const all = goals.map((goal) => ({ goal, is: standsOf(goal.id, events) }))
  const isOver = (id: string): boolean => all.some(({ goal, is }) => goal.id === id && OVER.has(is.how))
  const whatOf = (ids: readonly string[]): string | null => {
    const first = ids.find((id) => !isOver(id))
    return goals.find(({ id }) => id === first)?.what ?? null
  }
  const works = all.flatMap(({ goal: { id, what, dependsOn }, is }): Work[] =>
    OVER.has(is.how)
      ? []
      : [
          {
            key: `goal ${id}`,
            says: what,
            step: stepOf(is, whatOf(dependsOn)),
            since: is.since - clock,
            isThought: false,
          },
        ],
  )
  const ended = new Map<string, Done>()
  for (const { goal, is } of all) {
    const end = ENDED[is.how]
    const at = events.findLast((event) => event.goal === goal.id)?.at ?? 0
    if (end) ended.set(goal.id, { what: `${goal.what} ${end.says}`, how: end.how, when: new Date(at) })
  }
  return { works, ended }
}
