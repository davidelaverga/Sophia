// Explicit composition for one isolated installed Research sender. The ordinary worker never loads it.
import type pg from 'pg'
import type {
  ResearchClaimRequest,
  ResearchRequestEvidence,
  ResearchVaultLocator,
} from './creative-flow-research-ledger.ts'
import { bindResearchRequest } from './creative-flow-research-metering.ts'
import { createCreativeFlowResearchAccess, type CreativeFlowResearchPolicy } from './creative-flow-research-sender.ts'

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
  readonly scopedApi: pg.Pool
  readonly vault: PrivateResearchVault
  readonly transport: (url: string, init: RequestInit) => Promise<Response>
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

function privateAccess(session: PrivateResearchSession, lease: ReturnType<typeof bindLease>) {
  return createCreativeFlowResearchAccess({
    privateSender: session.privateSender,
    scopedApi: session.scopedApi,
    policy: lease.policy,
    resolveQualifiedVault: readVault(lease, session.vault),
    transport: session.transport,
  })
}

/**
 * Bind an operator-injected instance of the measured bundle's sender. It keeps its own preparation,
 * cost meter and settlement contract. This layer gives it exactly one send and the committed database scope.
 */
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
) {
  const lease = bindLease(session)
  const { access, withSendScope } = privateAccess(session, lease)
  const sender = instantiate(lease.policy, access)
  const prepareInstalled = sender.prepare.bind(sender)
  const sendInstalled = sender.send.bind(sender)
  let preparationAvailable = true
  let preparedCall: { value: Prepared; evidence: ResearchRequestEvidence } | undefined
  const usable = () => !lease.stop.aborted && Date.now() < lease.cutoff
  const prepare: typeof sender.prepare = (options, meter) => {
    if (!preparationAvailable || !usable()) throw new Error('Private Research lease has no preparation slot')
    preparationAvailable = false
    const prepared = prepareInstalled(options, meter)
    const evidence = bindResearchRequest(lease.policy, prepared)
    preparedCall = { value: prepared, evidence }
    return prepared
  }
  const send: typeof sender.send = (prepared, claim, signal, current, meter) => {
    const authorized = preparedCall
    preparedCall = undefined
    if (
      !authorized ||
      prepared !== authorized.value ||
      !usable() ||
      signal.aborted ||
      !current() ||
      claim.runtimeUnitId !== lease.runtimeUnitId
    ) {
      return Promise.reject(new Error('Private Research lease has no send slot'))
    }
    const combined = AbortSignal.any([
      signal,
      lease.stop,
      AbortSignal.timeout(Math.max(0, Math.min(lease.policy.timeoutMs, lease.cutoff - Date.now()))),
    ])
    return withSendScope(authorized.evidence, () =>
      sendInstalled(prepared, claim, combined, () => usable() && current(), meter),
    )
  }
  Object.defineProperties(sender, {
    prepare: { value: prepare },
    send: { value: send },
  })
  return sender
}
