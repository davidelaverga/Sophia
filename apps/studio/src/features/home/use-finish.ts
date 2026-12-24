// A task that people gave this person is finished from their Home by its ring. The service has no way back from that, so it is told
// a little later, and until then it can be taken back; whoever leaves sooner has it told as they go.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { finishTask } from '../../api/tasks.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { taskChanged } from '../artifacts/task-cache.ts'
import type { Mine } from '../map/day.ts'
import { isFinished, notFinished, onHome } from './finished.ts'

/** How long it can be taken back for. */
const UNDOES = 6000

interface Waits {
  tell: () => void
  timer: ReturnType<typeof setTimeout>
}

export interface Finishes {
  finish: (task: Mine, at: number) => void
  undo: (id: string) => void
  /** The one that couldn't be finished: it is to be done again. */
  failed: string | null
}

export function useFinish({ token, name }: Identity): Finishes {
  const client = useQueryClient()
  const waits = useRef(new Map<string, Waits>())
  const [failed, setFailed] = useState<string | null>(null)
  const finish = useCallback(
    (task: Mine, at: number) => {
      const { id, of, given } = task
      if (!given || waits.current.has(id)) return
      const tell = () => {
        waits.current.delete(id)
        isFinished({ task, at, undoes: false })
        finishTask(token, of, { taskId: id, revision: given.revision }, crypto.randomUUID()).then(
          (done) => taskChanged(client, done, { projectId: of, viewer: name }),
          () => {
            notFinished(id)
            setFailed(id)
            void client.invalidateQueries({ queryKey: ['vision', 'tasks', 'given', of] })
          },
        )
      }
      setFailed(null)
      isFinished({ task, at, undoes: true })
      waits.current.set(id, { tell, timer: setTimeout(tell, UNDOES) })
    },
    [client, token, name],
  )
  const undo = useCallback((id: string) => {
    clearTimeout(waits.current.get(id)?.timer)
    waits.current.delete(id)
    notFinished(id)
  }, [])
  useEffect(onHome, [])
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
  }, [])
  return { finish, undo, failed }
}
