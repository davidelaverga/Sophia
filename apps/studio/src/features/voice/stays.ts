// What stays of what a person says to Sophia (docs/plans/what-stays.md). Neither their sound nor its transcript is kept by her; what may be
// kept is a note in her words, and only where the project lets her and that person said she may (db/migrations/0018). Pure.
import type { MissionEntry, MissionNotePolicy } from '@sophia/contracts'

/** `never`: the project has notes off. `unasked`: they haven't said, and she takes none until they do. */
export type Notes = 'on' | 'off' | 'unasked' | 'never'

export const notesOf = ({ capture, consent }: Pick<MissionNotePolicy, 'capture' | 'consent'>): Notes => {
  if (capture === 'off') return 'never'
  if (consent === 'unset') return 'unasked'
  return consent === 'accepted' ? 'on' : 'off'
}

/** The conversations with her, in this call or the one just over, in which she heard this person. */
export interface Heard {
  since: number | null
  exchanges: readonly string[]
}
export const UNHEARD: Heard = { since: null, exchanges: [] }

/** `since`: when the call they are in began; `exchange`: the conversation in which she hears them now. Another call starts over. */
export function heardNext(was: Heard, since: number | null, exchange: string | null): Heard {
  const call = since !== null && since !== was.since ? { since, exchanges: [] } : was
  if (since === null || exchange === null || call.exchanges.includes(exchange)) return call
  return { ...call, exchanges: [...call.exchanges, exchange] }
}

export type Noted = MissionEntry & { text: string }

/** What she noted from what this person said in those, the last first: whoever wrote one, `actorId` is who said it. */
export const notedFrom = (entries: readonly MissionEntry[], me: string, { exchanges }: Heard): Noted[] =>
  entries
    .filter(
      (e): e is Noted =>
        e.authoredBy === 'sophia' &&
        e.actorId === me &&
        e.state === 'current' &&
        e.text !== null &&
        e.exchangeId !== null &&
        exchanges.includes(e.exchangeId),
    )
    .toSorted((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt))

const many = (n: number): string => (n === 1 ? '1 note' : `${String(n)} notes`)

export const STAYS = {
  title: 'What Sophia keeps',
  /** Of the sound, and of what she is shown: hers, and whom it goes through (docs/plans/what-stays.md). */
  sound: 'No recording of this call, and no transcript',
  google: 'Google’s AI processes what she hears and what you show her, and Google may hold that for a time.',
  notes: 'Notes from what you say',
  notesAre: 'What matters, in her words. Everyone in this project can read them.',
  never: 'Notes are off in this project.',
  none: 'She took none from this call.',
  written: 'Your messages, and tasks you give her',
  writtenIs: 'They stay in this project. A message can be withdrawn; a task can be stopped, not deleted.',
  asks: 'May Sophia take notes from what you say?',
  asksWhat: 'Everyone in this project can read them, and you can erase yours.',
  yes: 'Hear me and take notes',
  no: 'Hear me, no notes',
  unsure: 'No reply from Sophia. Try again.',
}

/** Who has her, as the room says it: whose turn it is to be heard, and whether that is this person's. */
export interface Holds {
  who: string | null
  name: string
  mine: boolean
  /** She is in the conversation: whoever has the turn is heard. */
  open: boolean
}

/** Whom she heard until now, once this person has her without a press of theirs: nobody can take her from whoever is there, so she
 * was passed on. Null when it isn't that. */
export const passedFrom = (was: Holds, now: Holds): string | null =>
  now.open && now.mine && !was.mine && was.who !== null ? was.name : null

export const PASSED = {
  /** `heard`: their microphone is on. */
  says: (name: string, heard: boolean) =>
    heard ? `Sophia hears you now, not ${name}` : `Sophia will hear you, not ${name}, once your mic is on`,
  why: 'Someone passed her to you.',
  mute: 'Mute my mic',
  keep: 'That’s fine',
}

/** Beside her name, what there is to open: how many she took, or whether she takes any. */
export const staysLabel = (notes: Notes, noted: number): string =>
  noted > 0 ? many(noted) : notes === 'on' ? 'Notes on' : 'Notes off'

/** On the room's board, whether she took any, and not their words: whoever reads it there can't tell who else does. In the call only
 * once there are some. Null with nothing to say. */
export function staysLine(noted: number, { exchanges }: Heard, talks: boolean): string | null {
  if (noted > 0) return `Sophia took ${many(noted)} from what you said`
  return talks || exchanges.length === 0 ? null : 'Sophia took no notes from what you said'
}
