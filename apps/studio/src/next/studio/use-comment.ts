// Pinning one comment (VP-08). Its words go through the Studio's feedback client against the version, its checksums
// and the view shown (source.ts): that part is real wherever feedback is served. The element it is pinned to is the
// simulated part, and is kept with the pin on this device. One press, one key: after no reply the same comment is sent
// again, never a second one (useAdmission).
import { ApiError } from '../../api/client.ts'
import type { ExploreVersion } from '../../api/managed-explore.ts'
import { useAdmission } from '../../api/useAdmission.ts'
import type { Pin } from './pins.ts'
import { saveWords, type LoopScope } from './source.ts'
import { FEEDBACK_FAILED, FEEDBACK_LOCAL, FEEDBACK_UNKNOWN } from './words.ts'

interface Said {
  words: string
  elementId: string
  version: ExploreVersion
}
/** The saved feedback's id, or null where feedback is not served for this version: the pin is then this device's alone. */
interface Saved {
  id: string | null
}

const notServed = (error: unknown) => error instanceof ApiError && error.status === 404

export function useComment(scope: LoopScope, viewId: string | null, add: (pin: Pin) => void) {
  const admission = useAdmission<Said, Saved>(async (key, said) => {
    if (!viewId || !scope.actorId) return { id: null }
    try {
      return { id: (await saveWords(scope, said.version, viewId, key, said.words)).id }
    } catch (error: unknown) {
      if (notServed(error)) return { id: null }
      throw error
    }
  })
  const { state } = admission
  /** True once the comment is a pin. */
  const pin = async (said: Said): Promise<boolean> => {
    const saved = await admission.send(said)
    if (saved === undefined) return false
    add({
      id: saved.id ?? crypto.randomUUID(),
      versionId: said.version.id,
      outputChecksum: said.version.entrySha256,
      elementId: said.elementId,
      words: said.words.trim(),
      author: 'You',
      at: new Date().toISOString(),
    })
    return true
  }
  const note =
    state.status === 'unknown'
      ? FEEDBACK_UNKNOWN
      : state.status === 'rejected'
        ? FEEDBACK_FAILED
        : state.status === 'done' && state.result.id === null
          ? FEEDBACK_LOCAL
          : null
  return {
    pin,
    note,
    sending: state.status === 'sending',
    failed: state.status === 'rejected' || state.status === 'unknown',
  }
}
