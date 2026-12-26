import { isDeepStrictEqual } from 'node:util'
import { createFinchPeerBindings } from './creative-flow-finch-peer.ts'
import { createPrivateFinchSender, type PrivateFinchSenderSession } from './creative-flow-finch-private.ts'
import {
  finchCount,
  finchCutoff,
  finchHash,
  finchModel,
  finchPhase,
  finchProvider,
  finchUuid,
  type FundedFinchCallBinding,
  type FundedFinchModel,
  type FundedFinchDispatchRequest,
  type FundedFinchSettlement,
} from './creative-flow-finch-wire.ts'

const scopeKeys = [
  'tokenSha256',
  'runtimeUnitId',
  'bridgeInstanceId',
  'executorDigest',
  'projectId',
  'nativeResourceId',
  'payerResourceId',
  'attemptId',
  'nativeSessionId',
  'commandId',
  'authorityEpoch',
  'phase',
  'revisionBindingSha256',
  'expiresAt',
  'maxCalls',
  'maxOutputTokens',
] as const

type AttemptScope = Pick<FundedFinchCallBinding, (typeof scopeKeys)[number]>
type SenderApproval = PrivateFinchSenderSession['approval']

/** Transport identity supplied by the supervisor on the receiving side of the private channel. */
export type FinchSupervisorPeer = object

export interface PrivateFinchAttemptEnrollment {
  readonly nativeGrantId: string
  readonly hostProofSha256: string
  readonly session: PrivateFinchSenderSession
}

/** Read the delivered command from trusted host/service state. A child message is never this observation. */
export interface FinchSupervisorObservation {
  readonly peer: FinchSupervisorPeer
  readonly model?: FundedFinchModel
  readonly scope: AttemptScope
  readonly actorId: string
  readonly nativeGrantId: string
  readonly payerAccountId: string
  readonly approvalRef: string
  readonly bundleSha256: string
  readonly toolSchemaSha256: string
  readonly delivered: boolean
  readonly stop: AbortSignal
  readonly host: {
    readonly proofSha256: string
    readonly verifiedAt: string
    readonly expiresAt: string
    readonly stop: AbortSignal
  }
}

export interface PrivateFinchSupervisor {
  /** Verify current authority out of band, including the independent OS proof for this peer. */
  verifyAttempt(
    peer: FinchSupervisorPeer,
    attemptId: string,
    signal: AbortSignal,
  ): Promise<FinchSupervisorObservation | null>
}

interface RoutedCall {
  readonly binding: FundedFinchCallBinding
  settled?: true
}

interface Attempt {
  readonly peer: FinchSupervisorPeer
  readonly enrollment: PrivateFinchAttemptEnrollment
  readonly observation: FinchSupervisorObservation
  readonly stop: AbortSignal
  readonly revoked: AbortController
  readonly sender: ReturnType<typeof createPrivateFinchSender>
  readonly calls: Map<number, RoutedCall>
}

const refused = () => new Error('Private Finch routing refused')
const exactScope = (left: AttemptScope, right: AttemptScope) => scopeKeys.every((key) => left[key] === right[key])
const clock = (iso: string) => {
  const parsed = Date.parse(iso)
  return Number.isFinite(parsed) && new Date(parsed).toISOString() === iso ? parsed : Number.NaN
}

function liveObservation(observed: FinchSupervisorObservation, approval: SenderApproval): boolean {
  const now = Date.now()
  const cutoff = clock(approval.expiresAt)
  return (
    observed.delivered &&
    observed.stop instanceof AbortSignal &&
    !observed.stop.aborted &&
    observed.host.stop instanceof AbortSignal &&
    !observed.host.stop.aborted &&
    clock(observed.host.verifiedAt) <= now &&
    clock(observed.host.expiresAt) >= cutoff &&
    cutoff <= finchCutoff &&
    now + approval.timeoutMs < cutoff
  )
}

function exactObservation(
  peer: FinchSupervisorPeer,
  enrollment: PrivateFinchAttemptEnrollment,
  observed: FinchSupervisorObservation,
): boolean {
  const { approval } = enrollment.session
  return (
    observed.peer === peer &&
    exactScope(observed.scope, approval) &&
    (observed.model ?? finchModel) === (approval.model ?? finchModel) &&
    isDeepStrictEqual(
      [
        observed.actorId,
        observed.nativeGrantId,
        observed.payerAccountId,
        observed.approvalRef,
        observed.bundleSha256,
        observed.toolSchemaSha256,
        observed.host.proofSha256,
      ],
      [
        approval.ownerId,
        enrollment.nativeGrantId,
        approval.payerAccountId,
        approval.approvalRef,
        approval.bundleSha256,
        approval.toolSchemaSha256,
        enrollment.hostProofSha256,
      ],
    ) &&
    liveObservation(observed, approval)
  )
}

async function observe(
  supervisor: PrivateFinchSupervisor,
  peer: FinchSupervisorPeer,
  enrollment: PrivateFinchAttemptEnrollment,
  signal: AbortSignal,
) {
  const verify = AbortSignal.any([signal, AbortSignal.timeout(enrollment.session.approval.timeoutMs)])
  const { promise, reject } = Promise.withResolvers<never>()
  const abort = () => reject(refused())
  if (verify.aborted) throw refused()
  verify.addEventListener('abort', abort, { once: true })
  try {
    const observed = await Promise.race([
      supervisor.verifyAttempt(peer, enrollment.session.approval.attemptId, verify),
      promise,
    ])
    verify.throwIfAborted()
    if (!observed || !exactObservation(peer, enrollment, observed)) throw refused()
    return observed
  } catch {
    throw refused()
  } finally {
    verify.removeEventListener('abort', abort)
  }
}

