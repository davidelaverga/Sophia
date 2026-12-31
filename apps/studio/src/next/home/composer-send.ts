// Sending the Home composer's words, and what the draft is afterwards (I-1 to I-3), without React. The send is the
// Personal composer's own: `sendPersonalTurn` under the draft's key, once more under the same key when no answer came
// back (`once`), the draft kept on the device in the same record (`features/personal/draft.ts`). No second send path.
import { once } from '../../features/personal/once.ts'
import { afterSent, draftOf, restoredDraft } from '../../features/personal/draft.ts'
import type { Draft, Kept } from '../../features/personal/draft.ts'
import { unsent } from '../../features/personal/write-words.ts'
import type { Unsent } from '../../features/personal/write-words.ts'

/** How a send went: sent, or why not. An erased space counts as an end: its words are gone with it. */
export type Outcome = 'sent' | Unsent

export interface SendDeps {
  /** `sendPersonalTurn` with the person's token and the space's epoch applied. */
  send: (key: string, text: string) => Promise<unknown>
  clock?: () => number
}

/** Sends `words` under their own key; resolves to how it went and never throws. */
export async function sendWords(deps: SendDeps, words: Draft): Promise<Outcome> {
  try {
    await once((key) => deps.send(key, words.text), deps.clock ?? Date.now, words.key)
    return 'sent'
  } catch (error: unknown) {
    return unsent(error)
  }
}

export interface Settled {
  /** What the device keeps now. */
  kept: Kept
  /** The field's draft now: what was typed meanwhile, with the words back ahead of it when they did not go. */
  draft: Draft | null
}

/**
 * The device and the field after a send. Sent (or erased with the space): the words are let go and the draft stays as
 * it is. Otherwise they come back to the field under the key they went with when nothing was typed meanwhile (so Try
 * again is the same key), and ahead of anything that was.
 */
export function settle(kept: Kept, words: Draft, outcome: Outcome, typedNow: string): Settled {
  const after = afterSent(kept, words)
  if (outcome === 'sent' || outcome === 'erased') return { kept: after, draft: after.draft }
  const draft = typedNow.trim() ? draftOf(restoredDraft(words.text, typedNow)) : words
  return { kept: { ...after, draft }, draft }
}
