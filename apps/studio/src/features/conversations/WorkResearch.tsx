import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { LocalWorkResearchStart } from '@sophia/contracts'
import type { MessageSent } from '../../api/conversations.ts'
import { accountOf } from '../../app/auth-callback.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { stillSignedIn } from '../../app/signed-in.ts'
import { useProjectGo } from '../studio/project-go.tsx'
import { LISTS, messagesKey } from './conversation-list.ts'
import { contextQuery } from './decide.ts'
import { useWorkResearchAdmission } from './useWorkResearchAdmission.ts'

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
  const go = useProjectGo()
  const { intent, brief } = useResearchIntent(props)
  const { state, oneUse, canStart, send, check } = useWorkResearchAdmission(props)
  const { unknown, busy, showSubmit, canSend } = researchSubmit(state, canStart, props.available, intent !== null)
  const start = async () => {
    const account = accountOf(props.identity)
    if (!canSend || busy || !props.mayStart()) return
    const result = await send(intent)
    if (!result || props.gone() || !stillSignedIn(account)) return
    props.onClearIf(result.message.text ?? '')
    props.onSent({ message: result.message, reply: null, sophia: 'not_asked' })
    void client.invalidateQueries({ queryKey: messagesKey(props.conversationId, account) })
    void client.invalidateQueries({ queryKey: LISTS })
  }
  return (
    <div className="conv-compose-tools">
      {showSubmit && (
        <button type="button" className="text-button" disabled={!canSend || busy} onClick={() => void start()}>
          {researchButton(busy, unknown, props.funded)}
        </button>
      )}
      {props.funded && state.status === 'idle' && <FundedBriefStatus brief={brief} />}
      {props.funded && state.status === 'idle' && go && (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            if (!props.gone() && props.mayStart() && stillSignedIn(accountOf(props.identity))) {
              go({ view: 'studio', brief: true })
            }
          }}
        >
          Open Brief
        </button>
      )}
      <ResearchStatus state={state} projectId={props.projectId} funded={props.funded} oneUse={oneUse} check={check} />
    </div>
  )
}

function researchSubmit(
  state: ReturnType<typeof useWorkResearchAdmission>['state'],
  canStart: boolean,
  available: boolean,
  hasIntent: boolean,
) {
  const unknown = state.status === 'unknown'
  const busy = state.status === 'sending'
  const showSubmit = canStart || busy
  const canSend = showSubmit && available && (unknown ? !state.unkept : hasIntent)
  return { unknown, busy, showSubmit, canSend }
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
  state,
  projectId,
  funded,
  oneUse,
  check,
}: {
  state: ReturnType<typeof useWorkResearchAdmission>['state']
  projectId: string
  funded: boolean
  oneUse: boolean
  check: () => Promise<void>
}) {
  if (oneUse && (state.status === 'unknown' || state.status === 'checking'))
    return (
      <OneUseResearchReadback
        checking={state.status === 'checking'}
        checked={'checked' in state}
        projectId={projectId}
        check={check}
      />
    )
  const notice = researchHoldNotice(state)
  return (
    <>
      {state.status === 'done' && (
        <span role="status">
          <a href={`/p/${projectId}/work#task-${state.taskId}`}>Open research task</a>
        </span>
      )}
      {state.status === 'unknown' && (
        <span role="status">Research wasn’t confirmed. Retrying uses the original question and Brief.</span>
      )}
      {notice && <span role="alert">{notice}</span>}
      {state.status === 'rejected' && (
        <span role="alert">
          {funded && state.error.status === 404 ? 'Funded research is unavailable here.' : state.error.message}
        </span>
      )}
    </>
  )
}

function researchHoldNotice(state: ReturnType<typeof useWorkResearchAdmission>['state']) {
  if (state.status === 'not-sent')
    return 'Research wasn’t sent because this tab couldn’t save the request. You can try again.'
  if (state.status === 'unkept' || (state.status === 'unknown' && state.unkept))
    return 'This tab couldn’t hold the research request. Reopen this Work conversation.'
  return null
}

function OneUseResearchReadback({
  checking,
  checked,
  projectId,
  check,
}: {
  checking: boolean
  checked: boolean
  projectId: string
  check: () => Promise<void>
}) {
  const message = checked
    ? 'The original Research request couldn’t be confirmed. Review Work and Tasks.'
    : 'Research wasn’t confirmed. Check the original request or review Work and Tasks.'
  return (
    <div>
      <span role="status">{checking ? 'Checking the original Research request…' : message}</span>{' '}
      <button type="button" className="text-button" disabled={checking} onClick={() => void check()}>
        Check original request
      </button>{' '}
      <a href={`/p/${projectId}/work`}>Open Tasks</a>
    </div>
  )
}
