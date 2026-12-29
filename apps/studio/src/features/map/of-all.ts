// Everything there is of a person's projects together (docs/plans/navigation.md): the pieces of each one, with the name of the project they are of on
// them, for the one room to set out as it does those of a single one. Pure.
import type { ProjectTask, Since } from '../../api/vision.ts'
import { arranged } from './arrange.ts'
import { changesOf, newOf, stoodOf, type Change, type Stood } from './map-changes.ts'
import { piecesOf, todosOf, yoursOn, type Island, type Piece } from './map-model.ts'
import { toldOn, type Line } from './use-digest.ts'

export interface OneOf {
  id: string
  title: string
  islands: readonly Island[]
  tasks: readonly ProjectTask[]
}

/** A project as one of all of them: all its work and what came of it, wherever in it that is. */
export function ofAll(projects: readonly OneOf[], viewer: string | null): readonly Island[] {
  return projects.flatMap(({ id, title, islands, tasks: given }): Island[] => {
    const todos = todosOf(given, viewer)
    const all = todos ? [...islands, todos] : islands
    const [tasks, results] = [all.flatMap((i) => i.tasks), all.flatMap((i) => i.results)]
    if (tasks.length + results.length === 0) return []
    return [
      {
        id: `project:${id}`,
        goal: null,
        title,
        outcome: null,
        done: tasks.filter((t) => t.standing === 'done').length,
        total: tasks.length,
        tasks: tasks.map((t) => ({ ...t, of: title })),
        results: results.map((r) => ({ ...r, of: title })),
      },
    ]
  })
}

export const waitsIn = (all: readonly Island[]): number => yoursOn(all).length

export interface PlaceOf {
  projectId: string
  view: 'work' | 'knowledge'
  key: string
}

/** Where in its own project a piece is: its board of tasks, or its shelves. What Sophia is still making is on its own board of tasks. */
export function placeOf(projects: readonly OneOf[], key: string): PlaceOf | null {
  for (const { id, islands, tasks } of projects) {
    const piece = islands.flatMap(piecesOf).find((p: Piece) => p.key === key)
    if (piece) return { projectId: id, view: piece.kind === 'report' ? 'knowledge' : 'work', key }
    if (tasks.some((t) => `todo:${t.taskId}` === key)) return { projectId: id, view: 'work', key }
  }
  return null
}

/** As its own map has it, which is what this device remembers of it (use-changes.ts). */
const mapOf = ({ islands }: OneOf) =>
  arranged('map', islands, { open: null, narrow: false, changed: new Map(), lines: [], year: 0 })
export const stoodNow = (project: OneOf): Stood => stoodOf(mapOf(project))

interface NewIn {
  project: OneOf
  /** What the project's own record says of it since they last looked, where it has one. */
  since: Since | undefined
  /** And how this device last saw it. */
  stood: Stood | null
}

/** What is said of each piece by one change: a new goal is what came with it. */
export const saidOf = (c: Change): readonly (readonly [key: string, says: string])[] =>
  c.spot ? [[c.key, c.says]] : c.land.spots.map(({ piece }) => [piece.key, newOf(piece)])

/** What is new in all of them: of each piece what is said, and what is no piece in words, with the project it is from. */
export function newInAll(all: readonly NewIn[]): { changed: ReadonlyMap<string, string>; lines: readonly Line[] } {
  const changed = new Map<string, string>()
  const lines: Line[] = []
  for (const { project, since, stood } of all) {
    const { islands, title } = project
    for (const [key, says] of stood ? changesOf(stood, mapOf(project)).flatMap(saidOf) : []) changed.set(key, says)
    if (!since) continue
    const told = toldOn(since, islands)
    for (const [key, says] of told.changed) changed.set(key, says)
    lines.push(...told.lines.map((l) => ({ ...l, by: title })))
  }
  return { changed, lines }
}
