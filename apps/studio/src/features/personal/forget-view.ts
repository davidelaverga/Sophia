// What Forget says before a note goes (docs/plans/personal-forget-words.md): everything that goes with it, each in its
// own words, or why it can't go yet. Pure, so the words are tested.
import type { PersonalForgetPreview } from '@sophia/contracts'

/** What the confirmation knows: nothing yet, what the server returned, or that it could not be read. */
export type ForgetReach =
  { status: 'checking' } | { status: 'failed' } | { status: 'ready'; preview: PersonalForgetPreview }

/** What to forget once confirmed, or null while there is nothing sure to confirm: not read yet, or she is writing. */
export const confirmable = (reach: ForgetReach): PersonalForgetPreview | null =>
  reach.status === 'ready' && !reach.preview.writing ? reach.preview : null

export interface ForgetWords {
  /** What happens, or why it can't yet. */
  says: string
  /** Each message that goes, in the conversation's order, with what hangs on it. */
  messages: readonly { id: string; who: string; text: string }[]
  /** After the messages: what else goes, and what stays. */
  closing: string | null
  /** «Check again» is offered: what was read doesn't let the note go. */
  again: boolean
}

type Item = PersonalForgetPreview['messages'][number]

const whose = ({ kind, author }: Item): string => {
  if (kind === 'suggestion') return 'Sophia suggested'
  if (kind === 'aside') return 'Sophia, kept aside'
  return author === 'person' ? 'You' : 'Sophia'
}

/** «these 6 messages», or «all of this» when it holds a suggestion or an answer kept aside too. */
function named(items: readonly Item[]): string {
  if (items.some((m) => m.kind !== 'message')) return 'so is all of this'
  return items.length === 1 ? 'so is this message' : `so are these ${String(items.length)} messages`
}

const unseenToo = (n: number): string[] => {
  if (n === 0) return []
  return [
    n === 1
      ? 'An answer of hers that never reached you goes too.'
      : `${String(n)} answers of hers that never reached you go too.`,
  ]
}

const only = (says: string, again = false): ForgetWords => ({ says, messages: [], closing: null, again })

/** `twin`: another note of theirs has the same words. */
export function forgetWords(reach: ForgetReach, twin = false): ForgetWords {
  if (reach.status === 'checking') return only('Checking what goes with it…')
  if (reach.status === 'failed') return only('Couldn’t check what goes with it, so it can’t be forgotten yet.', true)
  const { messages, unseen, writing } = reach.preview
  if (writing) return only('Sophia is writing. You can forget it once she’s done.', true)
  const none = messages.length === 0
  return {
    says: none
      ? 'This note is erased for good. No message repeats it.'
      : `This note is erased for good, and ${named(messages)}:`,
    messages: messages.map((m) => ({ id: m.id, who: whose(m), text: m.text })),
    closing: [
      ...unseenToo(unseen),
      ...(twin ? ['Your other note that says the same stays.'] : []),
      none ? 'If you talked about it in other words, those messages stay.' : 'Other messages that mention it may stay.',
    ].join(' '),
    again: false,
  }
}
