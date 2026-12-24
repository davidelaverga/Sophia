// What Home says first with nothing waiting on the person (docs/plans/home-board.md): what they had begun, or what they meet
// about next; the first time, how to begin; and only then that there is nothing. From the records alone. Pure.
import type { ProjectSummary } from '@sophia/contracts'
import type { Day, Meets, Mine } from '../map/day.ts'

export type Calm =
  | { kind: 'first' }
  | { kind: 'task'; task: Mine; project: string }
  | { kind: 'meets'; meets: Meets; today: boolean }
  | { kind: 'fresh'; project: ProjectSummary }
  | { kind: 'rest' }

/** `empty`: a project with nothing in it yet, where that is known. */
export function calmOf({ mine, meets, today }: Day, projects: readonly ProjectSummary[], empty?: ProjectSummary): Calm {
  if (projects.length === 0) return { kind: 'first' }
  const [task, next] = [mine[0], meets[0]]
  if (task) return { kind: 'task', task, project: projects.find((p) => p.projectId === task.of)?.title ?? '' }
  if (next) return { kind: 'meets', meets: next, today }
  return empty && empty.role !== 'viewer' ? { kind: 'fresh', project: empty } : { kind: 'rest' }
}

export const tellsFor = ({ title }: Pick<ProjectSummary, 'title'>): string => `Say what “${title}” is for`
export const NOTHING = 'Nothing is waiting for your answer'
/** «Continue “Try it on five customers”» for what they had begun; «Start» for what they hadn't. */
export const continues = ({ title, moving }: Mine): string => `${moving ? 'Continue' : 'Start'} “${title}”`
const NEAR = ['today', 'tomorrow']
/** «“Launch check” is tomorrow at 16:00». */
export function meetsNext({ title, at }: Meets, today: boolean): string {
  const day = today ? 'today' : at.day.toLowerCase()
  return `“${title}” is ${NEAR.includes(day) ? day : `on ${at.day}`} at ${at.clock}`
}
