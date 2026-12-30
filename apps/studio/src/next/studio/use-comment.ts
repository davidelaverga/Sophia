// Pinning one comment (VP-08). Its words go through the Studio's feedback client against the version, its checksums
// and the view shown (source.ts): that part is real wherever feedback is served. The element it is pinned to is the
// simulated part, and is kept with the pin on this device. One press, one key: after no reply the same comment is sent
// again, never a second one (useAdmission), and it is that comment which is pinned (intent.ts), whatever the form
// holds by then.
import { useState } from 'react'
import { ApiError } from '../../api/client.ts'
import type { ExploreVersion } from '../../api/managed-explore.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import { pressed, sameSaid, type Said as Sent } from './intent.ts'
import type { Pin } from './pins.ts'
import { saveWords, type LoopScope } from './source.ts'
import { labelOf } from './versions.ts'
import { EARLIER_PINNED, FEEDBACK_FAILED, FEEDBACK_LOCAL, FEEDBACK_UNKNOWN, NOT_READY, PINS_FULL } from './words.ts'

interface Said extends Sent {
  version: ExploreVersion
}
/** The saved feedback's id, or null where feedback is not served for this version: the pin is then this device's alone. */
interface Saved {
  id: string | null
}
/** Why the last press sent nothing, or pinned something other than what the form held. */
type HeldBack = 'not-ready' | 'full' | 'earlier' | null

const notServed = (error: unknown) => error instanceof ApiError && error.status === 404
const HELD_WORDS = { 'not-ready': NOT_READY, full: PINS_FULL, earlier: EARLIER_PINNED } as const

const pinOf = (said: Said, saved: Saved): Pin => ({
  id: saved.id ?? crypto.randomUUID(),
  versionId: said.version.id,
  outputChecksum: said.version.entrySha256,
  elementId: said.elementId,
  words: said.words.trim(),
  author: 'You',
  at: new Date().toISOString(),
})

interface Store {
  add: (pin: Pin) => void
  /** No room for one more pin on this device. */
  full: boolean
}

export function useComment(scope: LoopScope, { add, full }: Store) {
  const [heldBack, setHeldBack] = useState<HeldBack>(null)
  const admission = useAdmission<Said, Saved>(async (key, said) => {
    if (!said.viewId) return { id: null }
    try {
      return { id: (await saveWords(scope, said.version, said.viewId, key, said.words)).id }
    } catch (error: unknown) {
      if (notServed(error)) return { id: null }
      throw error
    }
  })
  const { state } = admission
  /** True once what the form holds is a pin. Nothing is sent that could not then be pinned as the sender's. */
  const pin = async (said: Said): Promise<boolean> => {
    const blocked = !scope.actorId ? 'not-ready' : full ? 'full' : null
    setHeldBack(blocked)
    if (blocked) return false
    const first = pressed(state, said)
    const saved = await admission.send(first)
    if (saved === undefined) return false
    add(pinOf(first, saved))
    const same = sameSaid(first, said)
    if (!same) setHeldBack('earlier')
    return same
  }
  const note = heldBack
    ? HELD_WORDS[heldBack]
    : state.status === 'unknown'
      ? FEEDBACK_UNKNOWN(state.args.words.trim(), labelOf(state.args.version))
      : state.status === 'rejected'
        ? FEEDBACK_FAILED
        : state.status === 'done' && state.result.id === null
          ? FEEDBACK_LOCAL
          : null
  /** The comment that had no reply, sent again under its key and pinned: for when the form no longer holds it. */
  const again = async (): Promise<void> => {
    if (state.status !== 'unknown') return
    const first = state.args
    const saved = await admission.retry()
    if (saved !== undefined) add(pinOf(first, saved))
  }
  return { pin, again, note, sending: state.status === 'sending', pending: state.status === 'unknown' }
}
