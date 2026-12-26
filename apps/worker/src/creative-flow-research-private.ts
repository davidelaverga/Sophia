// Explicit composition for one isolated installed Research sender. The ordinary worker never loads it.
import type pg from 'pg'
import { finchPilotResponses } from './creative-flow-finch-pilot-responses.ts'
import { preparePrivateResearchOpenAITransport } from './creative-flow-openai-private.ts'
import { requireSettledResearchTurn } from './creative-flow-research-ledger.ts'
import type {
  ResearchClaimRequest,
  ResearchRequestEvidence,
  ResearchVaultLocator,
} from './creative-flow-research-ledger.ts'
import { bindResearchRequest } from './creative-flow-research-metering.ts'
import type { OrderResearchRequest } from './creative-flow-research-readiness.ts'
import {
  createCreativeFlowResearchAccess,
  matchesFinchPilotResearchBody,
  type CreativeFlowResearchPolicy,
} from './creative-flow-research-sender.ts'

type ResearchAccess = ReturnType<typeof createCreativeFlowResearchAccess>['access']
type MeteredOutcome = { readonly providerRequestId: string }
type QuotedCall = { readonly body: string; readonly inputBound: number; readonly amountUsd: number }

export interface PrivateResearchPolicy extends CreativeFlowResearchPolicy {
  readonly nativeResourceId: string
}

interface RuntimeSender<Prepared extends QuotedCall, Options, Meter, Outcome extends MeteredOutcome> {
  prepare(options: Options, meter: Meter): Prepared
  send(
    prepared: Prepared,
    claim: ResearchClaimRequest,
    signal: AbortSignal,
    current: () => boolean,
    meter: Meter,
  ): Promise<Outcome>
}

interface PrivateResearchLease {
  readonly id: string
  readonly runtimeUnitId: string
  readonly vaultSource: string
  readonly expiresAt: string
  readonly policy: PrivateResearchPolicy
  readonly stop: AbortSignal
}

interface VaultRequest extends ResearchVaultLocator {
  readonly leaseId: string
  readonly runtimeUnitId: string
  readonly expiresAt: string
}

interface PrivateResearchVault {
  readonly name: string
  read(
    request: VaultRequest,
    signal: AbortSignal,
  ): Promise<
    | (ResearchVaultLocator & { readonly leaseId: string; readonly sourceName: string; readonly credential: string })
    | null
  >
}

export interface PrivateResearchSession {
  readonly lease: PrivateResearchLease
  readonly privateSender: pg.Pool
  readonly order?: OrderResearchRequest
  readonly vault: PrivateResearchVault
  readonly promotionalCutoff: string
}

export interface PrivateResearchOperation {
  readonly attemptId: string
  readonly taskId: string
  readonly maxCalls: number
}

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

function bindLease({ lease, vault }: PrivateResearchSession) {
  const cutoff = Date.parse(lease.expiresAt)
  if (
    !uuid.test(lease.id) ||
    !uuid.test(lease.policy.nativeResourceId) ||
    !/^[\w.-]{1,160}$/.test(lease.runtimeUnitId) ||
    !/^[a-z][a-z0-9._-]{0,62}$/.test(lease.vaultSource) ||
    lease.vaultSource !== vault.name ||
    !(lease.stop instanceof AbortSignal) ||
    lease.stop.aborted ||
    !(cutoff > Date.now())
  ) {
    throw new Error('Private Research lease unavailable')
  }
  return Object.freeze({
    ...lease,
    cutoff,
    policy: Object.freeze({
      ...lease.policy,
      approval: Object.freeze({ ...lease.policy.approval }),
      prices: Object.freeze({ ...lease.policy.prices }),
    }),
  })
}

function readVault(lease: ReturnType<typeof bindLease>, vault: PrivateResearchVault) {
  return async (locator: ResearchVaultLocator, signal: AbortSignal) => {
    signal.throwIfAborted()
    const value = await vault.read(
      Object.freeze({
        ...locator,
        leaseId: lease.id,
        runtimeUnitId: lease.runtimeUnitId,
        expiresAt: lease.expiresAt,
      }),
      signal,
    )
    if (value?.leaseId !== lease.id || value.sourceName !== lease.vaultSource) {
      throw new Error('Private Research vault lease unavailable')
    }
    return value
  }
}

function privateAccess(session: PrivateResearchSession, lease: ReturnType<typeof bindLease>, taskId?: string) {
  return createCreativeFlowResearchAccess({
    privateSender: session.privateSender,
    policy: lease.policy,
    ...(session.order && { order: session.order }),
    ...(taskId === undefined ? {} : { taskId }),
    resolveQualifiedVault: readVault(lease, session.vault),
    openTransport: preparePrivateResearchOpenAITransport(lease, session.promotionalCutoff),
  })
}

