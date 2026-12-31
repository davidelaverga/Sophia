// A task that people gave this person is finished from their Home by its ring. The service has no way back from that, so it is told
// a little later, and until then it can be taken back; whoever leaves sooner has it told as they go. With no answer it isn't known
// whether it was saved: the same is sent again, with the same key, and never as something new.
import { useCallback, useEffect, useRef, type RefObject } from 'react'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ApiError } from '../../api/client.ts'
import { finishTask } from '../../api/tasks.ts'
import type { ProjectTask } from '../../api/vision.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { taskChanged } from '../artifacts/task-cache.ts'
import type { Mine } from '../map/day.ts'
import { isFinished, notFinished, nowStands, onHome } from './finished.ts'

/** How long it can be taken back for; and in a talk, where one hears that it was done, and says so, more. */
const UNDOES = { pressed: 6000, said: 12_000 }

interface Waits {
  tell: () => void
  timer: ReturnType<typeof setTimeout>
}
/** One finishing of a task: its key, and the revision it was seen at. */
interface Sent {
  key: string
  revision: number
}

export interface Finishes {
  finish: (task: Mine, at: number) => void
  undo: (id: string) => void
}

/** The service may have done it: anything but its own refusal. */
const mayBeSaved = (error: unknown): boolean => !(error instanceof ApiError) || error.retry === 'same_admission_key'

/** What the service has of it, read again: done after all, no longer theirs to do, or as it was. */
async function readAgain(client: QueryClient, { id, of }: Mine, viewer: string): Promise<void> {
  const key = ['vision', 'tasks', 'given', of]
  await client.invalidateQueries({ queryKey: key })
  const read = client.getQueryData<{ tasks: readonly ProjectTask[] }>([...key, viewer])
  const is = read?.tasks.find((t) => t.taskId === id)
  if (is && is.doneAt !== null) nowStands(id, 'done')
  else if (read && !is) notFinished(id)
}

/** Whoever leaves sooner has it told as they go. */
function useToldOnLeaving(waits: RefObject<ReadonlyMap<string, Waits>>) {
  useEffect(() => {
    const all = waits.current
    const goes = () => {
      for (const { tell, timer } of all.values()) {
        clearTimeout(timer)
        tell()
      }
    }
    window.addEventListener('pagehide', goes)
    return () => {
      window.removeEventListener('pagehide', goes)
      goes()
    }
  }, [waits])
}

/** It is the board's, and not of the piece that has them: that may come first, or go back, while one can still be taken back. */
export function useFinish({ token, name }: Identity, talks: boolean): Finishes {
  const client = useQueryClient()
  const waits = useRef(new Map<string, Waits>())
  /** Those with no answer yet, by task: a second press is the same press. */
  const sent = useRef(new Map<string, Sent>())
  const tell = useCallback(
    async (task: Mine, is: Sent) => {
      const { id, of } = task
      sent.current.set(id, is)
      nowStands(id, 'told')
      try {
        const done = await finishTask(token, of, { taskId: id, revision: is.revision }, is.key)
        sent.current.delete(id)
        nowStands(id, 'done')
        taskChanged(client, done, { projectId: of, viewer: name })
      } catch (error: unknown) {
        const unsure = mayBeSaved(error)
        if (!unsure) sent.current.delete(id)
        nowStands(id, unsure ? 'unsure' : 'refused')
        await readAgain(client, task, name)
      }
    },
    [client, token, name],
  )
  const finish = useCallback(
    (task: Mine, at: number) => {
      const { id, given } = task
      if (!given || waits.current.has(id)) return
      const before = sent.current.get(id)
      isFinished({ task, at, stands: before ? 'told' : 'undoes' })
      // It may be done already, so there is nothing to take back.
      if (before) {
        void tell(task, before)
        return
      }
      const goes = () => {
        waits.current.delete(id)
        void tell(task, { key: crypto.randomUUID(), revision: given.revision })
      }
      waits.current.set(id, { tell: goes, timer: setTimeout(goes, talks ? UNDOES.said : UNDOES.pressed) })
    },
    [tell, talks],
  )
  const undo = useCallback((id: string) => {
    clearTimeout(waits.current.get(id)?.timer)
    waits.current.delete(id)
    notFinished(id)
  }, [])
  useEffect(onHome, [])
  useToldOnLeaving(waits)
  return { finish, undo }
}
