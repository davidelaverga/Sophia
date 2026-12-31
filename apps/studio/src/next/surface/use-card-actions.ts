// The press on one card, in React: the press state, and what happens when an action is asked for. The pure parts are
// press-state.ts (the machine) and perform.ts (the target and the handler); this joins them to a component.
import { useCallback, useMemo, useReducer, useRef } from 'react'
import { IDLE, pressReducer } from './press-state.ts'
import { isLocalAction, perform } from './perform.ts'
import type { ActionHandlers } from './perform.ts'
import type { ActionName } from './actions.ts'
import type { SurfaceCandidate } from './host-view.ts'

/** What the host does itself for openFocus, openApproval and closeFocus: null when done, words when it cannot. */
export type LocalRun = (action: ActionName) => string | null

export function useCardActions<C extends SurfaceCandidate>(
  candidateId: string,
  candidates: readonly C[],
  handlers: ActionHandlers<C>,
  local: LocalRun,
) {
  const [state, dispatch] = useReducer(pressReducer, IDLE)
  const pill = useRef<string | null>(null)
  const sending = useRef(false)
  const begin = useCallback((id: string) => {
    pill.current = id
  }, [])
  const run = useCallback(
    async (action: ActionName) => {
      // Closing a larger view is always answered, even while a press is still out: nobody is kept inside a dialog.
      if (sending.current && action !== 'closeFocus') return
      if (isLocalAction(action)) {
        const refusal = local(action)
        if (refusal === null) return
        dispatch({ type: 'press', action, by: null })
        dispatch({ type: 'refused', words: refusal })
        return
      }
      sending.current = true
      dispatch({ type: 'press', action, by: pill.current })
      pill.current = null
      const result = await perform({ action }, candidateId, candidates, handlers)
      sending.current = false
      dispatch(
        result.ok
          ? { type: 'succeeded', words: result.words, leaves: result.leaves === true }
          : { type: 'refused', words: result.words, again: result.again === true },
      )
    },
    [candidateId, candidates, handlers, local],
  )
  return useMemo(() => ({ state, begin, run }), [state, begin, run])
}
