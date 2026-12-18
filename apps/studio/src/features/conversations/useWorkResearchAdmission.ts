import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'
import type { LocalWorkResearchStart } from '@sophia/contracts'
import { ApiError } from '../../api/client.ts'
import type { Resumed } from '../../api/useAdmission.ts'
import { FundedResearchRecoveryUnavailable, startWorkResearch } from '../../api/work-research.ts'
import { accountOf } from '../../app/auth-callback.ts'
import { pilotConversation, usePilot } from '../../app/creative-flow-pilot.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { type HeldAt, clearExactHeld, heldKey, readHeld, retainExactHeld } from '../../app/held-in-tab.ts'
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
  | { status: 'idle' | 'unkept' }
  | { status: 'sending' }
  | { status: 'unknown'; intent: ResearchIntent; unkept?: true }
  | { status: 'done'; taskId: string }
  | { status: 'rejected'; error: ApiError }

const IDLE = { status: 'idle' } as const

function retained(at: HeldAt): ResearchIntent | null {
  const kept = readHeld(at)
  if (!kept || typeof kept !== 'object' || !('key' in kept) || !('args' in kept)) return null
  const { args, key } = kept
  if (typeof key !== 'string' || !args || typeof args !== 'object') return null
  if (!('question' in args) || typeof args.question !== 'string') return null
  if (!('briefDecisionId' in args) || typeof args.briefDecisionId !== 'string') return null
  return { key, args: { question: args.question, briefDecisionId: args.briefDecisionId } }
}

function resume(at: HeldAt): ResearchState {
  const intent = retained(at)
  return intent ? { status: 'unknown', intent } : IDLE
}

function claim(
  at: HeldAt,
  state: ResearchState,
  args: LocalWorkResearchStart | null,
  setState: (state: ResearchState) => void,
) {
  if (state.status === 'unknown') {
    const { intent } = state
    if (JSON.stringify(readHeld(at)) === JSON.stringify(intent)) return { intent, recovery: true }
    setState({ ...state, unkept: true })
    return undefined
  }
  if (!args) return undefined

  const intent = { key: crypto.randomUUID(), args }
  const kept = retainExactHeld(at, intent)
  if (kept === 'retained') return { intent, recovery: false }
  const earlier = kept === 'occupied' ? retained(at) : null
  setState(earlier ? { status: 'unknown', intent: earlier } : { status: 'unkept' })
  return undefined
}

function settleFailure(at: HeldAt, intent: ResearchIntent, error: unknown): ResearchState {
  if (!(error instanceof ApiError) || error.retry === 'same_admission_key') return { status: 'unknown', intent }
  clearExactHeld(at, intent)
  return { status: 'rejected', error }
}

/** The account cache owns the request even when scope refresh temporarily hides its conversation controls. */
export function useWorkResearchAdmission({ projectId, conversationId, identity, me, funded }: Scope) {
  const client = useQueryClient()
  const pilot = usePilot()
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
    initialData: () => resume(at),
    gcTime: Infinity,
  })
  const current = () => client.getQueryData<ResearchState>(queryKey)
  const setState = (next: ResearchState) => client.setQueryData<ResearchState>(queryKey, next)

  const dispatch = async (
    { intent, recovery }: NonNullable<ReturnType<typeof claim>>,
    mayRenew: (() => boolean) | undefined,
  ) => {
    const pending = setState({ status: 'sending' })
    const ownsAttempt = () => current() === pending && stillSignedIn(at.account)
    const scope = { projectId, conversationId, me, funded, token: identity.token }
    try {
      const result = await startWorkResearch(scope, intent.key, intent.args, {
        recovery,
        ...(mayRenew && { mayRenew }),
      })
      if (!ownsAttempt()) return undefined
      clearExactHeld(at, intent)
      setState({ status: 'done', taskId: result.task.taskId })
      return result
    } catch (error: unknown) {
      if (!ownsAttempt()) return undefined
      if (error instanceof FundedResearchRecoveryUnavailable) pilot?.recheck()
      setState(settleFailure(at, intent, error))
      return undefined
    }
  }

  const send = (args: LocalWorkResearchStart | null) => {
    // A render can lag behind settlement or a press from another view of this conversation.
    if (current() !== state || state.status === 'sending' || !stillSignedIn(at.account)) return undefined
    const lease = funded ? pilot?.capture() : null
    const mayUse = () =>
      pilotConversation(lease?.grant, projectId, me, conversationId) &&
      lease?.valid() === true &&
      stillSignedIn(at.account)
    if (funded && !mayUse()) {
      pilot?.recheck()
      return undefined
    }

    const attempt = claim(at, state, args, setState)
    return attempt ? dispatch(attempt, funded ? mayUse : undefined) : undefined
  }

  return { state, send }
}
