import { useId, useLayoutEffect, useRef } from 'react'
import { type LiveResourceScope, eligibleLiveSelection } from '../../api/creative-flow-live.ts'
import type { MessageAsk } from '../../api/conversations.ts'
import { LIVE_WORK_ASK } from '../../app/native-resources.ts'
import { useLiveWorkSelection } from '../resources/useLiveWorkSelection.ts'
import type { Held } from './held-write.ts'

/** In-flight preflights stop at the departing conversation. An unanswered POST still keeps its original key. */
export function useLiveAskAbort(scope: LiveResourceScope, conversationId: string) {
  const active = useRef<AbortController | null>(null)
  useLayoutEffect(
    () => () => {
      active.current?.abort()
      active.current = null
    },
    [scope.projectId, scope.subject, conversationId],
  )
  return () => {
    const controller = new AbortController()
    active.current = controller
    return controller.signal
  }
}

interface AskContext {
  draft: string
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
  const read = useLiveWorkSelection(scope)
  const { held, available, canRecover, draft } = context
  if (held?.ask.liveSelection) return heldLiveAsk(held, canRecover, send)

  if (!LIVE_WORK_ASK || !available || held || !read.isSuccess || read.isFetching) return null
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
  const ready = LIVE_WORK_ASK && canRecover && !held.sending
  return {
    ready,
    label: held.sending ? 'Sending live Ask…' : 'Retry live OpenAI Ask',
    note: LIVE_WORK_ASK ? null : 'Live Work is unavailable here. Your draft is still here.',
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
