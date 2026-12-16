import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import type { LocalWorkResearchStart } from '@sophia/contracts'
import { ApiError } from '../../api/client.ts'
import type { MessageSent } from '../../api/conversations.ts'
import { type Resumed, useAdmission } from '../../api/useAdmission.ts'
import { FundedResearchRecoveryUnavailable, startWorkResearch } from '../../api/work-research.ts'
import { pilotConversation, usePilot } from '../../app/creative-flow-pilot.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { type HeldAt, clearExactHeld, readHeld, retainExactHeld } from '../../app/held-in-tab.ts'
import { stillSignedIn } from '../../app/signed-in.ts'
import { LISTS, messagesKey } from './conversation-list.ts'
import { contextQuery } from './decide.ts'

const env = (import.meta as { env?: Record<string, unknown> }).env
export const LOCAL_WORK_RESEARCH = env?.['VITE_SOPHIA_LOCAL_CREATIVE_FLOW'] === 'finch-v1'

interface Props {
  projectId: string
  conversationId: string
  identity: Identity
  me: string
  draft: string
  available: boolean
  funded: boolean
  mayStart: () => boolean
  gone: () => boolean
  onClearIf: (text: string) => void
  onSent: (sent: MessageSent) => void
}

function retained(at: HeldAt): Resumed<LocalWorkResearchStart> | null {
  const kept = readHeld(at)
  if (!kept || typeof kept !== 'object' || !('key' in kept) || !('args' in kept)) return null
  const { args, key } = kept
  if (typeof key !== 'string' || !args || typeof args !== 'object') return null
  if (!('question' in args) || typeof args.question !== 'string') return null
  if (!('briefDecisionId' in args) || typeof args.briefDecisionId !== 'string') return null
  return { key, args: { question: args.question, briefDecisionId: args.briefDecisionId } }
}

function clearWhenKnown(at: HeldAt, intent: Resumed<LocalWorkResearchStart>, err: unknown): never {
  if (err instanceof ApiError && err.retry !== 'same_admission_key') clearExactHeld(at, intent)
  throw err
}

function useResearch({ projectId, identity, conversationId, me, funded }: Props) {
  const at: HeldAt = {
    account: accountOf(identity),
    part: 'talk',
    project: projectId,
    path: [funded ? 'qualified-work-research-v1' : 'finch-research-v1', conversationId],
  }
  const scope = { projectId, conversationId, me, funded, token: identity.token }
  const [unkept, setUnkept] = useState(false)
  // Submit stores a new key before sending. Recovery already has its key, including after reload.
  const freshKey = useRef<string | null>(null)
  const pilot = usePilot()
  const admission = useAdmission(
    async (key, args: LocalWorkResearchStart) => {
      const intent = { key, args }
      const recovery = freshKey.current !== key
      freshKey.current = null
      const lease = funded ? pilot?.capture() : null
      const mayUse = () =>
        pilotConversation(lease?.grant, projectId, me, conversationId) &&
        lease?.valid() === true &&
        stillSignedIn(at.account)
      if (funded && !mayUse()) {
        pilot?.recheck()
        const error = new ApiError(
          403,
          'forbidden',
          'Research is unavailable here.',
          recovery ? 'same_admission_key' : 'never',
        )
        clearWhenKnown(at, intent, error)
      }
      const result = await startWorkResearch(scope, key, args, {
        recovery,
        ...(funded && { mayRenew: mayUse }),
      }).catch((err: unknown) => {
        if (err instanceof FundedResearchRecoveryUnavailable) pilot?.recheck()
        clearWhenKnown(at, intent, err)
      })
      clearExactHeld(at, intent)
      return result
    },
    retained(at),
    (intent) => {
      const kept = retainExactHeld(at, intent) === 'retained'
      if (kept) freshKey.current = intent.key
      setUnkept(!kept)
      return kept
    },
  )
  return { ...admission, unkept }
}

function useResearchIntent({ projectId, identity, draft }: Props) {
  const brief = useQuery(contextQuery(projectId, identity))
  const question = draft.trim()
  const briefDecisionId = brief.data?.mission?.decisionId
  const current = brief.isSuccess && !brief.isFetching && briefDecisionId
  const intent: LocalWorkResearchStart | null =
    current && question && Array.from(question).length <= 2000 ? { question, briefDecisionId: current } : null
  return { brief, intent }
}

export function WorkResearch(props: Props) {
  const client = useQueryClient()
  const { intent, brief } = useResearchIntent(props)
  const admission = useResearch(props)
  const sending = useRef(false)
  const { state } = admission
  const unknown = state.status === 'unknown'
  const busy = state.status === 'sending'
  const canSend = props.available && (unknown || intent !== null)
  const start = async () => {
    const account = accountOf(props.identity)
    if (!canSend || !props.mayStart() || sending.current || !stillSignedIn(account)) return
    sending.current = true
    try {
      const result = unknown ? await admission.retry() : intent && (await admission.submit(intent))
      if (!result || props.gone() || !stillSignedIn(account)) return
      props.onClearIf(result.message.text ?? '')
      props.onSent({ message: result.message, reply: null, sophia: 'not_asked' })
      void client.invalidateQueries({ queryKey: messagesKey(props.conversationId, account) })
      void client.invalidateQueries({ queryKey: LISTS })
    } finally {
      sending.current = false
    }
  }
  return (
    <div className="conv-compose-tools">
      <button type="button" className="text-button" disabled={!canSend || busy} onClick={() => void start()}>
        {researchButton(busy, unknown, props.funded)}
      </button>
      {props.funded && state.status === 'idle' && <FundedBriefStatus brief={brief} />}
      <ResearchStatus admission={admission} projectId={props.projectId} funded={props.funded} />
    </div>
  )
}

function researchButton(busy: boolean, unknown: boolean, funded: boolean) {
  if (busy) return 'Starting research…'
  if (unknown) return 'Retry original research request'
  return funded ? 'Start funded research' : 'Start research'
}

function FundedBriefStatus({ brief }: { brief: ReturnType<typeof useResearchIntent>['brief'] }) {
  if (brief.isFetching) return <span role="status">Checking the accepted Brief…</span>
  if (brief.isError)
    return (
      <>
        <span role="status">The accepted Brief couldn’t be read.</span>
        <button type="button" className="text-button" onClick={() => void brief.refetch()}>
          Check Brief again
        </button>
      </>
    )
  if (!brief.data?.mission) return <span role="status">Funded research needs an accepted Brief.</span>
  return null
}

function ResearchStatus({
  admission,
  projectId,
  funded,
}: {
  admission: ReturnType<typeof useResearch>
  projectId: string
  funded: boolean
}) {
  const { state, unkept } = admission
  return (
    <>
      {state.status === 'done' && (
        <span role="status">
          <a href={`/p/${projectId}/work#task-${state.result.task.taskId}`}>Open research task</a>
        </span>
      )}
      {state.status === 'unknown' && (
        <span role="status">Research wasn’t confirmed. Retrying uses the original question and Brief.</span>
      )}
      {unkept && <span role="alert">This tab couldn’t hold the research request. Reopen this Work conversation.</span>}
      {state.status === 'rejected' && (
        <span role="alert">
          {funded && state.error.status === 404 ? 'Funded research is unavailable here.' : state.error.message}
        </span>
      )}
    </>
  )
}
