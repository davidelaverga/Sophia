// As many goals as the map is asked to hold (`map=goals-1`, `map=goals-20`, next-map-data.ts): the pilot's own first, then
// others like them, among them one with no plan yet and one with the thirty tasks a plan can have at the most. Simulated.
import type { GoalMade, TaskMade } from './next-map-data.ts'

const TITLES = [
  'Answer every new admin inside a day',
  'Bring the help centre into the product',
  'Move all of last year’s data over',
  'Agree what we measure in the first month',
  'Show a team its own progress each Friday',
  'Let a guest join without an account',
  'Have the invoices leave on the first',
  'Make the first call shorter',
  'Tell people before a plan ends',
  'Open the second office',
  'Write down how support hands over',
  'Halve the time to load a project',
  'Offer the pilot to six more teams',
  'Settle who owns the calendar',
] as const
const DOERS = ['Lucía', 'Sophia', 'Tomás', 'Marco’s Claude Code', 'Rafa'] as const
const WORK = [
  'Read what we have',
  'Ask three teams about it',
  'Write the first version',
  'Try it for a week',
  'Change what didn’t work',
  'Tell everyone',
] as const

/** So many tasks, each after the one before it: so many done, then one that stands so, and the rest to come. */
const chain = (n: number, done: number, at: Partial<TaskMade>, of: number): TaskMade[] =>
  Array.from({ length: n }, (_, i): TaskMade => {
    const title = n > WORK.length ? `Move the records of region ${String(i + 1)}` : (WORK[i % WORK.length] ?? WORK[0])
    const doer = DOERS[(of + i) % DOERS.length] ?? null
    if (i < done) return { title, state: 'complete', doer }
    const after = i > 0 ? { after: [i - 1] } : {}
    return i === done
      ? { title, state: 'running', doer, ...after, ...at }
      : { title, state: 'planned', doer: null, ...after }
  })

const STANDS: readonly Partial<TaskMade>[] = [
  {},
  { state: 'ready_for_review' },
  {},
  { state: 'waiting', waits: { detail: 'Run a shell command: pnpm --filter @sophia/data move', yours: true } },
  { state: 'planned' },
  { state: 'failed' },
]

function madeUp(title: string, i: number): GoalMade {
  const outcome = `${title}, and everyone can see that it is so.`
  if (i === 1) return { title, outcome, status: 'ready', tasks: [], reports: [] }
  const tasks = i === 2 ? chain(30, 11, {}, i) : chain(3 + (i % 4), i % 3, STANDS[i % STANDS.length] ?? {}, i)
  return { title, outcome, status: i === 9 ? 'completed' : 'running', tasks, reports: [] }
}

/** The page's own goals, or as many as its address asks for. */
export function asMany(own: readonly GoalMade[]): readonly GoalMade[] {
  const asked = typeof location === 'undefined' ? null : /map=goals-(\d+)/.exec(location.search)
  if (!asked) return own
  const all = [...own, ...TITLES.map(madeUp)]
  return Number(asked[1]) === 1 ? own.slice(1, 2) : all.slice(0, Number(asked[1]))
}
