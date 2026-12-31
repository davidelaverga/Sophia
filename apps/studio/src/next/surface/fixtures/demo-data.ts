// Simulated content for the fixture page and the stories: fictional people (Mara, Ines), the project Finch, and handlers
// that wait and answer by themselves. Nothing here reaches an account or an API.
import { ACTIONS } from '../actions.ts'
import { actionCardSpec } from './action-card.ts'
import { focusViewSpec } from './focus-view.ts'
import { pillCardSpec } from './pill-card.ts'
import type { ActionName } from '../actions.ts'
import type { ActionHandler, ActionHandlers } from '../perform.ts'
import type { SurfaceCandidate } from '../host-view.ts'
import type { SurfaceSpec } from '../validate.ts'

export const DEMO_CANDIDATES: readonly SurfaceCandidate[] = [
  {
    id: 'approval-wanted:7f3a0c1e',
    sentence: [{ text: 'Finch ' }, { text: 'B2', strong: true }, { text: ' is ready for your approval.' }],
    scope: { kind: 'project', title: 'Finch', sharedWith: 3 },
    state: { tone: 'wait', words: 'Waiting on you' },
    source: 'simulated',
    actions: [
      { name: 'openRecord', label: 'Open B2' },
      { name: 'openApproval', label: 'Review and approve', primary: true },
    ],
  },
  {
    id: 'reply:5d21c8a0',
    sentence: [{ text: 'Mara replied to your note on ' }, { text: 'Finch', strong: true }, { text: '.' }],
    scope: { kind: 'private' },
    state: { tone: 'wait', words: 'Waiting on you' },
    source: 'simulated',
    actions: [{ name: 'markSeen', label: 'Mark seen', primary: true }],
  },
]

/** The three fixture specs: the action card, the pill card, and the focus view that opens on the action card. */
export const demoSpecs = (): SurfaceSpec[] => [actionCardSpec(), pillCardSpec(), focusViewSpec()]

/** A spec that fails validation (a Card with no ScopeLine), to show the plain list. */
export function invalidSpec(): SurfaceSpec {
  const spec = pillCardSpec()
  const card = spec.elements['p1']
  if (card) card.slots = { body: ['p1s'], evidence: [], actions: ['p1b'] }
  return spec
}

export const REFUSAL_WORDS = 'Finch asks for a second approver, so this was not done. Nothing changed.'

const done: Partial<Record<ActionName, string>> = {
  openRecord: 'Opened in the record, as simulated.',
  markSeen: 'Marked as seen, as simulated.',
  joinRoom: 'Asked to join once, as simulated.',
  approveVersion: 'B2 approved, as simulated.',
  sendToBuild: 'B2 handed to Build, as simulated.',
  pinComment: 'Comment pinned, as simulated.',
  tryAgain: 'Sent again with the same key, as simulated.',
}

export interface SimulatedOptions {
  /** How long a press takes before it answers. */
  delayMs?: number
  /** Writes (what can change a record) refuse in words instead of succeeding. */
  refuse?: boolean
}

/** Handlers for every served action that is not the host's own: they wait, then answer; writes refuse when asked to. */
export function simulatedHandlers({
  delayMs = 600,
  refuse = false,
}: SimulatedOptions = {}): ActionHandlers<SurfaceCandidate> {
  const handler =
    (name: ActionName): ActionHandler<SurfaceCandidate> =>
    () =>
      new Promise((resolve) => {
        setTimeout(() => {
          const refused = refuse && ACTIONS[name].changesRecord
          resolve(
            refused ? { ok: false, words: REFUSAL_WORDS } : { ok: true, words: done[name] ?? 'Done, as simulated.' },
          )
        }, delayMs)
      })
  return {
    openRecord: handler('openRecord'),
    markSeen: handler('markSeen'),
    joinRoom: handler('joinRoom'),
    approveVersion: handler('approveVersion'),
    sendToBuild: handler('sendToBuild'),
    pinComment: handler('pinComment'),
    tryAgain: handler('tryAgain'),
  }
}
