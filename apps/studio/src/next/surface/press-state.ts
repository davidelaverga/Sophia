// What a press goes through on the card where it was pressed (contract 04 section 3): sending, then what happened in
// words, or the refusal in words. A pure reducer, so a node test holds the whole machine.
import type { ActionName } from './actions.ts'

export type PressState =
  | { readonly phase: 'idle' }
  | { readonly phase: 'sending'; readonly action: ActionName; readonly by: string | null }
  /** `leaves`: the press settled what the card was for, so the card says so and then goes. */
  | {
      readonly phase: 'done'
      readonly action: ActionName
      readonly by: string | null
      readonly words: string
      readonly leaves: boolean
    }
  /** `again`: the same press may be made again (an unknown outcome, a service that asks to retry). */
  | {
      readonly phase: 'refused'
      readonly action: ActionName
      readonly by: string | null
      readonly words: string
      readonly again: boolean
    }

export type PressEvent =
  /** A pill (or a plain button) asked for `action`; `by` names the pill, so only that one shows busy. */
  | { readonly type: 'press'; readonly action: ActionName; readonly by: string | null }
  | { readonly type: 'succeeded'; readonly words: string; readonly leaves?: boolean }
  | { readonly type: 'refused'; readonly words: string; readonly again?: boolean }

export const IDLE: PressState = { phase: 'idle' }

/**
 * A press is taken from rest, from a result and from a refusal (that is the retry); while one is sending, a second is
 * not taken, so a double press never sends twice. An answer with nothing sending is not a state either.
 */
export function pressReducer(state: PressState, event: PressEvent): PressState {
  if (event.type === 'press')
    return state.phase === 'sending' ? state : { phase: 'sending', action: event.action, by: event.by }
  if (state.phase !== 'sending') return state
  const { action, by } = state
  return event.type === 'succeeded'
    ? { phase: 'done', action, by, words: event.words, leaves: event.leaves === true }
    : { phase: 'refused', action, by, words: event.words, again: event.again === true }
}

export const isSending = (state: PressState): boolean => state.phase === 'sending'

/** The pill that was pressed shows busy; the others wait, disabled, until the answer. */
export const pillIsBusy = (state: PressState, pill: string): boolean => state.phase === 'sending' && state.by === pill
export const pillIsDisabled = (state: PressState): boolean => state.phase === 'sending'
/** The pill whose press may be made again says so in place of its label: the retry is where the press was. */
export const pillRetries = (state: PressState, pill: string): boolean =>
  state.phase === 'refused' && state.again && state.by === pill
/** A card whose press settled it: every pill waits while it says so and goes. */
export const isLeaving = (state: PressState): boolean => state.phase === 'done' && state.leaves
