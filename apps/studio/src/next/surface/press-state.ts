// What a press goes through on the card where it was pressed (contract 04 section 3): sending, then what happened in
// words, or the refusal in words. A pure reducer, so a node test holds the whole machine.
import type { ActionName } from './actions.ts'

export type PressState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'sending'; readonly action: ActionName; readonly by: string | null }
  | { readonly phase: 'done'; readonly action: ActionName; readonly words: string }
  | { readonly phase: 'refused'; readonly action: ActionName; readonly words: string }

export type PressEvent =
  /** A pill (or a plain button) asked for `action`; `by` names the pill, so only that one shows busy. */
  | { readonly type: 'press'; readonly action: ActionName; readonly by: string | null }
  | { readonly type: 'succeeded'; readonly words: string }
  | { readonly type: 'refused'; readonly words: string }

export const IDLE: PressState = { phase: 'idle' }

/**
 * A press is taken from rest, from a result and from a refusal (that is the retry); while one is sending, a second is
 * not taken, so a double press never sends twice. An answer with nothing sending is not a state either.
 */
export function pressReducer(state: PressState, event: PressEvent): PressState {
  if (event.type === 'press')
    return state.phase === 'sending' ? state : { phase: 'sending', action: event.action, by: event.by }
  if (state.phase !== 'sending') return state
  return event.type === 'succeeded'
    ? { phase: 'done', action: state.action, words: event.words }
    : { phase: 'refused', action: state.action, words: event.words }
}

export const isSending = (state: PressState): boolean => state.phase === 'sending'

/** The pill that was pressed shows busy; the others wait, disabled, until the answer. */
export const pillIsBusy = (state: PressState, pill: string): boolean => state.phase === 'sending' && state.by === pill
export const pillIsDisabled = (state: PressState): boolean => state.phase === 'sending'
