// One owner-authorized private Work Ask. This adapter has no server registration or default transport.
import { addAbortListener } from 'node:events'
import { isDeepStrictEqual } from 'node:util'
import type {
  CreativeFlowLiveAskAuthorization,
  CreativeFlowLiveAskBinding,
  CreativeFlowLiveAskClaim,
  CreativeFlowLiveAskCompletion,
  ServiceControl,
} from '@sophia/persistence'
import {
  ASK_INPUT_LIMIT,
  ASK_MICROS_LIMIT,
  ASK_MODEL,
  ASK_OUTPUT_LIMIT,
  ASK_ROUTE,
  callResponses,
  responsesBody,
  sha256,
  worstCaseMicros,
  type AskEvidence,
  type AskPrice,
  type AskQuote,
} from './creative-flow-ask-responses.ts'

const WORK_TIMEOUT_MS = 15_000
const WRITE_TIMEOUT_MS = 4_000
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const DIGEST = /^[a-f0-9]{64}$/

export interface AskAddress {
  readonly projectId: string
  readonly operationId: string
}

export interface AskPayer {
  readonly projectId: string
  readonly resourceId: string
  readonly payerAccountId: string
  readonly providerOrg: string
  readonly providerProject: string
}

export type AskBinding = Readonly<CreativeFlowLiveAskBinding>

export interface AskSecretLocator extends AskPayer {
  readonly secretRef: string
}

export interface ResolvedCredential extends AskSecretLocator {
  readonly apiKey: string
}

interface AskClaim extends AskAddress {
  readonly executorArtifactDigest: string
  readonly claimId: string
}

type RequestMeasurement = Pick<AskQuote, 'requestSha256' | 'inputTokensUpperBound' | 'expiresAt'> & {
  readonly claimMicrosCeiling?: number
}

type BlockReason = 'worker_off' | 'stopped' | 'authority_unavailable' | 'call_bound_unavailable' | 'no_original_claim'
type NoSendReason = 'claim_mismatch' | 'credential_unavailable' | 'authority_changed' | 'stopped'
type UncertainReason =
  'authorization_unconfirmed' | 'rate_limited' | 'provider_error' | 'evidence_unavailable' | 'timeout' | 'stopped'

export type AskTerminal =
  | { readonly state: 'refused'; readonly usedMicros: 0; readonly reason: NoSendReason }
  | { readonly state: 'uncertain'; readonly usedMicros: null; readonly reason: UncertainReason }
  | { readonly state: 'settled'; readonly usedMicros: number; readonly evidence: AskEvidence }

type AskDispatchResult =
  | { readonly state: 'blocked'; readonly reason: BlockReason }
  | {
      readonly state: 'held'
      readonly reason: 'claim_unconfirmed' | 'record_unconfirmed'
      readonly requestSha256: string
    }
  | {
      readonly state: 'settled'
      readonly disposition: 'published' | 'withheld' | 'withdrawn'
      readonly requestSha256: string
    }
  | { readonly state: 'refused' | 'uncertain'; readonly requestSha256: string }

export interface AskDispatchDependencies {
  /** Reads the immutable draft and selected source under the signed owner and current authority. */
  readAuthorized(
    address: AskAddress,
    executor: string,
    control: ServiceControl,
  ): Promise<CreativeFlowLiveAskAuthorization | null>
  /** Measures the exact serialized request for the pinned Standard route, including provider framing. */
  measureRequest(
    binding: AskBinding,
    body: string,
    control: ServiceControl,
    approved: AskPrice,
  ): Promise<RequestMeasurement | null>
  /** Only exposes send and its nonce after the original 0198 claim transaction has committed. */
  claim(address: AskAddress, executorArtifactDigest: string, control: ServiceControl): Promise<CreativeFlowLiveAskClaim>
  resolveCredential(locator: AskSecretLocator, control: ServiceControl): Promise<ResolvedCredential | null>
  /** Consumes the final authorization and commits it before returning its exact binding. */
  authorizeSend(claim: AskClaim, control: ServiceControl): Promise<AskBinding | null>
  /** Returns the committed disposition, including withholding or uncertainty determined by 0198. */
  record(claim: AskClaim, outcome: AskTerminal, control: ServiceControl): Promise<CreativeFlowLiveAskCompletion>
  transport: typeof fetch
}

