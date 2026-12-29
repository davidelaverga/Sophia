// Tells how much waits on this person here (app/for-you.ts): the decisions they are to make, what a tool of theirs asks to run, and
// the tasks people gave them; the same three the board of Tasks has under «For you».
import { useEffect } from 'react'
import { tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { tellForYou } from '../../app/for-you.ts'
import { useTasksOf } from '../home/tasks-of.ts'
import { yoursOn, type Island } from './map-model.ts'

/** `projectId`: none where what is seen is of all of them. */
export function useForYouTold(projectId: string | null, identity: Identity, islands: readonly Island[]): void {
  const todos = useTasksOf(projectId ?? '', identity, projectId !== null)
  const me = tokenSubject(identity.token)
  const own = todos.filter((t) => me !== null && t.owner === me && t.doneAt === null).length
  const count = yoursOn(islands).filter(({ piece }) => piece.todo === undefined).length + own
  useEffect(() => {
    if (projectId !== null) tellForYou(projectId, count)
  }, [projectId, count])
  useEffect(() => () => (projectId === null ? undefined : tellForYou(projectId, null)), [projectId])
}