function qualifiedOperation(operation: PrivateResearchOperation | undefined, bound: number) {
  if (!operation) return undefined
  const target = Object.freeze({ ...operation })
  if (
    !uuid.test(target.attemptId) ||
    !uuid.test(target.taskId) ||
    !Number.isInteger(target.maxCalls) ||
    target.maxCalls < 1 ||
    target.maxCalls > 16 ||
    target.maxCalls * bound > 150_000_000
  )
    throw new Error('Invalid private Research operation')
  return target
}

class ResearchTurns<Prepared extends QuotedCall> {
  private remaining: number
  private sending = false
  private previous: string | undefined
  private prepared: { value: Prepared; evidence: ResearchRequestEvidence } | undefined

  constructor(maxCalls: number) {
    this.remaining = maxCalls
  }

  prepare(make: () => { value: Prepared; evidence: ResearchRequestEvidence }, usable: boolean): Prepared {
    if (this.remaining === 0 || this.prepared || this.sending || !usable)
      throw new Error('Private Research lease has no preparation slot')
    this.remaining--
    try {
      this.prepared = make()
      return this.prepared.value
    } catch (error) {
      this.remaining = 0
      throw error
    }
  }

  async send<Outcome>(
    prepared: Prepared,
    reservationId: string,
    usable: boolean,
    operation: (evidence: ResearchRequestEvidence, previous: string | undefined) => Promise<Outcome>,
  ) {
    const authorized = this.prepared
    this.prepared = undefined
    if (!authorized || authorized.value !== prepared || !usable) {
      this.remaining = 0
      throw new Error('Private Research lease has no send slot')
    }
    this.sending = true
    try {
      const result = await operation(authorized.evidence, this.previous)
      this.previous = reservationId
      return result
    } catch (error) {
      this.remaining = 0
      throw error
    } finally {
      this.sending = false
    }
  }
}

export function qualifyPreparedResearch<Prepared extends QuotedCall>(policy: PrivateResearchPolicy, value: Prepared) {
  if (policy.model === finchPilotResponses.model && !matchesFinchPilotResearchBody(value.body, policy.maxOutputTokens))
    throw new Error('Private Research pilot request differs from the enrolled model')
  return { value, evidence: bindResearchRequest(policy, value) }
}

/** Bind the measured sender to one admitted attempt. Every added turn requires settled predecessor evidence. */
export function composePrivateResearchSender<
  Prepared extends QuotedCall,
  Options,
  Meter,
  Outcome extends MeteredOutcome,
  Sender,
>(
  session: PrivateResearchSession,
  instantiate: (
    policy: PrivateResearchPolicy,
    access: ResearchAccess,
  ) => Sender & RuntimeSender<Prepared, Options, Meter, Outcome>,
  operation?: PrivateResearchOperation,
) {
  const lease = bindLease(session)
  const target = qualifiedOperation(operation, lease.policy.boundMicros)
  const { access, withSendScope } = privateAccess(session, lease, target?.taskId)
  const sender = instantiate(lease.policy, access)
  const prepareInstalled = sender.prepare.bind(sender)
  const sendInstalled = sender.send.bind(sender)
  const turns = new ResearchTurns<Prepared>(target?.maxCalls ?? 1)
  const usable = () => !lease.stop.aborted && Date.now() < lease.cutoff
  const prepare: typeof sender.prepare = (options, meter) =>
    turns.prepare(() => qualifyPreparedResearch(lease.policy, prepareInstalled(options, meter)), usable())
  const send: typeof sender.send = (prepared, claim, signal, current, meter) => {
    const authorized =
      usable() &&
      !signal.aborted &&
      current() &&
      claim.runtimeUnitId === lease.runtimeUnitId &&
      (!target || target.attemptId === claim.request.attemptId)
    return turns.send(prepared, claim.request.reservationId, authorized, async (evidence, previous) => {
      const duration = Math.max(0, Math.min(lease.policy.timeoutMs, lease.cutoff - Date.now()))
      const combined = AbortSignal.any([signal, lease.stop, AbortSignal.timeout(duration)])
      if (target && previous) {
        const control = { deadline: performance.now() + duration, signal: combined }
        const check = () =>
          requireSettledResearchTurn(
            session.privateSender,
            claim,
            { taskId: target.taskId, reservationId: previous, policySha256: lease.policy.policySha256 },
            control,
          )
        await (session.order ? session.order(check) : check())
      }
      return withSendScope(evidence, () => sendInstalled(prepared, claim, combined, () => usable() && current(), meter))
    })
  }
  Object.defineProperties(sender, {
    prepare: { value: prepare },
    send: { value: send },
  })
  return sender
}
