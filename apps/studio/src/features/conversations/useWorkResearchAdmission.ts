import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import type { LocalWorkResearchStart } from '@sophia/contracts'
import { ApiError } from '../../api/client.ts'
import type { Resumed } from '../../api/useAdmission.ts'
import { pilotUuid } from '../../api/creative-flow-pilot.ts'
import {
  FundedResearchRecoveryUnavailable,
  readWorkResearchReceipt,
  startWorkResearch,
} from '../../api/work-research.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { pilotConversation, usePilot } from '../../app/creative-flow-pilot.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { type HeldAt, clearExactHeld, heldKey, keepHeld, readHeld, retainExactHeld } from '../../app/held-in-tab.ts'
import { ONE_USE_WORK_RESEARCH } from '../../app/native-resources.ts'
import { stillSignedIn } from '../../app/signed-in.ts'

interface Scope {
  projectId: string
  conversationId: string
  identity: Identity
  me: string
  funded: boolean
}

type ResearchIntent = Resumed<LocalWorkResearchStart>

type ResearchState =
  | { status: 'idle' | 'unkept' | 'not-sent' }
  | { status: 'sending' }
  | { status: 'checking' }
  | { status: 'unknown'; intent: ResearchIntent; unkept?: true; checked?: true }
  | { status: 'done'; taskId: string }
  | { status: 'rejected'; error: ApiError }

const IDLE = { status: 'idle' } as const

function retained(kept: unknown): ResearchIntent | null {
  if (!kept || typeof kept !== 'object' || !('key' in kept) || !('args' in kept)) return null
  const { args, key } = kept
  if (typeof key !== 'string' || !args || typeof args !== 'object') return null
  if (!('question' in args) || typeof args.question !== 'string') return null
  if (!('briefDecisionId' in args) || typeof args.briefDecisionId !== 'string') return null
  return { key, args: { question: args.question, briefDecisionId: args.briefDecisionId } }
}

function resume(at: HeldAt, oneUse: boolean): ResearchState {
  const kept = readHeld(at)
  const intent = retained(kept)
  if (!intent) return IDLE
  if (oneUse && kept && typeof kept === 'object' && 'taskId' in kept && pilotUuid(kept.taskId))
    return { status: 'done', taskId: kept.taskId }
  return { status: 'unknown', intent }
}

const holds = (at: HeldAt, intent: ResearchIntent) => JSON.stringify(readHeld(at)) === JSON.stringify(intent)

function claim(
  at: HeldAt,
  state: ResearchState,
  args: LocalWorkResearchStart | null,
  oneUse: boolean,
  setState: (state: ResearchState) => void,
) {
  if (state.status === 'unknown') {
    const { intent } = state
    if (holds(at, intent)) return { intent, recovery: true }
    setState({ ...state, unkept: true })
    return undefined
  }
  if (!args) return undefined

  const intent = { key: crypto.randomUUID(), args }
  const kept = retainExactHeld(at, intent)
  if (kept === 'retained') return { intent, recovery: false }
  if (oneUse && kept === 'unavailable') {
    setState({ status: 'not-sent' })
    return undefined
  }
  const earlier = kept === 'occupied' ? resume(at, oneUse) : IDLE
  setState(earlier.status === 'idle' ? { status: 'unkept' } : earlier)
  return undefined
}

function settleFailure(at: HeldAt, intent: ResearchIntent, error: unknown): ResearchState {
  if (!(error instanceof ApiError) || error.retry === 'same_admission_key') return { status: 'unknown', intent }
  clearExactHeld(at, intent)
  return { status: 'rejected', error }
}

interface ResearchTab {
  at: HeldAt
  current: () => ResearchState | undefined
  setState: (next: ResearchState) => ResearchState | undefined
}

type RequestScope = Parameters<typeof startWorkResearch>[0]

function begin(tab: ResearchTab, status: 'sending' | 'checking') {
  const pending = tab.setState({ status })
  return () => tab.current() === pending && stillSignedIn(tab.at.account)
}

