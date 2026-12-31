// What a press on a Home card does in this slice (04 section 3), without React so a node test holds it. Every
// dependency is passed in. `openRecord` goes where `api/needs.ts` says the record lives; `markSeen` is the existing
// client; what the slice does not serve is refused in words, never silently.
import { ApiError } from '../../api/client.ts'
import { whereOf } from '../../api/needs.ts'
import type { NeedAt } from '../../api/needs.ts'
import { replyLost } from '../../api/reply-lost.ts'
import { routePath } from '../../app/route.ts'
import type { View } from '../../app/route.ts'
import { UNKNOWN_OUTCOME } from '../surface/host-words.ts'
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
  /** `from`: the candidate whose card was pressed, so the move can start from that card (travel.ts). */
  navigate: (destination: Destination, from?: string) => void
  /** `api/needs.ts`' markNeedSeen with the token already applied. */
  markSeen: (needId: string) => Promise<void>
  /** Called once the service has said the reply is seen, so it leaves Home. */
  onSeen: (candidateId: string) => void
  /**
   * The door's own answer, «Let in», with the token applied (`decideLobbyEntry … 'admit'`), by the lobby entry. Without
   * it the press goes to the room, where the door is.
   */
  letIn?: (entryId: string) => Promise<void>
}

export const NOT_ON_HOME = 'This is not available on Home yet, so nothing was done.'
export const OPENED_WORDS = 'Opened.'
export const SEEN_WORDS = 'Marked as seen.'
export const SEEN_REFUSED = 'That was refused, so nothing changed.'
export const NO_RECORD = 'This is no longer waiting, so nothing was done.'
export const NOT_A_REPLY = 'Only a reply can be marked as seen.'
export const LET_IN_WORDS = 'Let in.'
export const NOT_AT_THE_DOOR = 'No one is waiting at this door any more, so nothing was done.'

const personalAt = (turnId: string | null): Destination => ({
  kind: 'personal',
  turnId,
  path: routePath({ projectId: null, view: 'studio', place: 'personal' }),
})

/**
 * Where a candidate's record lives: `whereOf` for a need it knows (as `useNeeds`' openNeed does). A need `whereOf` cannot
 * place (a kind or a reference this Studio does not know) opens its project's front, or Personal when it is private:
 * where its scope says it is, never a guess. A live room opens its project. Anything no longer read has nowhere to go.
 */
export function destinationOf(candidate: Candidate, needs: readonly NeedFacts[]): Destination | null {
  const need = needs.find((n) => n.id === candidate.ref.recordId)
  if (need && isWireNeed(need)) {
    const where = whereOf(need)
    if ('place' in where) return personalAt(need.ref.kind === 'personal_turn' ? need.ref.id : null)
    return { kind: 'project', ...where, path: routePath({ projectId: where.projectId, view: where.view }) }
  }
  const { projectId, view } = candidate.ref
  if (candidate.kind !== 'room-live' && !need) return null
  if (projectId === null) return candidate.kind === 'room-live' ? null : personalAt(null)
  return { kind: 'project', projectId, view, at: candidate.ref.at ?? {}, path: routePath({ projectId, view }) }
}

const refuse = (words: string): ActionResult => ({ ok: false, words })
/** What the service says about asking again (the Error body's `retry`) that makes the same press worth making. */
const ASK_AGAIN: ReadonlySet<ApiError['retry']> = new Set(['safe_read', 'same_admission_key', 'reconcile_first'])

/**
 * Opening a reply is its seen mark, as on today's Home (useNeeds: a reply is marked once its turn is shown). It is asked
 * after the move and its failure is silent: the reply stays where it was and the next read shows the truth.
 */
function seenOnOpening(deps: HomeDeps, candidate: Candidate): void {
  const need = deps.needs().find((n) => n.id === candidate.ref.recordId)
  if (need?.kind !== 'reply') return
  deps.markSeen(need.id).then(
    () => deps.onSeen(candidate.id),
    () => undefined,
  )
}

/**
 * How a write that failed reads on its pill. The press again is offered where it can change the answer: an outcome
 * nobody knows (a reply that never came may have landed), or a refusal the service says may be asked again. A refusal
 * that would be the same again offers nothing.
 */
function failed(error: unknown): ActionResult {
  if (replyLost(error) || !(error instanceof ApiError)) return { ok: false, words: UNKNOWN_OUTCOME, again: true }
  return { ok: false, words: SEEN_REFUSED, again: ASK_AGAIN.has(error.retry) }
}

/**
 * «Let in», where the card stands: the guest's own lobby entry is answered, as the room's door answers it (one press,
 * no asking first; LobbyPanel). Letting in someone already let in changes nothing, so the press again is safe. The
 * card goes once the service has said so.
 */
async function letInGuest(deps: HomeDeps, candidate: Candidate, letIn: (entryId: string) => Promise<void>) {
  const need = deps.needs().find((n) => n.id === candidate.ref.recordId)
  if (!need) return refuse(NO_RECORD)
  if (need.kind !== 'guest' || need.ref.kind !== 'lobby_entry') return refuse(NOT_AT_THE_DOOR)
  try {
    await letIn(need.ref.id)
  } catch (error: unknown) {
    return failed(error)
  }
  deps.onSeen(candidate.id)
  return { ok: true, words: LET_IN_WORDS, leaves: true } satisfies ActionResult
}

export function handlersFor(deps: HomeDeps): ActionHandlers<Candidate> {
  const openRecord = (_input: unknown, candidate: Candidate): Promise<ActionResult> => {
    const destination = destinationOf(candidate, deps.needs())
    if (!destination) return Promise.resolve(refuse(NO_RECORD))
    deps.navigate(destination, candidate.id)
    seenOnOpening(deps, candidate)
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
      return failed(error)
    }
    deps.onSeen(candidate.id)
    return { ok: true, words: SEEN_WORDS, leaves: true }
  }
  const unserved = (): Promise<ActionResult> => Promise.resolve(refuse(NOT_ON_HOME))
  const refused: ActionName[] = ['joinRoom', 'approveVersion', 'sendToBuild', 'pinComment', 'tryAgain']
  const { letIn } = deps
  return {
    openRecord,
    markSeen,
    // With no door to answer from here, the press goes to the room, where the door is.
    letIn: (input, candidate) => (letIn ? letInGuest(deps, candidate, letIn) : openRecord(input, candidate)),
    ...Object.fromEntries(refused.map((name) => [name, unserved])),
  }
}