export interface AskDispatchOptions {
  readonly enabled?: boolean
  readonly executorArtifactDigest?: string
  readonly payer?: AskPayer
  readonly dependencies?: AskDispatchDependencies
  readonly timeoutMs?: number
}

type AskSend = Extract<NonNullable<CreativeFlowLiveAskClaim['send']>, { stage: 'ask' }>

interface OriginalAskClaim {
  readonly claim: AskClaim
  readonly send: AskSend
}

interface Ready {
  readonly binding: AskBinding
  readonly body: string
  readonly source: string
  readonly quote: AskQuote
  readonly reserve: number
  readonly claimMicrosCeiling: number
}

function controlFor(ms: number, stop?: AbortSignal): ServiceControl {
  const timeout = AbortSignal.timeout(ms)
  return { deadline: performance.now() + ms, signal: stop ? AbortSignal.any([stop, timeout]) : timeout }
}

function open(control: ServiceControl): boolean {
  return !control.signal.aborted && performance.now() < control.deadline
}

export function sameAskPayer(left: AskPayer, right: AskPayer): boolean {
  return (
    left.projectId === right.projectId &&
    left.resourceId === right.resourceId &&
    left.payerAccountId === right.payerAccountId &&
    left.providerOrg === right.providerOrg &&
    left.providerProject === right.providerProject
  )
}

function validPayer(payer: AskPayer): boolean {
  return (
    UUID.test(payer.resourceId) &&
    UUID.test(payer.payerAccountId) &&
    /^org[-_][A-Za-z0-9_-]{1,100}$/.test(payer.providerOrg) &&
    /^proj[-_][A-Za-z0-9_-]{1,100}$/.test(payer.providerProject)
  )
}

function grantCurrent(binding: AskBinding): boolean {
  const ids = [binding.ownerId, binding.workId, binding.replyId, binding.grantLineage, binding.credentialRef]
  return (
    Date.parse(binding.expiresAt) > Date.now() &&
    ids.every((id) => UUID.test(id)) &&
    Number.isSafeInteger(binding.grantRevision) &&
    binding.grantRevision > 0 &&
    /^[1-9][0-9]{0,18}:(0|[1-9][0-9]{0,18})$/.test(binding.selectionRevision) &&
    binding.requestKey.length > 0 &&
    binding.requestKey.length <= 160
  )
}

function matchesBinding(binding: AskBinding, address: AskAddress, payer: AskPayer, executor: string): boolean {
  if (binding.projectId !== address.projectId || binding.operationId !== address.operationId) return false
  if (binding.signedActorId !== binding.ownerId || binding.workId !== binding.replyId) return false
  if (binding.executorArtifactDigest !== executor) return false
  return (
    sameAskPayer(binding, payer) &&
    grantCurrent(binding) &&
    isDeepStrictEqual([binding.scope, binding.funding], ['synthetic-finch', 'verified-isolated-promotion'])
  )
}

function askTerms(send: AskSend): boolean {
  return (
    isDeepStrictEqual(
      [send.provider, send.routeId, send.model, send.reasoningEffort, send.maxOutputTokens],
      ['openai', ASK_ROUTE, ASK_MODEL, 'high', ASK_OUTPUT_LIMIT],
    ) &&
    send.toolMicros === 0 &&
    send.modelMicros === send.boundMicros
  )
}

