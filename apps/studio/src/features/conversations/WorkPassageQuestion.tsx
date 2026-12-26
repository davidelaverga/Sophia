import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQueryClient } from '@tanstack/react-query'
import type { ConversationMessage } from '@sophia/contracts'
import { sendConversationMessage, type MessageAsk } from '../../api/conversations.ts'
import type { ApiError } from '../../api/client.ts'
import { simulatedWork } from '../../app/creative-flow-pilot.ts'
import { accountOf, tokenSubject } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { Sheet } from '../../app/Sheet.tsx'
import type { SelectedWorkPassage } from '../artifacts/PassageBar.tsx'
import { useHeldWrite, type Held } from './held-write.ts'
import { listKey, messagesKey, withMessage, type ReadPages } from './conversation-list.ts'
import { useSimulatedAskBinding } from './useSimulatedAskBinding.ts'
import { PassagePreview } from './WorkPassageDestination.tsx'

interface Props {
  projectId: string
  identity: Identity
  conversation: { id: string; title: string }
  passage: SelectedWorkPassage
  canSend: boolean
  held: Held<MessageAsk> | null
  onHeld: (next: Held<MessageAsk> | null) => void
  gone: () => boolean
  onClose: () => void
}

export function passageWriteFailure(error: ApiError): string {
  if (error.code === 'forbidden' || error.code === 'denied')
    return 'You no longer have permission to send this question.'
  if (error.code === 'source_changed')
    return 'The selected source changed. Open the report and select the passage again.'
  if (error.code === 'not_found' || error.code === 'source_unavailable')
    return 'The selected version or conversation is unavailable.'
  if (error.code === 'conflict' || error.status === 409)
    return 'This send conflicts with an earlier request. Check the conversation.'
  return error.status >= 500 ? 'Work is temporarily unavailable. Try again.' : 'The question couldn’t be sent.'
}

function usePassageAnswer(props: Props, question: string) {
  const { identity, projectId, conversation, held, onHeld } = props
  const simulated = simulatedWork(identity)
  const simulation = useSimulatedAskBinding(
    { projectId, token: identity.token, me: tokenSubject(identity.token) ?? '' },
    simulated,
  )
  const canSend = props.canSend && (held?.ask.simulationSelection ? simulated : simulation.available)
  const query = useQueryClient()
  const [recordedOnly, setRecordedOnly] = useState(false)
  const [refusal, setRefusal] = useState<string | null>(null)
  const started = useRef(false)
  const locked = useRef(false)
  const write = useHeldWrite(
    held,
    onHeld,
    (key, ask) => sendConversationMessage(identity.token, conversation.id, key, ask),
    { words: refusal, onWords: setRefusal, say: passageWriteFailure },
    true,
  )
  const otherHeld = held !== null && !started.current
  const send = async () => {
    if (locked.current || otherHeld || write.busy || recordedOnly || !canSend || !question.trim()) return
    locked.current = true
    started.current = true
    try {
      const result = await write.run({
        text: question.trim(),
        askSophia: false,
        addressingVersion: 1,
        mentions: [],
        replyToMessageId: null,
        knowledgePassage: props.passage.reference,
        ...(simulation.observed ? { simulationSelection: simulation.observed } : {}),
      })
      if (!result || props.gone()) return
      const account = accountOf(identity)
      const key = messagesKey(conversation.id, account)
      query.setQueryData<ReadPages<ConversationMessage>>(key, (pages) => withMessage(pages, result.message))
      void query.invalidateQueries({ queryKey: key })
      void query.invalidateQueries({ queryKey: listKey(projectId, account) })
      if (result.message.ask) props.onClose()
      else setRecordedOnly(true)
    } finally {
      locked.current = false
    }
  }
  return { write, otherHeld, recordedOnly, send, canSend }
}

export function WorkPassageQuestion(props: Props) {
  const [question, setQuestion] = useState('')
  const { write, otherHeld, recordedOnly, send, canSend } = usePassageAnswer(props, question)
  const retrying = !!write.unknown && !otherHeld
  const ready = canSend && !otherHeld && !write.busy && !recordedOnly && !!question.trim()
  return createPortal(
    <Sheet
      id="work-passage-question"
      title="Ask about this passage"
      onClose={props.onClose}
      returnTo={() => document.querySelector<HTMLElement>('.conv-open .conv-head h3')}
    >
      <PassagePreview passage={props.passage} />
      <p>
        To <strong>{props.conversation.title}</strong> · Visible to project members after sending
      </p>
      <label className="work-passage-field">
        Your question
        <textarea
          rows={4}
          maxLength={4000}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          readOnly={write.busy || !!write.unknown}
        />
      </label>
      <PassageSendStatus {...{ otherHeld, canSend, retrying, recordedOnly, refused: write.refused }} />
      <button type="button" className="pill primary" disabled={!ready} onClick={() => void send()}>
        {write.busy ? 'Sending…' : retrying ? 'Retry Send' : 'Send question'}
      </button>
    </Sheet>,
    document.body,
  )
}

function PassageSendStatus(props: {
  otherHeld: boolean
  canSend: boolean
  retrying: boolean
  recordedOnly: boolean
  refused: string | null
}) {
  if (props.refused) return <p role="alert">{props.refused}</p>
  if (props.recordedOnly) return <p role="status">The question was saved. No answer was accepted.</p>
  if (props.otherHeld) return <p role="status">Confirm the earlier Send in this conversation first.</p>
  if (!props.canSend) return <p role="status">Sending is unavailable in this conversation.</p>
  return props.retrying ? <p role="status">Send isn’t confirmed. Retrying checks the same question.</p> : null
}
