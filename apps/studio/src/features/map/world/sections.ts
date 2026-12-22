// What of the one model each section is about (docs/plans/project-map.md), and which piece of it something on the page is:
// the lists are the Studio's own, and say it by the ids they already carry, or by a goal's name. Pure.
import type { Chart, Land, Spot } from '../map-layout.ts'
import type { Under } from '../table.ts'
import type { POSES } from './poses.ts'

export type Section = Exclude<keyof typeof POSES, 'home'>

/** What goes back into its goal's base while the section is about something else: reports in Tasks, work in Knowledge. */
export function standsIn(section: Section, { lands }: Chart): ReadonlySet<string> {
  const spots = lands.flatMap((l) => l.spots)
  const gone = (is: (s: Spot) => boolean) => new Set(spots.filter(is).map((s) => s.piece.key))
  if (section === 'work') return gone(({ piece }) => piece.kind !== 'task')
  if (section === 'knowledge' || section === 'resources') return gone(({ piece }) => piece.kind === 'task')
  return new Set()
}

/** As much of an element as is read here, so a test can give its own. */
export interface On {
  closest: (selector: string) => On | null
  querySelector: (selector: string) => On | null
  getAttribute: (name: string) => string | null
  textContent: string | null
}

const ids = { task: 'data-task', report: 'data-report-card-for', goal: 'data-thumb' }

const spotWhere = ({ lands }: Chart, is: (s: Spot) => boolean): Under | null => {
  for (const land of lands) {
    const spot = land.spots.find(is)
    if (spot) return { land, spot }
  }
  return null
}

const landWhere = ({ lands }: Chart, is: (l: Land) => boolean): Under | null => {
  const land = lands.find(is)
  return land ? { land, spot: null } : null
}

const wordsOf = (on: On | null | undefined): string => on?.textContent?.trim() ?? ''

/** One way a part of the page says what it is about: what it says there, and what on the model that is. */
interface Way {
  says: (on: On) => string | null | undefined
  is: (said: string, chart: Chart) => Under | null
}

const goalNamed = (said: string, chart: Chart) => landWhere(chart, (l) => said.endsWith(l.island.title))

const WAYS: readonly Way[] = [
  {
    says: (on) => on.closest(`[${ids.task}]`)?.getAttribute(ids.task),
    is: (id, chart) => spotWhere(chart, ({ piece }) => piece.kind === 'task' && piece.id === id),
  },
  {
    says: (on) => on.closest('.report-card')?.querySelector(`[${ids.report}]`)?.getAttribute(ids.report),
    // «project:version»: the version is the report's own.
    is: (id, chart) => spotWhere(chart, ({ piece }) => piece.kind === 'report' && id.endsWith(`:${piece.versionId}`)),
  },
  {
    says: (on) => on.closest(`.goal-chip[${ids.goal}]`)?.getAttribute(ids.goal),
    is: (id, chart) => landWhere(chart, (l) => l.island.id === id),
  },
  // What waits on the person, over the goals: «Your decision · Keep teams through an admin change».
  { says: (on) => wordsOf(on.closest('.goal-asks li')?.querySelector('.goal-ask-meta')), is: goalNamed },
  { says: (on) => wordsOf(on.closest('.goal')?.querySelector('.goal-title')), is: goalNamed },
]

/** What on the model a part of the page is about; null for what is about none of it. */
export function pointedBy(on: On, chart: Chart): Under | null {
  for (const { says, is } of WAYS) {
    const said = says(on)
    if (said) return is(said, chart)
  }
  return null
}
