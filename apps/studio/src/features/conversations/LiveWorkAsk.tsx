import { useId, useLayoutEffect, useRef, useState } from 'react'
import {
  type LiveResourceScope,
  type LiveSelection,
  eligibleLiveSelection,
  prepareLiveAsk,
} from '../../api/creative-flow-live.ts'
import type { MessageAsk } from '../../api/conversations.ts'
import { pilotConversation, usePilot } from '../../app/creative-flow-pilot.ts'
import { useMounted } from '../../app/useMounted.ts'
import { useLiveWorkSelection } from '../resources/useLiveWorkSelection.ts'
import type { Held } from './held-write.ts'

/** In-flight preflights stop at the departing conversation. An unanswered POST still keeps its original key. */
function useLiveAskAbort(scope: LiveResourceScope, conversationId: string, canSend: boolean) {
  const active = useRef<AbortController | null>(null)
  useLayoutEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [scope.projectId, scope.subject, scope.token, conversationId, canSend],
  )
  return () => {
    const controller = new AbortController()
    active.current = controller
    return controller
  }
}

/** This check is transient. Only a prepared POST is allowed into the held-write store. */
export function usePrepareLiveAsk(scope: LiveResourceScope, conversationId: string, canSend: boolean) {
  const pilot = usePilot()
  const abortOnDeparture = useLiveAskAbort(scope, conversationId, canSend)
  const mounted = useMounted()
  const [checking, setChecking] = useState(false)
  const prepare = async (text: string, selection: LiveSelection, held: boolean) => {
    const lease = pilot?.capture()
    if (!canSend || !lease || !pilotConversation(lease.grant, scope.projectId, scope.subject, conversationId))
      return undefined
    const controller = abortOnDeparture()
    const { signal } = controller
    const valid = () => !signal.aborted && lease.valid()
    const stop = lease.watch(() => controller.abort())
    setChecking(true)
    try {
      const dispatch = await prepareLiveAsk(scope, conversationId, {
        text,
        selection,
        held,
        signal,
        mayDispatch: valid,
      })
      return { valid, dispatch }
    } finally {
      stop()
      if (mounted.current) setChecking(false)
    }
  }
  return { checking, prepare }
}

interface AskContext {
  draft: string
  admitted: boolean
  mayRead: () => boolean
  available: boolean
  canRecover: boolean
  held: Held<MessageAsk> | null
}

type LiveButton = { ready: boolean; label: string; note: string | null; sendsDraft: boolean; go: () => void }

export function useLiveAskAction(
  scope: LiveResourceScope,
  context: AskContext,
  send: (ask: MessageAsk, fromDraft: boolean) => Promise<boolean>,
): LiveButton | null {
  const read = useLiveWorkSelection(scope, context.admitted, context.mayRead)
  if (!context.admitted) return null
  const { held, available, canRecover, draft } = context
  if (held?.ask.liveSelection) return heldLiveAsk(held, canRecover, send)

  if (!available || held || !read.isSuccess || read.isFetching) return null
  const selection = eligibleLiveSelection(read.data)
  const text = draft.trim()
  const ready = selection !== null && text !== ''
  return {
    ready,
    label: 'Ask Sophia with OpenAI',
    note: selection ? null : 'Connect an eligible live OpenAI binding in Resources.',
    sendsDraft: selection !== null,
    go: () => {
      if (ready) void send({ text, askSophia: true, liveSelection: selection }, true)
    },
  }
}

function heldLiveAsk(
  held: Held<MessageAsk>,
  canRecover: boolean,
  send: (ask: MessageAsk, fromDraft: boolean) => Promise<boolean>,
): LiveButton {
  // The signed endpoint checks the saved receipt before admitting against today's binding.
  const ready = canRecover && !held.sending
  return {
    ready,
    label: held.sending ? 'Sending live Ask…' : 'Retry live OpenAI Ask',
    note: null,
    sendsDraft: false,
    go: () => {
      if (ready) void send(held.ask, true)
    },
  }
}

export function LiveWorkAskControl({ action }: { action: LiveButton | null }) {
  const description = useId()
  if (!action) return null
  return (
    <div className="conv-destination">
      <button
        type="button"
        className="pill"
        disabled={!action.ready}
        aria-describedby={action.sendsDraft ? description : undefined}
        onClick={action.go}
      >
        {action.label}
      </button>
      {action.sendsDraft && (
        <span id={description}>Sends your current draft through the connected OpenAI binding.</span>
      )}
      {action.note && (
        <p className="conv-destination-note" role="status">
          {action.note}
        </p>
      )}
    </div>
  )
}