function validEnrollment({ nativeGrantId, hostProofSha256, session }: PrivateFinchAttemptEnrollment) {
  const { approval } = session
  return (
    finchUuid.test(nativeGrantId) &&
    finchHash.test(hostProofSha256) &&
    finchCount(approval.authorityEpoch) &&
    approval.authorityEpoch >= 1 &&
    finchCount(approval.timeoutMs) &&
    approval.timeoutMs >= 1 &&
    approval.timeoutMs <= 120_000 &&
    approval.stop instanceof AbortSignal &&
    !approval.stop.aborted
  )
}

function checkCall(attempt: Attempt, binding: FundedFinchCallBinding): void {
  const { approval } = attempt.enrollment.session
  const prior = attempt.calls.get(attempt.calls.size)
  if (
    !exactScope(binding, approval) ||
    !isDeepStrictEqual(
      [binding.stage, binding.routeId, binding.provider, binding.model],
      ['prototype', finchPhase[approval.phase].routeId, finchProvider, approval.model ?? finchModel],
    ) ||
    binding.ordinal !== attempt.calls.size + 1 ||
    binding.ordinal > approval.maxCalls ||
    (prior !== undefined && prior.settled !== true)
  ) {
    throw refused()
  }
  for (const { binding: previous } of attempt.calls.values()) {
    if (binding.callId === previous.callId || binding.nativeReservationId === previous.nativeReservationId)
      throw refused()
  }
}

function settlementCall(request: FundedFinchSettlement): FundedFinchCallBinding {
  if (request.outcome === 'settled') {
    const { outcome: _outcome, providerRequestId: _id, costMicros: _cost, usage: _usage, ...binding } = request
    return binding
  }
  const { outcome: _outcome, ...binding } = request
  return binding
}

class PrivateFinchRouter {
  private readonly attempts = new Map<string, Attempt>()
  private readonly commands = new Set<string>()
  private readonly bindPeer = createFinchPeerBindings()
  private readonly supervisor: PrivateFinchSupervisor

  constructor(supervisor: PrivateFinchSupervisor) {
    this.supervisor = supervisor
  }

  async enroll(peer: FinchSupervisorPeer, source: PrivateFinchAttemptEnrollment, signal: AbortSignal): Promise<void> {
    const session = Object.freeze({ ...source.session, approval: Object.freeze({ ...source.session.approval }) })
    const enrollment = Object.freeze({ ...source, session })
    if (!validEnrollment(enrollment)) throw refused()
    const { attemptId, commandId, bridgeInstanceId } = session.approval
    const observed = await observe(this.supervisor, peer, enrollment, AbortSignal.any([signal, session.approval.stop]))
    if (
      this.attempts.has(attemptId) ||
      this.commands.has(commandId) ||
      !this.bindPeer.canBind(peer, bridgeInstanceId)
    ) {
      throw refused()
    }

    const observation = Object.freeze({ ...observed, host: Object.freeze({ ...observed.host }) })
    const revoked = new AbortController()
    const stop = AbortSignal.any([session.approval.stop, observation.stop, observation.host.stop, revoked.signal])
    const sender = createPrivateFinchSender({ ...session, approval: { ...session.approval, stop } })
    if (!this.bindPeer(peer, bridgeInstanceId)) throw refused()
    this.attempts.set(attemptId, { peer, enrollment, observation, sender, stop, revoked, calls: new Map() })
    this.commands.add(commandId)
  }

  private attempt(peer: FinchSupervisorPeer, attemptId: string): Attempt {
    const attempt = this.attempts.get(attemptId)
    if (!attempt || attempt.peer !== peer) throw refused()
    return attempt
  }

  private async revalidate(attempt: Attempt, signal: AbortSignal): Promise<void> {
    try {
      const current = await observe(this.supervisor, attempt.peer, attempt.enrollment, signal)
      if (current.stop !== attempt.observation.stop || current.host.stop !== attempt.observation.host.stop)
        throw refused()
    } catch {
      attempt.revoked.abort()
      throw refused()
    }
  }

  async dispatch(peer: FinchSupervisorPeer, request: FundedFinchDispatchRequest, signal: AbortSignal) {
    const { body, ...binding } = request
    const attempt = this.attempt(peer, binding.attemptId)
    const active = AbortSignal.any([signal, attempt.stop])
    checkCall(attempt, binding)
    await this.revalidate(attempt, active)
    if (active.aborted) throw refused()
    checkCall(attempt, binding)
    attempt.calls.set(binding.ordinal, { binding: Object.freeze(binding) })
    return attempt.sender.dispatch(Object.freeze({ ...binding, body }), active)
  }

  async settle(peer: FinchSupervisorPeer, request: FundedFinchSettlement, signal: AbortSignal) {
    const binding = settlementCall(request)
    const attempt = this.attempt(peer, binding.attemptId)
    const call = attempt.calls.get(binding.ordinal)
    if (!call || !isDeepStrictEqual(binding, call.binding)) throw refused()
    // Accounting uses only the original authenticated peer and recorded call. Stop or expiry cannot erase it.
    const settlement =
      request.outcome === 'settled' ? { ...request, usage: Object.freeze({ ...request.usage }) } : { ...request }
    const receipt = await attempt.sender.settle(Object.freeze(settlement), signal)
    if (receipt.outcome === 'settled') call.settled = true
    return receipt
  }
}

/** Construct only in the independently qualified supervisor's private process. No stock launcher installs it. */
export function createPrivateFinchRouter(supervisor: PrivateFinchSupervisor) {
  return new PrivateFinchRouter(supervisor)
}