function matchingSend(send: NonNullable<CreativeFlowLiveAskClaim['send']>, ready: Ready): send is AskSend {
  const { binding, reserve } = ready
  if (send.stage !== 'ask' || !askTerms(send)) return false
  if (send.ownerId !== binding.ownerId || send.workId !== binding.workId) return false
  if (!sameAskPayer(send, binding) || send.secretRef !== binding.credentialRef) return false
  return (
    Number.isSafeInteger(send.boundMicros) &&
    send.boundMicros >= reserve &&
    send.boundMicros <= ready.claimMicrosCeiling
  )
}

function locator(send: AskSend): AskSecretLocator {
  return {
    projectId: send.projectId,
    resourceId: send.resourceId,
    payerAccountId: send.payerAccountId,
    providerOrg: send.providerOrg,
    providerProject: send.providerProject,
    secretRef: send.secretRef,
  }
}

function validCredential(value: ResolvedCredential | null, expected: AskSecretLocator): value is ResolvedCredential {
  return (
    value !== null &&
    sameAskPayer(value, expected) &&
    value.secretRef === expected.secretRef &&
    typeof value.apiKey === 'string' &&
    /^[\x21-\x7e]{1,1024}$/.test(value.apiKey)
  )
}

function boundedBody(work: CreativeFlowLiveAskAuthorization): string | null {
  const { binding, question, source } = work
  if (Buffer.byteLength(question) + Buffer.byteLength(source) > ASK_INPUT_LIMIT) return null
  if (!question.trim() || !source.trim()) return null
  if (sha256(question) !== binding.draftDigest || sha256(source) !== binding.sourceDigest) return null
  const body = responsesBody(question, source)
  return Buffer.byteLength(body) <= ASK_INPUT_LIMIT ? body : null
}

async function prepare(
  address: AskAddress,
  payer: AskPayer,
  executor: string,
  dependencies: AskDispatchDependencies,
  control: ServiceControl,
): Promise<Ready | BlockReason> {
  const work = await dependencies.readAuthorized(address, executor, control)
  if (!work || !matchesBinding(work.binding, address, payer, executor)) return 'authority_unavailable'
  const source = work.source
  const body = boundedBody(work)
  if (!body) return 'authority_unavailable'
  if (!open(control)) return 'stopped'
  const binding = Object.freeze({ ...work.binding })
  const approved = Object.freeze({ ...work.price })
  const measured = await dependencies.measureRequest(binding, body, control, approved)
  const quote = approvedQuote(approved, measured, body)
  if (!quote) return 'call_bound_unavailable'
  const reserve = worstCaseMicros(quote)
  const claimMicrosCeiling = measured?.claimMicrosCeiling ?? ASK_MICROS_LIMIT
  if (
    reserve === null ||
    !Number.isSafeInteger(claimMicrosCeiling) ||
    claimMicrosCeiling > ASK_MICROS_LIMIT ||
    reserve > claimMicrosCeiling
  )
    return 'call_bound_unavailable'
  return { binding, source, quote, body, reserve, claimMicrosCeiling }
}

export function isAskOperationId(value: string): boolean {
  return UUID.test(value)
}

function approvedQuote(
  approved: CreativeFlowLiveAskAuthorization['price'],
  measured: RequestMeasurement | null,
  body: string,
): AskQuote | null {
  if (!measured || measured.requestSha256 !== sha256(body) || !(Date.parse(measured.expiresAt) > Date.now()))
    return null
  // The measurement can narrow the request bound. Rates always come from the operator's 0198 approval.
  if (
    !Number.isSafeInteger(approved.inputTokensUpperBound) ||
    measured.inputTokensUpperBound > approved.inputTokensUpperBound
  )
    return null
  const { requestSha256, inputTokensUpperBound, expiresAt } = measured
  return { ...approved, requestSha256, inputTokensUpperBound, expiresAt }
}

/** Race an abort even if the transport never settles; the transport still receives the same abort signal. */
async function untilAbort<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  signal.throwIfAborted()
  const { promise: aborted, reject } = Promise.withResolvers<never>()
  const listener = addAbortListener(signal, () => reject(new Error('Work Ask call aborted')))
  try {
    signal.throwIfAborted()
    return await Promise.race([run(), aborted])
  } finally {
    listener[Symbol.dispose]()
  }
}

