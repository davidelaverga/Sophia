// A project with enough in it to be drawn as a map (`fx=map`, next-map.ts): the onboarding pilot, some weeks on, its
// goals with their plans and reports. Simulated: every name, number, page and address is invented, the pages on the
// reserved example domains.
import type { Goal } from '@sophia/contracts'
import type { Lifecycle } from '../src/features/work/planning/board-view.ts'
import { PROJECT } from './data.ts'
import { asMany } from './next-map-lots.ts'

export const id = (tail: string) => `00000000-0000-4000-8000-${tail.padStart(12, '0')}`

const SOPHIA = 'Sophia'
const MARCO = 'Marco’s Claude Code'
const LUCIA = 'Lucía'
const TOMAS = 'Tomás'
/** Has work here, and isn't in the call. */
const RAFA = 'Rafa'

export interface TaskMade {
  title: string
  state: Lifecycle
  doer: string | null
  /** What it waits on, and whether that is the page's own person. */
  waits?: { detail: string; yours?: true }
  /** A decision of the page's own person about it. */
  decide?: { question: string; choices: readonly [string, string] }
  said?: string
  /** The tasks of its goal it can't begin before, by where they are in it. */
  after?: readonly number[]
}

export interface ReportMade {
  /** Its last letters: what other reports cite it by. */
  key: string
  title: string
  /** The question its research answered; none for a report the team wrote. */
  asked?: string
  day: string
  /** The pages it cites. */
  pages: number
  /** The project's own reports it cites, by their keys. */
  rests?: readonly string[]
}

export interface GoalMade {
  title: string
  outcome: string
  status: Goal['status']
  tasks: readonly TaskMade[]
  reports: readonly ReportMade[]
}

const done = (title: string, doer: string | null = SOPHIA): TaskMade => ({ title, state: 'complete', doer })

const OWN: readonly GoalMade[] = [
  {
    title: 'Roll the new onboarding out to every region',
    outcome: 'Every new team reaches a first shared report inside its first week, in every region.',
    status: 'running',
    tasks: [
      done('Translate the checklist into five languages'),
      done('Set up the second region’s workspace', MARCO),
      { title: 'Check the translations with a local team', state: 'running', doer: LUCIA, said: 'Two of five read' },
      {
        title: 'Move the welcome call to local hours',
        state: 'running',
        doer: MARCO,
        said: 'Editing the calendar rules',
      },
      { title: 'Compare activation across regions', state: 'planned', doer: null, after: [2, 3] },
      { title: 'Write the rollout note', state: 'planned', doer: LUCIA, after: [4] },
    ],
    reports: [
      {
        key: '11',
        asked: 'What does a team need to set up in its own language?',
        title: 'Second region: setting up in their own language',
        day: '2026-11-20',
        pages: 3,
        rests: ['31'],
      },
      {
        key: '12',
        asked: 'What changes from one country to another in the first month?',
        title: 'What changes by country',
        day: '2026-12-02',
        pages: 5,
      },
    ],
  },
  {
    title: 'Keep teams through an admin change',
    outcome: 'When a team’s admin changes, the new one finds the checklist and gets an answer within a day.',
    status: 'running',
    tasks: [
      done('Find how many teams changed admin'),
      {
        title: 'Hand the checklist to the new admin',
        state: 'waiting',
        doer: SOPHIA,
        decide: {
          question: 'Should the checklist go to a new admin by itself, or wait for the old one to pass it on?',
          choices: ['Send it by itself', 'Wait for the old admin'],
        },
      },
      { title: 'Answer setup questions within a day', state: 'running', doer: TOMAS },
      { title: 'Test the handover with two teams', state: 'planned', doer: null, after: [1] },
    ],
    reports: [
      {
        key: '21',
        asked: 'Who takes over the setup when a team’s admin leaves?',
        title: 'Who owns setup when an admin leaves',
        day: '2026-11-28',
        pages: 2,
        rests: ['33'],
      },
    ],
  },
  {
    title: 'Run the pilot with fourteen teams',
    outcome: 'Fourteen teams take the new onboarding for four weeks, and the readout says what kept them.',
    status: 'completed',
    tasks: [
      done('Choose the fourteen teams', LUCIA),
      done('Run the first sessions', LUCIA),
      done('Send the week-three survey'),
      done('Read every support ticket'),
      done('Write the readout'),
    ],
    reports: [
      {
        key: '31',
        asked: 'What do new admins ask first in week three?',
        title: 'Week-three survey: what new admins asked first',
        day: '2026-10-02',
        pages: 0,
      },
      {
        key: '32',
        asked: 'What happens in a team’s first session?',
        title: 'Onboarding calls: fourteen first sessions',
        day: '2026-10-05',
        pages: 0,
      },
      {
        key: '33',
        asked: 'What kept most of the pilot’s teams, and what didn’t?',
        title: 'Pilot readout: what kept 12 of 14 teams',
        day: '2026-10-12',
        pages: 2,
        rests: ['31', '32'],
      },
    ],
  },
  {
    title: 'Cut setup tickets in half',
    outcome: 'A team raises fewer than 1.5 setup tickets in its first month.',
    status: 'running',
    tasks: [
      done('Group the tickets by theme'),
      { title: 'Answer the top three in the product', state: 'running', doer: RAFA, said: 'Writing the third answer' },
      {
        title: 'Try the new help panel',
        state: 'waiting',
        doer: MARCO,
        waits: { detail: 'Run a shell command: pnpm --filter @sophia/help test', yours: true },
      },
      { title: 'Measure tickets again in January', state: 'planned', doer: null, after: [1, 2] },
    ],
    reports: [
      {
        key: '41',
        asked: 'What do teams write to support about in their first month?',
        title: 'Support tickets in the pilot: 41 tickets, three themes',
        day: '2026-10-09',
        pages: 0,
      },
      {
        key: '42',
        asked: 'Is help used more inside the product or beside it?',
        title: 'Help inside the product, or beside it',
        day: '2026-12-08',
        pages: 6,
      },
    ],
  },
  {
    title: 'Reach the first report sooner',
    outcome: 'A new team shares its first report within three days.',
    status: 'running',
    tasks: [
      done('Time each step of the setup'),
      done('Drop the two slowest steps', MARCO),
      { title: 'Offer a sample report on day one', state: 'ready_for_review', doer: SOPHIA },
      { title: 'Ask for less before the first report', state: 'planned', doer: LUCIA, after: [2] },
    ],
    reports: [
      {
        key: '51',
        asked: 'Where does a new team’s first week go?',
        title: 'Where the first week goes',
        day: '2026-11-06',
        pages: 4,
        rests: ['32'],
      },
      {
        key: '52',
        asked: 'What has to be on a setup checklist, and who owns it?',
        title: 'Setup checklist: five steps, one owner',
        day: '2026-11-15',
        pages: 1,
      },
      {
        key: '53',
        asked: 'Which sample reports do teams keep using?',
        title: 'Sample reports that teams keep',
        day: '2026-12-11',
        pages: 5,
      },
    ],
  },
  {
    title: 'Price it for small teams',
    outcome: 'A team of five knows what it will pay, and why, before it starts.',
    status: 'ready',
    tasks: [
      { title: 'Collect what similar tools charge', state: 'planned', doer: SOPHIA },
      { title: 'Ask five small teams what they expect', state: 'planned', doer: LUCIA, after: [0] },
    ],
    reports: [],
  },
]

