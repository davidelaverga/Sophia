// More projects than one for the person of the pilot's fixture page (`map=many`, next-map.ts): each its own goals and work,
// on its own board. All else asked of them is answered as the page's own project answers it. Simulated.
import type { ProjectSummary } from '@sophia/contracts'
import type { GoalMade, ReportMade, TaskMade } from './next-map-data.ts'

const done = (title: string, doer = 'Sophia'): TaskMade => ({ title, state: 'complete', doer })
const now = (title: string, doer = 'Sophia'): TaskMade => ({ title, state: 'running', doer })
const next = (title: string, doer: string | null = null): TaskMade => ({ title, state: 'planned', doer })
/** The one who looks (next-app.tsx signs in as them). */
const MARA = 'Mara'
const report = (key: string, title: string, day: string, pages: number): ReportMade => ({ key, title, day, pages })
const goal = (
  title: string,
  status: GoalMade['status'],
  tasks: readonly TaskMade[],
  reports: readonly ReportMade[] = [],
): GoalMade => ({ title, outcome: title, status, tasks, reports })

export interface OtherProject extends Pick<ProjectSummary, 'projectId' | 'title' | 'members'> {
  /** Where its goals begin in the ids of the page's records. */
  from: number
  goals: readonly GoalMade[]
}

const project = (n: number, title: string, members: number, goals: readonly GoalMade[]): OtherProject => ({
  projectId: `00000000-0000-4000-8000-0000000000d${String(n)}`,
  title,
  members,
  from: 20 + n * 10,
  goals,
})

export const OTHERS: readonly OtherProject[] = [
  project(1, 'Spring launch', 5, [
    goal(
      'Say what is new in one page',
      'running',
      [done('Collect what changed'), done('Write the first draft', 'Lucía'), now('Try it on five customers', MARA)],
      [report('31', 'What five customers took from it', '2026-12-09', 4)],
    ),
    goal('A film of thirty seconds', 'running', [now('Storyboard', 'Lucía'), next('Record the room'), next('Cut it')]),
    goal(
      'Press list ready',
      'running',
      [done('Find who wrote about it'), next('Write to each', MARA)],
      [
        report('32', 'Who wrote about shared rooms', '2026-12-04', 7),
        report('33', 'What they asked last year', '2026-11-20', 3),
      ],
    ),
    goal('Launch day', 'running', [next('Who answers what'), next('The hour by hour')]),
  ]),
  project(2, 'Customer interviews', 2, [
    goal(
      'Twelve talks before January',
      'running',
      [done('Write the guide'), done('Book the first six'), done('First six talks', 'Lucía'), now('Book the rest')],
      [report('34', 'Six talks: what they do on Mondays', '2026-12-15', 6)],
    ),
    goal('What they pay for today', 'running', [now('Read the invoices they sent', MARA), next('Compare by size')]),
  ]),
  project(3, 'New office', 3, [
    goal(
      'Choose the place',
      'completed',
      [done('Visit four'), done('Compare the leases'), done('Sign', 'Lucía')],
      [report('35', 'Four places, side by side', '2026-11-12', 5)],
    ),
    goal('Move in one weekend', 'running', [
      next('Pick the movers'),
      next('Label every room'),
      next('Internet on day one'),
    ]),
    goal('A room to record in', 'running', [now('Measure the noise'), next('Order the panels')]),
  ]),
]

/** Only listed, with nothing read of them yet: for how many there can be (`map=twelve`). */
const LISTED = [
  'Pricing',
  'Help centre',
  'Partners',
  'Winter report',
  'Hiring',
  'Brand',
  'Data moves',
  'Next year',
].map((title, i) => ({ projectId: `00000000-0000-4000-8000-0000000000e${String(i)}`, title, members: 2 + (i % 4) }))
/** Who is in the room now: of the first of these with `map=inside`; with `map=here`, of the page's own project. */
export const INSIDE = { people: ['Lucía', 'Tomás', 'Noor'], sophia: true }

/** One so many minutes from now, on the half hour; one that is about to begin, at that very minute. */
export function sessionIn(minutes: number, title: string) {
  const step = (minutes < 15 ? 1 : 30) * 60_000
  const from = new Date(Math.ceil((Date.now() + minutes * 60_000) / step) * step)
  const startsAt = from.toISOString()
  const endsAt = new Date(from.getTime() + 45 * 60_000).toISOString()
  return {
    id: `00000000-0000-4000-8000-0000000005${String(minutes % 100).padStart(2, '0')}`,
    title,
    startsAt,
    endsAt,
    timeZone: 'UTC',
  }
}

/** As the person's list has them; with `map=inside` there are people in the first one's room now. */
export const othersListed = (fx: ReadonlySet<string>): ProjectSummary[] =>
  [...OTHERS, ...(fx.has('map=twelve') ? LISTED : [])].map(({ projectId, title, members }, i) => ({
    projectId,
    title,
    members,
    role: 'editor',
    room: i === 0 && fx.has('map=inside') ? INSIDE : null,
    nextSession:
      i === 0 ? sessionIn(fx.has('map=here') ? 25 : 200, fx.has('map=here') ? 'Launch check' : 'Rollout review') : null,
    releases: [],
  }))