function refused(reason: NoSendReason): AskTerminal {
  return { state: 'refused', usedMicros: 0, reason }
}

function uncertain(reason: UncertainReason): AskTerminal {
  return { state: 'uncertain', usedMicros: null, reason }
}

async function sendOnce(
  ready: Ready,
  secret: ResolvedCredential,
  dependencies: AskDispatchDependencies,
  { signal, stop, expiresAt }: { signal: AbortSignal; stop: AbortSignal | undefined; expiresAt: number },
): Promise<AskTerminal> {
  try {
    const result = await untilAbort(signal, () =>
      callResponses(dependencies.transport, secret, { ...ready, expiresAt }, signal),
    )
    signal.throwIfAborted()
    if (result.kind !== 'answered') return uncertain(result.kind)
    if (result.evidence.usedMicros > ready.reserve) return uncertain('evidence_unavailable')
    return { state: 'settled', usedMicros: result.evidence.usedMicros, evidence: result.evidence }
  } catch {
    return uncertain(stop?.aborted ? 'stopped' : signal.aborted ? 'timeout' : 'provider_error')
  }
}

async function afterClaim(
  original: OriginalAskClaim,
  ready: Ready,
  dependencies: AskDispatchDependencies,
  control: ServiceControl,
  stop: AbortSignal | undefined,
): Promise<AskTerminal> {
  const { claim, send } = original
  const deadline = Math.min(
    Date.parse(send.expiresAt),
    Date.parse(ready.binding.expiresAt),
    Date.parse(ready.quote.expiresAt),
  )
  if (!open(control) || !(deadline > Date.now())) return refused('stopped')
  const expected = Object.freeze(locator(send))
  const resolved = await untilAbort(control.signal, () => dependencies.resolveCredential(expected, control)).catch(
    () => null,
  )
  if (!validCredential(resolved, expected)) return refused('credential_unavailable')
  const secret = { ...expected, apiKey: resolved.apiKey }
  if (!open(control) || !(deadline > Date.now())) return refused('stopped')
  const current = await untilAbort(control.signal, () => dependencies.authorizeSend(claim, control)).catch(
    () => undefined,
  )
  if (current === null) return refused('authority_changed')
  if (!isDeepStrictEqual(current, ready.binding)) return uncertain('authorization_unconfirmed')
  const remaining = Math.floor(Math.min(deadline - Date.now(), control.deadline - performance.now()))
  if (!open(control) || remaining < 1) return uncertain('stopped')
  const signal = AbortSignal.any([control.signal, AbortSignal.timeout(remaining)])
  return sendOnce(ready, secret, dependencies, { signal, stop, expiresAt: deadline })
}

function configured(d: AskDispatchDependencies): boolean {
  const required = [
    'readAuthorized',
    'measureRequest',
    'claim',
    'resolveCredential',
    'authorizeSend',
    'record',
    'transport',
  ] as const
  return required.every((name) => typeof d[name] === 'function')
}

async function commitResult(
  claim: AskClaim,
  ready: Ready,
  outcome: AskTerminal,
  dependencies: AskDispatchDependencies,
): Promise<AskDispatchResult> {
  const { requestSha256 } = ready.quote
  // An in-flight Stop still permits accounting. A failed commit leaves the original consumed claim for reconciliation.
  try {
    const write = controlFor(WRITE_TIMEOUT_MS)
    const receipt = await untilAbort(write.signal, () => dependencies.record(claim, outcome, write))
    if ('replyId' in receipt && receipt.replyId === ready.binding.replyId) {
      const committed = acceptedResult(receipt, outcome, requestSha256)
      if (committed) return committed
    }
  } catch {
    // The database may have committed; no second send follows a lost or mismatched receipt.
  }
  return { state: 'held', reason: 'record_unconfirmed', requestSha256 }
}