export const GOALS = asMany(OWN)

/** Reports no goal's work made. */
export const LOOSE_REPORTS: readonly ReportMade[] = [
  { key: '91', title: 'How the team writes a report', day: '2026-09-20', pages: 0 },
  { key: '92', title: 'Meeting notes: what we agreed in October', day: '2026-10-30', pages: 0 },
]

const PAGES = [
  ['example.org', 'First weeks: what a new team needs to see'],
  ['example.com', 'A checklist people finish'],
  ['example.net', 'When the person who set it up leaves'],
  ['example.org', 'Local hours, local answers'],
  ['example.com', 'Help beside the work'],
  ['example.net', 'Five minutes to a first result'],
] as const

/** A page a report cites, the same one each time it is read. */
export const pageOf = (report: string, i: number) => {
  const [host, title] = PAGES[(Number(report) + i) % PAGES.length] ?? PAGES[0]
  return {
    sourceId: id(`d${report}${String(i)}`),
    title,
    url: `https://${host}/${title.toLowerCase().replaceAll(/[^a-z]+/g, '-')}`,
  }
}

export const goalId = (i: number) => id(`a1${String(i).padStart(2, '0')}`)
export const taskId = (goal: number, i: number) => `map-work-${String(goal)}-${String(i)}`
/** What the tool on a task asked, by the board's name for it. */
export const askId = (goal: number, i: number) => `map-action-${String(goal)}-${String(i)}`
export const reportId = (key: string) => id(`b1${key}`)
export const versionId = (key: string) => id(`b2${key}`)
export const textId = (key: string) => id(`b3${key}`)
export const researchId = (key: string) => id(`b4${key}`)

export const goalRecord = (g: GoalMade, i: number): Goal => ({
  id: goalId(i),
  projectId: PROJECT,
  title: g.title,
  revision: 1,
  authorityEpoch: 1,
  stateRevision: 1,
  status: g.status,
  outcome: g.outcome,
  criteria: [{ id: `map-criterion-${String(i)}`, description: g.outcome, required: true, verification: 'review' }],
})

/** A report's text: what it says it is, and what it rests on. */
export const textOf = (r: ReportMade): string => `# ${r.title}

A sample report of the simulated project, written so that the map has something to open.

## What it rests on

${r.pages + (r.rests?.length ?? 0) === 0 ? 'The team’s own notes.' : 'The sources listed beside it.'}
`
