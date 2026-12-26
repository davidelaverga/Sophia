// The private one-shot host binds a reviewed operator lease and a named vault to the 0198 dispatcher.
import type pg from 'pg'
import {
  isAskOperationId,
  sameAskPayer,
  type AskDispatchDependencies,
  type AskPayer,
  type AskSecretLocator,
  type ResolvedCredential,
} from './creative-flow-ask-dispatch.ts'
import { dispatchPrivateCreativeFlowAsk } from './creative-flow-ask-ledger.ts'
import {
  ASK_MICROS_LIMIT,
  ASK_MODEL,
  ASK_ROUTE,
  ASK_URL,
  sha256,
  worstCaseMicros,
  type AskPrice,
  type AskQuote,
} from './creative-flow-ask-responses.ts'
import type { ServiceControl } from '@sophia/persistence'

interface ScopedVaultRequest extends AskSecretLocator {
  readonly leaseId: string
  readonly operationId: string
  readonly routeId: typeof ASK_ROUTE
  readonly expiresAt: string
}

interface ScopedVaultCredential extends ResolvedCredential {
  readonly leaseId: string
  readonly operationId: string
  readonly sourceName: string
}

interface ScopedAskVault {
  readonly name: string
  read(request: ScopedVaultRequest, control: ServiceControl): Promise<ScopedVaultCredential | null>
}

interface PrivateAskLease {
  readonly id: string
  readonly operationId: string
  readonly payer: AskPayer
  readonly vaultSource: string
  readonly secretRef: string
  readonly executorArtifactDigest: string
  readonly routeId: string
  readonly model: string
  readonly url: string
  /** Qualification for this operation's serialized request, provided by the operator's approval source. */
  readonly quote: AskQuote
  readonly claimMicrosCeiling: number
  readonly stop: AbortSignal
}

export interface PrivateAskSenderSession {
  readonly pool: pg.Pool
  readonly senderLogin: string
  readonly lease: PrivateAskLease
  readonly vault: ScopedAskVault
  /** The reviewed single-attempt HTTPS transport. The host supplies it explicitly. */
  readonly transport: typeof fetch
}

export type OpenPrivateAskSender = (operationId: string, stop: AbortSignal) => Promise<PrivateAskSenderSession | null>

export interface QueuedAskAdmission {
  readonly operationId: string
  readonly projectId: string
  readonly actorId: string
  readonly replyId: string
  readonly requestKey: string
  readonly executorArtifactDigest: string
}

function validRoute({ routeId, model, url }: PrivateAskLease): boolean {
  return routeId === ASK_ROUTE && model === ASK_MODEL && url === ASK_URL
}

function validSpend({ quote, claimMicrosCeiling }: PrivateAskLease): boolean {
  const reserve = worstCaseMicros(quote)
  return (
    reserve !== null &&
    Number.isSafeInteger(claimMicrosCeiling) &&
    reserve <= claimMicrosCeiling &&
    claimMicrosCeiling <= ASK_MICROS_LIMIT
  )
}

function validLease(lease: PrivateAskLease, operationId: string, vault: ScopedAskVault): boolean {
  return (
    lease.operationId === operationId &&
    isAskOperationId(lease.id) &&
    isAskOperationId(lease.secretRef) &&
    validRoute(lease) &&
    /^[a-z][a-z0-9._-]{0,62}$/.test(lease.vaultSource) &&
    lease.vaultSource === vault.name &&
    lease.stop instanceof AbortSignal &&
    Date.parse(lease.quote.expiresAt) > Date.now() &&
    validSpend(lease)
  )
}

function samePrice(left: AskPrice, right: AskPrice): boolean {
  return (
    left.inputMicrosPerMillion === right.inputMicrosPerMillion &&
    left.cachedMicrosPerMillion === right.cachedMicrosPerMillion &&
    left.cacheWriteMicrosPerMillion === right.cacheWriteMicrosPerMillion &&
    left.outputMicrosPerMillion === right.outputMicrosPerMillion
  )
}