function acceptedResult(
  receipt: Extract<CreativeFlowLiveAskCompletion, { replyId: string }>,
  outcome: AskTerminal,
  requestSha256: string,
): AskDispatchResult | null {
  if (receipt.result === 'uncertain' && receipt.usedMicros === null) return { state: 'uncertain', requestSha256 }
  if (receipt.usedMicros !== outcome.usedMicros) return null
  if (outcome.state === 'refused' && receipt.result === 'refused') return { state: 'refused', requestSha256 }
  if (outcome.state !== 'settled') return null
  const { result: disposition } = receipt
  if (disposition === 'published' || disposition === 'withheld' || disposition === 'withdrawn')
    return { state: 'settled', disposition, requestSha256 }
  return null
}

async function exerciseClaim(
  ready: Ready,
  dependencies: AskDispatchDependencies,
  control: ServiceControl,
  stop: AbortSignal | undefined,
): Promise<AskDispatchResult> {
  const { projectId, operationId, executorArtifactDigest } = ready.binding
  const address = { projectId, operationId }
  const claim = await untilAbort(control.signal, () =>
    dependencies.claim(address, executorArtifactDigest, control),
  ).catch(() => null)
  if (claim && !claim.send && !claim.claimId) return { state: 'blocked', reason: 'no_original_claim' }
  if (
    !claim?.send ||
    claim.state !== 'claimed' ||
    claim.operationId !== operationId ||
    !claim.claimId ||
    !UUID.test(claim.claimId)
  ) {
    return { state: 'held', reason: 'claim_unconfirmed', requestSha256: ready.quote.requestSha256 }
  }
  const original = Object.freeze({ ...address, executorArtifactDigest, claimId: claim.claimId })
  const outcome = matchingSend(claim.send, ready)
    ? await afterClaim({ claim: original, send: claim.send }, ready, dependencies, control, stop)
    : refused('claim_mismatch')
  return commitResult(original, ready, outcome, dependencies)
}

type ReadyOptions = {
  executor: string
  dependencies: AskDispatchDependencies
  payer: AskPayer
  timeoutMs: number
}

function readyOptions(options: AskDispatchOptions): ReadyOptions | null {
  const { executorArtifactDigest: executor, dependencies, payer, timeoutMs = WORK_TIMEOUT_MS } = options
  if (options.enabled !== true || !dependencies || !payer || !executor || !configured(dependencies)) return null
  return { executor, dependencies, payer, timeoutMs }
}

function validTimeout(timeoutMs: number): boolean {
  return Number.isSafeInteger(timeoutMs) && timeoutMs >= 1 && timeoutMs <= WORK_TIMEOUT_MS
}

export async function dispatchCreativeFlowAsk(
  address: AskAddress,
  options: AskDispatchOptions,
  stop?: AbortSignal,
): Promise<AskDispatchResult> {
  const configuration = readyOptions(options)
  if (!configuration) return { state: 'blocked', reason: 'worker_off' }
  const { executor, dependencies, payer, timeoutMs } = configuration
  if (
    !UUID.test(address.projectId) ||
    address.projectId !== payer.projectId ||
    !UUID.test(address.operationId) ||
    !DIGEST.test(executor) ||
    !validPayer(payer)
  ) {
    return { state: 'blocked', reason: 'authority_unavailable' }
  }
  if (stop?.aborted || !validTimeout(timeoutMs)) {
    return { state: 'blocked', reason: 'stopped' }
  }
  const control = controlFor(timeoutMs, stop)
  const ready = await untilAbort(control.signal, () => prepare(address, payer, executor, dependencies, control)).catch(
    (): BlockReason => (open(control) ? 'authority_unavailable' : 'stopped'),
  )
  if (typeof ready === 'string') return { state: 'blocked', reason: ready }
  if (!open(control)) return { state: 'blocked', reason: 'stopped' }
  return exerciseClaim(ready, dependencies, control, stop)
}
