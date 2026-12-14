import { useId, useLayoutEffect, useRef } from 'react'
import { type LiveResourceScope, eligibleLiveSelection, sameLiveSelection } from '../../api/creative-flow-live.ts'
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
  held: Held<MessageAsk> | null
}

type LiveButton = { ready: boolean; label: string; note: string | null; sendsDraft: boolean; go: () => void }

function liveIntent(context: AskContext, selection: ReturnType<typeof eligibleLiveSelection>): MessageAsk | null {
  const { available, held, draft } = context
  if (!available || !selection) return null
  if (held) {
    const original = held.ask.liveSelection
    return !held.sending && original && sameLiveSelection(selection, original) ? held.ask : null
  }
  const text = draft.trim()
  return text === '' ? null : { text, askSophia: true, liveSelection: selection }
}

export function useLiveAskAction(
  scope: LiveResourceScope,
  context: AskContext,
  send: (ask: MessageAsk, fromDraft: boolean) => Promise<boolean>,
): LiveButton | null {
  const read = useLiveWorkSelection(scope)
  const { held, available } = context
  const original = Boolean(held?.ask.liveSelection)
  const view = LIVE_WORK_ASK && read.isSuccess && !read.isFetching ? read.data : null
  if (!original && (!available || !view || held)) return null
  const selection = view ? eligibleLiveSelection(view) : null
  const intent = liveIntent(context, selection)
  return {
    ready: intent !== null,
    label: liveLabel(original, held),
    note: buttonNotice(context, { selection, original, intent }),
    sendsDraft: !original && selection !== null,
    go: () => {
      if (intent) void send(intent, true)
    },
  }
}

function liveLabel(original: boolean, held: AskContext['held']): string {
  if (!original) return 'Ask Sophia with OpenAI'
  return held?.sending ? 'Sending live Ask…' : 'Retry live OpenAI Ask'
}

function buttonNotice(
  { held }: AskContext,
  {
    selection,
    original,
    intent,
  }: {
    selection: ReturnType<typeof eligibleLiveSelection>
    original: boolean
    intent: MessageAsk | null
  },
) {
  if (original && !intent && !held?.sending)
    return 'The original live binding couldn’t be verified. Your draft is still here.'
  if (!original && !selection) return 'Connect an eligible live OpenAI binding in Resources.'
  return null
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