function leaseMeasurement(
  lease: PrivateAskLease,
  admission?: QueuedAskAdmission,
): AskDispatchDependencies['measureRequest'] {
  return (binding, body, control, approved) => {
    const { quote, claimMicrosCeiling } = lease
    if (
      control.signal.aborted ||
      binding.operationId !== lease.operationId ||
      binding.credentialRef !== lease.secretRef
    )
      return Promise.resolve(null)
    if (
      admission &&
      (binding.signedActorId !== admission.actorId ||
        binding.replyId !== admission.replyId ||
        binding.requestKey !== admission.requestKey)
    )
      return Promise.resolve(null)
    if (!sameAskPayer(binding, lease.payer) || !samePrice(quote, approved) || sha256(body) !== quote.requestSha256)
      return Promise.resolve(null)
    return Promise.resolve({
      inputTokensUpperBound: quote.inputTokensUpperBound,
      expiresAt: quote.expiresAt,
      requestSha256: quote.requestSha256,
      claimMicrosCeiling,
    })
  }
}

function leaseCredential(lease: PrivateAskLease, vault: ScopedAskVault): AskDispatchDependencies['resolveCredential'] {
  return async (locator, control) => {
    if (control.signal.aborted || locator.secretRef !== lease.secretRef || !sameAskPayer(locator, lease.payer))
      return null
    const {
      id: leaseId,
      operationId,
      quote: { expiresAt },
    } = lease
    const credential = await vault.read(
      Object.freeze({ ...locator, leaseId, operationId, routeId: ASK_ROUTE, expiresAt }),
      control,
    )
    return credential?.leaseId === leaseId &&
      credential.operationId === operationId &&
      credential.sourceName === lease.vaultSource
      ? credential
      : null
  }
}

function leaseTransport(lease: PrivateAskLease, transport: typeof fetch): typeof fetch {
  let sent = false
  return (url, init) => {
    const { body, method, redirect, signal } = init ?? {}
    if (sent || lease.stop.aborted || !signal || signal.aborted || Date.parse(lease.quote.expiresAt) <= Date.now())
      return Promise.reject(new Error('Private Work Ask send lease closed'))
    if (
      url !== lease.url ||
      method !== 'POST' ||
      redirect !== 'error' ||
      typeof body !== 'string' ||
      sha256(body) !== lease.quote.requestSha256
    )
      return Promise.reject(new Error('Private Work Ask request does not match the send lease'))
    sent = true
    return transport(lease.url, init)
  }
}

/** Receives an opaque operation ID from a trusted supervisor. Project, credentials and limits belong to the lease. */
export async function executePrivateAsk(
  operationId: string,
  session: PrivateAskSenderSession,
  stop: AbortSignal,
  admission?: QueuedAskAdmission,
) {
  const { lease, vault, pool, senderLogin, transport } = session
  if (typeof transport !== 'function' || typeof vault.read !== 'function' || !senderLogin)
    return { state: 'blocked', reason: 'sender_unavailable' } as const
  if (!isAskOperationId(operationId) || !validLease(lease, operationId, vault))
    return { state: 'blocked', reason: 'lease_unavailable' } as const
  if (
    admission &&
    (admission.operationId !== operationId ||
      admission.projectId !== lease.payer.projectId ||
      admission.executorArtifactDigest !== lease.executorArtifactDigest)
  )
    return { state: 'blocked', reason: 'lease_unavailable' } as const
  const stopSignal = AbortSignal.any([stop, lease.stop])
  const scope = Object.freeze({
    ...lease,
    payer: Object.freeze({ ...lease.payer }),
    quote: Object.freeze({ ...lease.quote }),
  })
  return dispatchPrivateCreativeFlowAsk(
    { projectId: scope.payer.projectId, operationId },
    {
      enabled: true,
      payer: scope.payer,
      executorArtifactDigest: scope.executorArtifactDigest,
      privateSender: pool,
      senderLogin,
      requireDeliveryCatalog: admission !== undefined,
      measureRequest: leaseMeasurement(scope, admission),
      resolveCredential: leaseCredential(scope, vault),
      transport: leaseTransport(scope, transport),
    },
    stopSignal,
  )
}
