// What Forget says before a note goes (docs/plans/personal-forget-words.md): the messages that go with it, each in
// its own words, or why it can't go yet. Pure, so the words are tested.
import type { PersonalForgetPreview } from '@sophia/contracts'

/** What the confirmation knows: nothing yet, what the server returned, or that it could not be read. */
export type ForgetReach =
  { status: 'checking' } | { status: 'failed' } | { status: 'ready'; preview: PersonalForgetPreview }

/** What to forget once confirmed, or null while there is nothing sure to confirm: not read yet, or she is writing. */
export const confirmable = (reach: ForgetReach): string | null =>
  reach.status === 'ready' && !reach.preview.writing ? reach.preview.reach : null

export interface ForgetWords {
  /** What happens, or why it can't yet. */
  says: string
  /** Each message that goes, in the conversation's order. */
  messages: readonly { id: string; who: string; text: string }[]
  /** After the messages: how many more go than are listed, and what stays. */
  closing: string | null
  /** «Check again» is offered: what was read doesn't let the note go. */
  again: boolean
}

const only = (says: string, again = false): ForgetWords => ({ says, messages: [], closing: null, again })

export function forgetWords(reach: ForgetReach): ForgetWords {
  if (reach.status === 'checking') return only('Checking what goes with it…')
  if (reach.status === 'failed') return only('Couldn’t check what goes with it, so it can’t be forgotten yet.', true)
  const { preview } = reach
  if (preview.writing) return only('Sophia is writing. You can forget it once she’s done.', true)
  if (preview.total === 0) return only('Her copy of this note is erased. No message of yours or hers repeats it.')
  const more = preview.total - preview.messages.length
  const stays = 'A message that says it in other words stays.'
  return {
    says: `Her copy of this note is erased, and ${preview.total === 1 ? 'this message goes' : 'these messages go'} with it, for good:`,
    messages: preview.messages.map((m) => ({
      id: m.turnId,
      who: m.author === 'person' ? 'You' : 'Sophia',
      text: m.text,
    })),
    closing: more > 0 ? `And ${String(more)} more. ${stays}` : stays,
    again: false,
  }
}
