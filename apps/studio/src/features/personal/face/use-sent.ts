// How the last message went, for the person's own space face to face (told.ts): it isn't with her, and why; its words are in the field, and
// are they the same. One that did get there after all is seen to have, and its words leave the field by themselves.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { ApiError } from '../../../api/client.ts'
import type { ShownTurn } from '../../../api/personal.ts'
import { refusedAsUnavailable, unsent as endedAs } from '../write-words.ts'
import type { Unsent } from './told.ts'

/** What can be done with the field from beside it (PersonalComposer.tsx). */
export interface Field {
  /** As its own Send does; whether it is on its way. */
  send: () => Promise<boolean>
  /** Those words leave it, if it still has them. */
  drop: (text: string) => void
  /** What is written in it. */
  text: () => string
}
interface Missed {
  text: string
  why: Unsent
  /** The last there was as it went: one like it after that is it. */
  after: number
}

/** Null where it is said elsewhere: that she can't answer here, or that the space was emptied. */
export function whyOf(err: unknown): Unsent | null {
  if (refusedAsUnavailable(err) || endedAs(err) === 'erased') return null
  if (err instanceof ApiError && err.status === 401) return 'ended'
  return endedAs(err) === 'unconfirmed' ? 'unconfirmed' : 'refused'
}
/** The message that wasn't known to have got there is in the talk. */
export const isThere = (turns: readonly ShownTurn[], { text, after }: Pick<Missed, 'text' | 'after'>): boolean =>
  turns.some((turn) => turn.seq > after && turn.author === 'person' && turn.text === text)

export function useSent(turns: readonly ShownTurn[], field: RefObject<Field | null>) {
  const [missed, setMissed] = useState<Missed | null>(null)
  const [written, setWritten] = useState('')
  const last = useRef(0)
  last.current = turns.at(-1)?.seq ?? 0
  const after = useRef(0)
  // Its words come back to the field a moment after: only once they were there can they have been taken out.
  const back = useRef(false)
  useEffect(() => {
    if (!missed) return
    if (written === '' && back.current) setMissed(null)
    back.current = written !== ''
  }, [written, missed])
  useEffect(() => {
    if (missed?.why !== 'unconfirmed' || !isThere(turns, missed)) return
    field.current?.drop(missed.text)
    setMissed(null)
  }, [turns, missed, field])
  return {
    written: written.trim(),
    unsent: missed && { why: missed.why, same: written.trim() === missed.text },
    onDraft: setWritten,
    begins: () => {
      after.current = last.current
      back.current = false
      setMissed(null)
    },
    fails: (text: string, err: unknown) => {
      const why = whyOf(err)
      setMissed(why && { text, why, after: after.current })
    },
  }
}
export type Sent = ReturnType<typeof useSent>
