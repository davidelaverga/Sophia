// What a press on a Home card does in this slice (04 section 3), without React so a node test holds it. Every
// dependency is passed in. `openRecord` goes where `api/needs.ts` says the record lives; `markSeen` is the existing
// client; what the slice does not serve is refused in words, never silently.
import { ApiError } from '../../api/client.ts'
import { whereOf } from '../../api/needs.ts'
import type { NeedAt } from '../../api/needs.ts'
import { replyLost } from '../../api/reply-lost.ts'
import { routePath } from '../../app/route.ts'
import type { View } from '../../app/route.ts'
import { UNKNOWN_OUTCOME } from '../surface/host-view.ts'
import type { ActionHandlers, ActionResult } from '../surface/perform.ts'
import type { ActionName } from '../surface/actions.ts'
import type { Candidate } from './candidates.ts'
import { isWireNeed } from './to-candidates.ts'
import type { NeedFacts } from './to-candidates.ts'

/** Where a press lands: a project's view at a record, or the personal space (a reply's turn). */
export type Destination =
  | { kind: 'project'; projectId: string; view: View; at: NeedAt; path: string }
  | { kind: 'personal'; turnId: string | null; path: string }

export interface HomeDeps {
  /** The needs as last read; the record a candidate came from is found here, never in a spec. */
  needs: () => readonly NeedFacts[]
  navigate: (destination: Destination) => void
  /** `api/needs.ts`' markNeedSeen with the token already applied. */
  markSeen: (needId: string) => Promise<void>
  /** Called once the service has said the reply is seen, so it leaves Home. */
  onSeen: (candidateId: string) => void
}

export const NOT_ON_HOME = 'This is not available on Home yet, so nothing was done.'
export const OPENED_WORDS = 'Opened.'
export const SEEN_WORDS = 'Marked as seen.'
export const SEEN_REFUSED = 'That was refused, so nothing changed.'
export const NO_RECORD = 'This is no longer waiting, so nothing was done.'
export const NOT_A_REPLY = 'Only a reply can be marked as seen.'

/** Where a candidate's record lives: `whereOf` for a need it knows (as `useNeeds`' openNeed does), else the candidate's own ref. */
export function destinationOf(candidate: Candidate, needs: readonly NeedFacts[]): Destination | null {
  const need = needs.find((n) => n.id === candidate.ref.recordId)
  if (need && isWireNeed(need)) {
    const where = whereOf(need)
    if ('place' in where)
      return {
        kind: 'personal',
        turnId: need.ref.kind === 'personal_turn' ? need.ref.id : null,
        path: routePath({ projectId: null, view: 'studio', place: 'personal' }),
      }
    return { kind: 'project', ...where, path: routePath({ projectId: where.projectId, view: where.view }) }
  }
  const { projectId, view } = candidate.ref
  // Only a live room is not a need: it opens its project. A need that is no longer read has nowhere to go.
  if (projectId === null || candidate.kind !== 'room-live') return null
  return { kind: 'project', projectId, view, at: candidate.ref.at ?? {}, path: routePath({ projectId, view }) }
}

const refuse = (words: string): ActionResult => ({ ok: false, words })

export function handlersFor(deps: HomeDeps): ActionHandlers<Candidate> {
  const openRecord = (_input: unknown, candidate: Candidate): Promise<ActionResult> => {
    const destination = destinationOf(candidate, deps.needs())
    if (!destination) return Promise.resolve(refuse(NO_RECORD))
    deps.navigate(destination)
    return Promise.resolve({ ok: true, words: OPENED_WORDS })
  }
  const markSeen = async (_input: unknown, candidate: Candidate): Promise<ActionResult> => {
    const need = deps.needs().find((n) => n.id === candidate.ref.recordId)
    if (!need) return refuse(NO_RECORD)
    if (need.kind !== 'reply') return refuse(NOT_A_REPLY)
    try {
      await deps.markSeen(need.id)
    } catch (error: unknown) {
      // markNeedSeen sends no Idempotency-Key: the mark is the same whenever it is made (a 204, twice is once), so the
      // press again is the retry, for the same need id. A reply that never came may have landed: say so.
      return refuse(replyLost(error) || !(error instanceof ApiError) ? UNKNOWN_OUTCOME : SEEN_REFUSED)
    }
    deps.onSeen(candidate.id)
    return { ok: true, words: SEEN_WORDS }
  }
  const unserved = (): Promise<ActionResult> => Promise.resolve(refuse(NOT_ON_HOME))
  const refused: ActionName[] = ['joinRoom', 'approveVersion', 'sendToBuild', 'pinComment', 'tryAgain']
  return {
    openRecord,
    markSeen,
    ...Object.fromEntries(refused.map((name) => [name, unserved])),
  }
}
