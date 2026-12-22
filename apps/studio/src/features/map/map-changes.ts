// What changed on the map since this person last had it in front of them (docs/plans/project-map.md). The map keeps, on this
// device and for this account, how every piece stood when it was last shown: ids and standings, no words. What stands
// otherwise now is what changed, whatever changed it, and nothing here is guessed or dated. Pure but for the storage,
// which may refuse: the map then remembers for as long as the page lives.
import type { Chart, Land, Spot } from './map-layout.ts'
import type { Piece, Standing } from './map-model.ts'

/** How a project's pieces and goals stood, by their keys: a task by its standing, a report by its version. */
export type Stood = Readonly<Record<string, string>>

const GOAL = 'goal:'
const MADE = 'made:'
const markOf = (p: Piece) => (p.kind === 'report' ? `v${String(p.versionNumber)}` : p.standing)
/** Research under way is told by Sophia's own light; it is kept so that its report is known for what came of it. */
const keyOf = (p: Piece) => (p.kind === 'making' ? `${MADE}${p.task.id}` : p.key)

export const stoodOf = ({ lands }: Chart): Stood =>
  Object.fromEntries(
    lands.flatMap((l) => [
      [`${GOAL}${l.island.id}`, ''],
      ...l.spots.map((s): [string, string] => [keyOf(s.piece), markOf(s.piece)]),
    ]),
  )

export interface Change {
  key: string
  /** How it stood; null for what wasn't there. */
  was: string | null
  /** Where it is, and what is said over it. */
  land: Land
  spot: Spot | null
  title: string
  says: string
  mark: Standing | null
}

export const newOf = (piece: Piece) => (piece.kind === 'report' ? 'New report' : 'New task')

function changeOf(land: Land, spot: Spot, before: Stood): Change[] {
  const { piece } = spot
  const was = before[piece.key] ?? null
  if (piece.kind === 'making' || was === markOf(piece)) return []
  const says = piece.kind === 'report' ? (was === null ? newOf(piece) : 'New version') : piece.note
  const born = was === null && (piece.kind === 'report' || piece.standing === 'planned')
  return [
    {
      key: piece.key,
      was,
      land,
      spot,
      title: piece.title,
      says: born ? newOf(piece) : says,
      mark: piece.kind === 'task' ? piece.standing : null,
    },
  ]
}

/**
 * What stands otherwise than before, goal by goal as the map lays them. What waits on this person comes last, so it is
 * where the eye ends. A new goal is one change, whatever came with it. \`live\`: a report whose making was in front of the
 * person has been told by Sophia's light already.
 */
export function changesOf(before: Stood, { lands }: Chart, live = false): Change[] {
  const found = lands.flatMap((land) => {
    const { island } = land
    const key = `${GOAL}${island.id}`
    if (!(key in before))
      return [
        {
          key,
          was: null,
          land,
          spot: null,
          title: island.title,
          says: island.goal ? 'New goal' : 'New report',
          mark: null,
        },
      ]
    const seen = (p: Piece) => live && p.kind === 'report' && p.taskId !== null && `${MADE}${p.taskId}` in before
    return land.spots.flatMap((s) => (seen(s.piece) ? [] : changeOf(land, s, before)))
  })
  return [...found.filter((c) => c.mark !== 'yours'), ...found.filter((c) => c.mark === 'yours')]
}

const STANDINGS: ReadonlySet<string> = new Set<Standing>(['done', 'moving', 'waiting', 'yours', 'stopped', 'planned'])
const isStanding = (s: string): s is Standing => STANDINGS.has(s)

/** A piece as it stood: a task with its old standing, a report as it is, for its older version looked the same. */
const asWas = <P extends Piece>(piece: P, was: string): P =>
  piece.kind === 'task' && isStanding(was) ? { ...piece, standing: was } : piece

/** A goal as it stood, with what it counts. */
function landBefore(land: Land, was: ReadonlyMap<string, string | null>): Land {
  if (!land.spots.some((s) => was.has(s.piece.key))) return land
  const before = <P extends Piece>(piece: P): readonly P[] => {
    const mark = was.get(piece.key)
    return mark === undefined ? [piece] : mark === null ? [] : [asWas(piece, mark)]
  }
  const { island } = land
  const tasks = island.tasks.flatMap(before)
  const done = tasks.filter((t) => t.standing === 'done').length
  return {
    ...land,
    spots: land.spots.flatMap((s) => before(s.piece).map((piece) => ({ ...s, piece }))),
    island: { ...island, tasks, done, total: tasks.length, results: island.results.flatMap(before) },
  }
}

/** The map as it stood before these changes. Places never move, so only what stands on them is another. */
export function chartBefore(chart: Chart, held: readonly Change[]): Chart {
  if (held.length === 0) return chart
  const was = new Map(held.map((c) => [c.key, c.was]))
  const lands = chart.lands.filter((l) => !was.has(`${GOAL}${l.island.id}`)).map((l) => landBefore(l, was))
  return { ...chart, lands }
}

/** «A change since you were here», «4 changes since you were here». */
export const changesWords = (n: number) => `${n === 1 ? 'A change' : `${String(n)} changes`} since you were here`

const KEY = 'sophia.map.stood.v1.'
/** The projects kept for an account: the last ones looked at. */
const MOST = 12
const kept = new Map<string, string>()

const isStood = (v: unknown): v is Stood =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.values(v).every((s) => typeof s === 'string')

function all(account: string): Record<string, Stood> {
  const key = `${KEY}${account}`
  try {
    const read: unknown = JSON.parse(kept.get(key) ?? localStorage.getItem(key) ?? '{}')
    if (typeof read !== 'object' || read === null) return {}
    return Object.fromEntries(Object.entries(read).filter((e): e is [string, Stood] => isStood(e[1])))
  } catch {
    return {}
  }
}

/** How the project stood when this person last had its map in front of them here; null if they never had. */
export const recall = (account: string, projectId: string): Stood | null => all(account)[projectId] ?? null

export function remember(account: string, projectId: string, stood: Stood): void {
  const { [projectId]: _, ...others } = all(account)
  const text = JSON.stringify(Object.fromEntries([...Object.entries(others).slice(1 - MOST), [projectId, stood]]))
  try {
    localStorage.setItem(`${KEY}${account}`, text)
    kept.delete(`${KEY}${account}`)
  } catch {
    kept.set(`${KEY}${account}`, text)
  }
}
