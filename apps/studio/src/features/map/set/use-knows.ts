// What the room knows (knows.ts), read from where Tasks, the map and Updates read it: nothing is asked for that they don't ask
// for, and what comes to them comes here.
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import type { DiscussionEntry, Snapshot } from '@sophia/contracts'
import { readBoard } from '../../../api/work.ts'
import { accountOf, tokenSubject } from '../../../app/auth-callback.ts'
import type { Identity } from '../../../app/dev-identity.ts'
import { useNow } from '../../../app/use-now.ts'
import { useTasksOf } from '../../home/tasks-of.ts'
import { boardKey, projectBoard } from '../../work/planning/project-board.ts'
import type { BoardView } from '../../work/planning/board-view.ts'
import { recall } from '../map-changes.ts'
import { islandsOf, todosOf, type Island } from '../map-model.ts'
import { useDigest } from '../use-digest.ts'
import { doingIn, movingIn, type Doing } from './board.ts'
import { knownIn, newSince, type Known } from './knows.ts'

export interface Project {
  projectId: string
  identity: Identity
  snapshot: Snapshot
}

const NONE: readonly Island[] = []

function useIslands({ projectId, identity, snapshot }: Project) {
  const { name, token } = identity
  const { data, dataUpdatedAt } = useQuery({
    queryKey: boardKey(projectId, name),
    queryFn: ({ signal }) => readBoard(token, projectId, projectBoard(projectId), signal),
  })
  // What people gave each other to do waits on them as much as what is of a plan: Tasks counts both, and so does the board.
  const given = useTasksOf(projectId, identity, true)
  const islands = useMemo(() => {
    if (!data) return NONE
    const viewer = tokenSubject(token)
    const [planned, todos] = [islandsOf(snapshot, data.goals, viewer, dataUpdatedAt), todosOf(given, viewer)]
    return todos ? [...planned, todos] : planned
  }, [data, dataUpdatedAt, snapshot, token, given])
  return { board: data, islands }
}

/** What was seen under way in each call, so it is still said to be done after a look at another section. */
const underWay = new Map<string, Set<string>>()

/** `since`: when the call began; with none nothing is done in it. */
function useDoing(projectId: string, islands: readonly Island[], since: number | null): readonly Doing[] {
  return useMemo(() => {
    if (since === null) return []
    const call = `${projectId} ${String(since)}`
    const seen = underWay.get(call) ?? new Set<string>()
    if (!underWay.has(call)) underWay.clear()
    underWay.set(call, seen)
    for (const key of movingIn(islands)) seen.add(key)
    return doingIn(islands, seen)
  }, [islands, projectId, since])
}

/** What was said is what is being talked of for so long; and it is asked for how many of the last. */
const TALKED = { for: 90_000, last: 3 }
const saidBy = (entries: readonly DiscussionEntry[], now: number): string[] =>
  entries
    .filter((e) => now - Date.parse(e.createdAt) < TALKED.for)
    .toSorted((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, TALKED.last)
    .map((e) => e.text)

export interface Knows {
  all: readonly Known[]
  board: BoardView | undefined
  islands: readonly Island[]
}

/** `since`: when the call began that this person is in, or was; `talks`: they are in it now. */
export function useKnows(project: Project, since: number | null, talks: boolean, decided: readonly Known[]): Knows {
  const { projectId, identity, snapshot } = project
  const { board, islands } = useIslands(project)
  const doing = useDoing(projectId, islands, since)
  const { cursor, discussion } = snapshot
  const digest = useDigest({ projectId, identity, cursor, islands, shows: true })
  const account = accountOf(identity)
  // As it was when they came here: what they see now isn't told from itself.
  const stood = useMemo(() => recall(account, projectId), [account, projectId])
  const fresh = useMemo(() => new Map([...newSince(stood, islands), ...digest.changed]), [stood, islands, digest])
  const now = useNow(10_000)
  const said = useMemo(() => (talks ? saidBy(discussion, now) : []), [discussion, now, talks])
  const all = useMemo(() => knownIn(islands, { doing, fresh, said, decided }), [islands, doing, fresh, said, decided])
  return { all, board, islands }
}
