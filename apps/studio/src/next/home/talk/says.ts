// What is said by Sophia's name of a talk on Home: what goes on, as whoever tells it says (self/store.ts), and else how the message that was
// written here goes, by the same rule and in the same words as in the person's own space (features/personal/face/told.ts). Pure.
import type { SpaceRead } from '../../../api/personal.ts'
import type { Row } from '../../../features/personal/conversation-view.ts'
import { told } from '../../../features/personal/face/told.ts'
import type { Act, HerIs } from '../../self/store.ts'
import type { Phase } from '../composer-view.ts'

export interface Goes {
  turns: SpaceRead['turns']
  phase: Phase
  /** She can answer here, as far as is known. */
  can: boolean
  /** Since when what was written is on its way. */
  sending: number | null
  online: boolean
  written: boolean
  at: number
  send: Act
  open: Act
}

/** Her answer to the last thing that was asked, as it is served. */
function rowsOf(turns: SpaceRead['turns']): readonly Row[] {
  const last = turns.findLast(({ author }) => author === 'person')
  if (!last) return []
  const asked: Row = {
    kind: 'turn',
    key: last.id,
    turn: last,
    author: 'person',
    text: last.text,
    at: '',
    first: true,
  }
  if (last.reply === 'pending') return [asked, { kind: 'typing', key: 'typing', first: true }]
  return last.reply === 'failed' ? [asked, { kind: 'failed', key: 'failed', turnId: last.id }] : [asked]
}
const WHY = { unsent: 'refused', unconfirmed: 'unconfirmed' } as const

export function saysOf({ turns, phase, can, sending, online, written, at, send, open }: Goes): HerIs {
  const now = rowsOf(turns)
  // Where she can't answer at all, that is what is wrong, and sending it again isn't what helps.
  const why = can && phase.kind === 'failed' && phase.why !== 'erased' ? WHY[phase.why] : null
  const is = told({
    now,
    online,
    listening: false,
    read: { state: 'ready', since: at },
    can,
    sending,
    unsent: why && { why, same: true },
    written,
    promised: false,
    unreached: false,
    tells: 'blocked',
    away: false,
    at,
  })
  const nothing = { short: '', why: '', acts: [], near: 'here', allows: false, at: null } as const
  if (!is) return { ...nothing, is: 'stuck', name: 'Sophia', says: 'couldn’t answer this one', acts: [open] }
  const { is: mode, near, name, words, short, why: more, ways } = is
  return { ...nothing, is: mode, near, name, says: words, short, why: more, acts: ways.includes('send') ? [send] : [] }
}
