// What the search finds beyond what the page does (docs/plans/navigation.md): the sections of every project and of all of them, the other projects, and
// each task and report by its name. Offered once what is typed names it. Pure.
import type { Command } from '../../app/commands.ts'
import type { InStudio } from '../../app/in-place.ts'
import { ALL_VIEWS, type AllView, type View } from '../../app/route.ts'
import { piecesOf } from '../map/map-model.ts'
import type { OneOf } from '../map/of-all.ts'
import { hashOf } from '../map/use-where.ts'
import { linkHash, TODO } from '../resources/link.ts'

/** The sections that are asked for by the project's name; its own Studio is the project. */
const SECTIONS: readonly (readonly [view: View, name: string])[] = [
  ['map', 'Map'],
  ['goals', 'Goals'],
  ['work', 'Tasks'],
  ['knowledge', 'Knowledge'],
  ['updates', 'Updates'],
]
const nameOf = (view: View) => SECTIONS.find(([is]) => is === view)?.[1] ?? ''

interface Goes {
  /** The project one is in: its own page offers its sections already. */
  on: string | null
  all: (all: AllView) => void
  open: (at: InStudio) => void
}

const ofOne = ({ id, title, islands, tasks }: OneOf, { on, open }: Goes): Command[] => {
  const to = (view: View, hash = '') => open({ projectId: id, view, hash, report: null })
  const pieces = islands.flatMap(piecesOf)
  const reports = pieces.filter((p) => p.kind === 'report')
  const own = [
    ...pieces
      .filter((p) => p.kind === 'task')
      .map((p) => ({ key: p.key, words: p.title, hash: hashOf({ at: 'piece', key: p.key }) })),
    ...tasks.map((t) => ({ key: `todo:${t.taskId}`, words: t.text, hash: linkHash(t.taskId, TODO) })),
  ]
  return [
    // Out of every project the page offers each by its name already (personal/Places.tsx, next/home/HomeCommands.tsx).
    ...(on !== null && on !== id
      ? [{ id: `project:${id}`, words: `Open ${title}`, group: 'go' as const, typed: true, run: () => to('studio') }]
      : []),
    ...(on === id
      ? []
      : SECTIONS.map(([view, name]) => ({
          id: `in:${id}:${view}`,
          words: `${name} in ${title}`,
          group: 'go' as const,
          typed: true,
          run: () => to(view),
        }))),
    ...reports.map((p) => ({
      id: `report:${p.id}`,
      words: p.title,
      of: title,
      group: 'report' as const,
      typed: true,
      run: () => to('knowledge', hashOf({ at: 'piece', key: p.key })),
    })),
    ...own.map((t) => ({
      id: t.key,
      words: t.words,
      of: title,
      group: 'task' as const,
      typed: true,
      run: () => to('work', t.hash),
    })),
  ]
}

export function foundIn(projects: readonly OneOf[], goes: Goes): Command[] {
  const all = ALL_VIEWS.map((view) => ({
    id: `all:${view}`,
    words: `${nameOf(view)} in all projects`,
    group: 'go' as const,
    typed: true,
    run: () => goes.all(view),
  }))
  return [...(projects.length > 0 ? all : []), ...projects.flatMap((p) => ofOne(p, goes))]
}
