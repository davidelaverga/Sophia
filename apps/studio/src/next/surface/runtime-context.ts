// What a card's components may ask of the card they sit in. It is the one place the press state reaches them: a pill
// reads whether it is sending, and a card reads the words of the result. No spec writes into it.
import { createContext, useContext } from 'react'
import { IDLE } from './press-state.ts'
import type { Evidence } from './components/card-view.ts'
import type { PressState } from './press-state.ts'

export interface CardRuntime {
  readonly state: PressState
  readonly source: Evidence
  /** A pill says which it is just before its press, so only that one shows busy. */
  readonly begin: (pill: string) => void
  /** A component of the card threw while rendering: the card falls back to its plain row. */
  readonly fail: (error: unknown) => void
  /** Closes an open focus view from inside it (Esc, the close button) when the spec bound no action to `close`. */
  readonly close: () => void
  /** Where the card stood on the screen when its larger view was asked for, so the view can come forward from there. */
  readonly origin: DOMRect | null
  /** The card arrived since the last read: it says so, until the next read. */
  readonly fresh: boolean
}

const NOTHING: CardRuntime = {
  state: IDLE,
  source: 'simulated',
  begin: () => undefined,
  fail: () => undefined,
  close: () => undefined,
  origin: null,
  fresh: false,
}

export const RuntimeContext = createContext<CardRuntime>(NOTHING)
export const useRuntime = (): CardRuntime => useContext(RuntimeContext)