function confirm(tab: ResearchTab, intent: ResearchIntent, taskId: string, oneUse: boolean) {
  if (!oneUse) clearExactHeld(tab.at, intent)
  else if (holds(tab.at, intent)) keepHeld(tab.at, { ...intent, taskId })
  tab.setState({ status: 'done', taskId })
}

async function dispatchResearch(
  tab: ResearchTab,
  scope: RequestScope,
  { intent, recovery }: NonNullable<ReturnType<typeof claim>>,
  oneUse: boolean,
  recheck: () => void,
) {
  const ownsAttempt = begin(tab, 'sending')
  try {
    const result = await startWorkResearch(scope, intent.key, intent.args, { recovery })
    if (!ownsAttempt()) return undefined
    confirm(tab, intent, result.task.taskId, oneUse)
    return result
  } catch (error: unknown) {
    if (!ownsAttempt()) return undefined
    if (error instanceof FundedResearchRecoveryUnavailable) recheck()
    tab.setState(oneUse ? { status: 'unknown', intent } : settleFailure(tab.at, intent, error))
    return undefined
  }
}

async function checkOriginal(
  tab: ResearchTab,
  { token, conversationId }: RequestScope,
  intent: ResearchIntent,
  mayRead: () => boolean,
) {
  const ownsRead = begin(tab, 'checking')
  const result = await readWorkResearchReceipt(token, conversationId, intent.args.briefDecisionId, intent.key).catch(
    () => null,
  )
  if (!ownsRead()) return
  if (result && mayRead() && holds(tab.at, intent)) confirm(tab, intent, result.taskId, true)
  else tab.setState({ status: 'unknown', intent, checked: true })
}

/** The account cache owns the request even when scope refresh temporarily hides its conversation controls. */
export function useWorkResearchAdmission({ projectId, conversationId, identity, me, funded }: Scope) {
  const client = useQueryClient()
  const pilot = usePilot()
  const oneUse = funded && ONE_USE_WORK_RESEARCH
  const at: HeldAt = {
    account: accountOf(identity),
    part: 'talk',
    project: projectId,
    path: [funded ? 'qualified-work-research-v1' : 'finch-research-v1', conversationId],
  }
  const queryKey = ['work-research-admission', heldKey(at)] as const
  const { data: state = IDLE } = useQuery<ResearchState>({
    queryKey,
    queryFn: skipToken,
    initialData: () => resume(at, oneUse),
    gcTime: Infinity,
  })
  const canStart = !oneUse || state.status === 'idle' || state.status === 'not-sent'
  const current = () => client.getQueryData<ResearchState>(queryKey)
  const setState = (next: ResearchState) => client.setQueryData<ResearchState>(queryKey, next)

  const tab = { at, current, setState }
  const scope = { projectId, conversationId, me, funded, token: identity.token }

  const capturePilotScope = () => {
    const lease = pilot?.capture()
    return () =>
      pilotConversation(lease?.grant, projectId, me, conversationId) &&
      lease?.valid() === true &&
      stillSignedIn(at.account)
  }

  const send = (args: LocalWorkResearchStart | null) => {
    // A render can lag behind settlement or a press from another view of this conversation.
    if (current() !== state || state.status === 'sending' || !stillSignedIn(at.account)) return undefined
    if (!canStart) return undefined
    const mayUse = funded ? capturePilotScope() : undefined
    if (mayUse?.() === false) {
      pilot?.recheck()
      return undefined
    }

    const attempt = claim(at, state, args, oneUse, setState)
    return attempt ? dispatchResearch(tab, scope, attempt, oneUse, () => pilot?.recheck()) : undefined
  }

  const check = async () => {
    if (!oneUse || current() !== state || state.status !== 'unknown' || !holds(at, state.intent)) return
    const mayRead = capturePilotScope()
    if (!mayRead()) {
      pilot?.recheck()
      return
    }
    await checkOriginal(tab, scope, state.intent, mayRead)
  }

  return { state, oneUse, canStart, send, check }
}
