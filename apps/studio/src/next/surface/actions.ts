// The pilot's whole action vocabulary (contract 04 section 3) and the rule that makes it safe: an action resolves its
// target from the candidate's own record, never from anything a spec says. Pure; no handler here calls an API.

export const ACTION_NAMES = [
  'openFocus',
  'closeFocus',
  'openRecord',
  'markSeen',
  'letIn',
  'joinRoom',
  'openApproval',
  'approveVersion',
  'sendToBuild',
  'pinComment',
  'regenerate',
  'tryAgain',
] as const

export type ActionName = (typeof ACTION_NAMES)[number]

export interface ActionInfo {
  /** What it does, in words an agent can read. */
  readonly words: string
  /** Whether it can change a record. */
  readonly changesRecord: boolean
  /** Whether this pilot serves it for real; false means unserved or simulated only. */
  readonly served: boolean
}

export const ACTIONS: Readonly<Record<ActionName, ActionInfo>> = {
  openFocus: { words: 'Expands the card in place.', changesRecord: false, served: true },
  closeFocus: { words: 'Collapses the card and returns focus to it.', changesRecord: false, served: true },
  openRecord: { words: 'Goes to where the candidate’s record lives.', changesRecord: false, served: true },
  markSeen: { words: 'Tells the service the person has seen a reply.', changesRecord: true, served: true },
  letIn: { words: 'Lets the guest waiting at the door into the room.', changesRecord: true, served: true },
  joinRoom: {
    words: 'Opens the project and asks to join once; joining is the Room’s own press.',
    changesRecord: false,
    served: true,
  },
  openApproval: { words: 'Opens the approval focus view for the exact version.', changesRecord: false, served: true },
  approveVersion: { words: 'Approves the version named in the focus view.', changesRecord: true, served: true },
  sendToBuild: { words: 'Hands the approved version to Build.', changesRecord: true, served: true },
  pinComment: { words: 'Saves a comment pinned to an element of a version.', changesRecord: true, served: true },
  regenerate: {
    words: 'Asks for a new version from pinned comments; simulated or replayed in this pilot.',
    changesRecord: false,
    served: false,
  },
  tryAgain: {
    words: 'Repeats a write whose outcome is unknown, with the same key.',
    changesRecord: true,
    served: true,
  },
}

export function isActionName(value: unknown): value is ActionName {
  return typeof value === 'string' && (ACTION_NAMES as readonly string[]).includes(value)
}

/** All a handler is given: which action, and which card it was pressed on. Nothing a spec wrote travels here. */
export interface ActionInput {
  readonly action: ActionName
  readonly candidateId: string
}

/** A candidate as far as target resolution is concerned: the id it is known by. */
export interface HasCandidateId {
  readonly id: string
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

/**
 * The handler input for a binding written in a spec. Only the action name is read; `params`, and every other field,
 * is dropped. An unknown action name gives null.
 */
export function actionInput(binding: unknown, cardCandidateId: string): ActionInput | null {
  const name = isRecord(binding) ? binding['action'] : undefined
  return isActionName(name) ? { action: name, candidateId: cardCandidateId } : null
}

/** The candidate for a card, found by the card's own id in the pilot's map; null when it is not there. */
export function resolveTarget<C extends HasCandidateId>(cardCandidateId: string, candidates: readonly C[]): C | null {
  return candidates.find((candidate) => candidate.id === cardCandidateId) ?? null
}

/** A spec binding pressed on a card, resolved: the action and the candidate whose record it acts on. */
export function resolveAction<C extends HasCandidateId>(
  binding: unknown,
  cardCandidateId: string,
  candidates: readonly C[],
): { readonly input: ActionInput; readonly candidate: C } | null {
  const input = actionInput(binding, cardCandidateId)
  const candidate = resolveTarget(cardCandidateId, candidates)
  return input && candidate ? { input, candidate } : null
}
