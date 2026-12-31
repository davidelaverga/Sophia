// What happens when a card asks for a named action (contract 04 section 3), without React so a node test holds it.
// The target is never read from a spec: the card's candidate id comes from the host and the candidate from the host's
// own list. A handler is given the action and that candidate, nothing a spec wrote.
import { actionInput, resolveAction } from './actions.ts'
import { NO_CANDIDATE, NOT_SERVED, UNKNOWN_OUTCOME, unservedWords } from './host-view.ts'
import type { ActionInput, ActionName } from './actions.ts'
import type { SurfaceCandidate } from './host-view.ts'

/**
 * How a press went, in words. `leaves`: it settled what the card was for, so the card goes once it has said so.
 * `again`: the same press may be made again, so the pill that was pressed offers it.
 */
export type ActionResult =
  | { readonly ok: true; readonly words: string; readonly leaves?: boolean }
  | { readonly ok: false; readonly words: string; readonly again?: boolean }

/** Could not tell: the words say the press can be made again, and the pill offers it. */
const UNKNOWN: ActionResult = { ok: false, words: UNKNOWN_OUTCOME, again: true }

/** The caller's handler for one action: it gets the action, the card's candidate id and the candidate itself. */
export type ActionHandler<C extends SurfaceCandidate> = (input: ActionInput, candidate: C) => Promise<ActionResult>
/** The caller's handlers. An action with none is refused in words where it was asked. */
export type ActionHandlers<C extends SurfaceCandidate> = Partial<Record<ActionName, ActionHandler<C>>>

/** One value for each of the twelve action names, made by `make`. */
export const byAction = <T>(make: (action: ActionName) => T): Record<ActionName, T> => ({
  openFocus: make('openFocus'),
  closeFocus: make('closeFocus'),
  openRecord: make('openRecord'),
  markSeen: make('markSeen'),
  letIn: make('letIn'),
  joinRoom: make('joinRoom'),
  openApproval: make('openApproval'),
  approveVersion: make('approveVersion'),
  sendToBuild: make('sendToBuild'),
  pinComment: make('pinComment'),
  regenerate: make('regenerate'),
  tryAgain: make('tryAgain'),
})

/** The actions the host does itself: state only, no handler, no record. */
export const LOCAL_ACTIONS: readonly ActionName[] = ['openFocus', 'closeFocus', 'openApproval']
export const isLocalAction = (action: ActionName): boolean => LOCAL_ACTIONS.includes(action)

const isResult = (value: unknown): value is ActionResult =>
  typeof value === 'object' &&
  value !== null &&
  'ok' in value &&
  typeof value.ok === 'boolean' &&
  'words' in value &&
  typeof value.words === 'string' &&
  value.words !== ''

/**
 * Runs a handler action: finds the candidate from the host's list by the card's id, refuses what the pilot does not
 * serve without calling anything, and turns a throw or a malformed answer into "could not tell", never into success.
 */
export async function perform<C extends SurfaceCandidate>(
  binding: unknown,
  cardCandidateId: string,
  candidates: readonly C[],
  handlers: ActionHandlers<C>,
): Promise<ActionResult> {
  if (!actionInput(binding, cardCandidateId)) return { ok: false, words: NOT_SERVED }
  const resolved = resolveAction(binding, cardCandidateId, candidates)
  if (!resolved) return { ok: false, words: NO_CANDIDATE }
  const { input, candidate } = resolved
  const unserved = unservedWords(input.action)
  if (unserved) return { ok: false, words: unserved }
  const handler = Object.hasOwn(handlers, input.action) ? handlers[input.action] : undefined
  if (!handler) return { ok: false, words: NOT_SERVED }
  try {
    const answer: unknown = await handler(input, candidate)
    return isResult(answer) ? answer : UNKNOWN
  } catch {
    return UNKNOWN
  }
}
