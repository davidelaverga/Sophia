import { isDeepStrictEqual } from 'node:util'
import { finchPilotResponses, maxFinchPilotResponsesMicros } from './creative-flow-finch-pilot-responses.ts'
import type pg from 'pg'
import type { ServiceControl } from '@sophia/persistence'
import type { FinchSettledJournalEntry } from './creative-flow-finch-reconcile.ts'
import { bindFinchOpenAIResponses, openAIResponsesEndpoint } from './creative-flow-openai-http.ts'
import {
  privateFinchLedger,
  type FinchClaim,
  type FinchLedgerOutcome,
  type FinchLedgerReceipt,
  type FinchPayer,
  type FinchSenderLogin,
} from './creative-flow-finch-ledger.ts'
import {
  assertFinchBody,
  exactFinchKeys,
  finchCount,
  finchCutoff,
  finchHash,
  finchModel,
  isFundedFinchModel,
  finchPhase,
  finchProvider,
  finchReceipt,
  finchSha,
  finchUuid,
  finchWireLimit,
  observeFinchMeter,
  type FinchObservedMeter,
  type FinchPhase,
  type FinchReceiptEvidence,
  type FundedFinchCallBinding,
  type FundedFinchModel,
  type FundedFinchDispatchRequest,
  type FundedFinchSettlement,
} from './creative-flow-finch-wire.ts'

const toolPins = {
  b1: '9de988db26ef7e75ab5d1503cc9d66eece4b687c496f1a9a7fa937055724a3e5',
  b2: '8c2de50f5bbff059da40aa6064df6539d74b0b01779bdb1e3538d5951ce604c9',
} as const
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
type FinchScope = Pick<FundedFinchCallBinding, (typeof scopeKeys)[number]>
const callKeys = [
  ...scopeKeys,
  'stage',
  'routeId',
  'provider',
  'model',
  'callId',
  'ordinal',
  'nativeReservationId',
  'requestSha256',
  'inputBound',
  'boundMicros',
] as const

interface FinchApproval extends FinchScope, FinchPayer, FinchSenderLogin {
  readonly model?: FundedFinchModel
  readonly approvalRef: string
  readonly bundleSha256: string
  readonly toolSchemaSha256: string
  readonly maxInputBytes: number
  readonly framingTokens: number
  readonly timeoutMs: number
  readonly stop: AbortSignal
}

interface FinchVaultRequest extends FinchPayer {
  readonly approvalRef: string
  readonly bundleSha256: string
  readonly projectId: string
  readonly operationId: string
  readonly taskId: string
  readonly payerResourceId: string
  readonly claimId: string
  readonly expiresAt: string
}

type FinchVaultCredential = FinchVaultRequest & { readonly sourceName: string; readonly credential: string }

export interface FinchEdgeEvidence {
  readonly approvalRef: string
  readonly bundleSha256: string
  readonly callId: string
  readonly inputBound: number
  readonly maxOutputTokens: number
  readonly boundMicros: number
  readonly claimId: string
  readonly operationId: string
  readonly taskId: string
  readonly nativeReservationId: string
  readonly requestSha256: string
  readonly phase: FinchPhase
  readonly ordinal: number
  readonly responseSha256?: string
  readonly observed?: FinchObservedMeter
  readonly settledClosure?: FinchSettledJournalEntry
}

export interface PrivateFinchSenderSession {
  readonly approval: FinchApproval
  readonly privateSender: pg.Pool
  readonly vaultSource: string
  readonly vault: {
    readonly name: string
    read(request: FinchVaultRequest, signal: AbortSignal): Promise<FinchVaultCredential | null>
  }
  /** An operator-owned durable private journal. It receives metering only, without credentials or request/response content. */
  readonly journal: { write(evidence: FinchEdgeEvidence, signal: AbortSignal): Promise<boolean> }
}

type Call = {
  readonly binding: FundedFinchCallBinding
  readonly pending: AbortController
  claim?: FinchClaim
  evidence?: FinchReceiptEvidence
  delivered?: true
  recordAttempt?: { readonly outcome: FinchLedgerOutcome; receipt?: FinchLedgerReceipt }
}

function denied(): Error {
  return new Error('Private Finch sender refused')
}

function validApprover(approval: FinchApproval) {
  return (
    [approval.executorDigest, approval.tokenSha256, approval.bundleSha256].every((value) => finchHash.test(value)) &&
    [
      approval.approvalRef,
      approval.bridgeInstanceId,
      approval.projectId,
      approval.nativeResourceId,
      approval.payerResourceId,
      approval.attemptId,
      approval.commandId,
      approval.ownerId,
      approval.payerAccountId,
      approval.vaultRef,
    ].every((id) => finchUuid.test(id)) &&
    [approval.providerOrg, approval.providerProject, approval.runtimeUnitId].every((id) =>
      /^[\w.-]{1,160}$/.test(id),
    ) &&
    typeof approval.senderLogin === 'string' &&
    approval.senderLogin.length > 0 &&
    finchCount(approval.senderRoleOid) &&
    approval.senderRoleOid > 0 &&
    approval.senderRoleOid <= 0xffffffff
  )
}

function validPhase(approval: FinchApproval, expiry: number) {
  const { phase, stop, timeoutMs } = approval
  return (
    ['b1', 'b2'].includes(phase) &&
    approval.toolSchemaSha256 === toolPins[phase] &&
    expiry <= finchCutoff &&
    expiry - timeoutMs >= Date.now() &&
    new Date(expiry).toISOString() === approval.expiresAt &&
    stop instanceof AbortSignal &&
    !stop.aborted &&
    approval.nativeSessionId === 'sophia-' + approval.attemptId &&
    (phase === 'b1' ? approval.revisionBindingSha256 === null : finchHash.test(approval.revisionBindingSha256 ?? ''))
  )
}

function qualifyApproval(session: PrivateFinchSenderSession) {
  const approval = Object.freeze({ ...session.approval })
  if (approval.model !== undefined && !isFundedFinchModel(approval.model)) throw denied()
  if (!validApprover(approval) || !validLimits(approval) || !validPhase(approval, Date.parse(approval.expiresAt)))
    throw denied()
  if (
    !/^[a-z][a-z0-9._-]{0,62}$/.test(session.vaultSource) ||
    session.vault.name !== session.vaultSource ||
    typeof session.vault.read !== 'function' ||
    typeof session.journal.write !== 'function'
  )
    throw denied()
  return approval
}

function validLimits(approval: FinchApproval) {
  const { maxCalls, maxInputBytes, framingTokens, maxOutputTokens, timeoutMs, authorityEpoch } = approval
  return (
    [maxCalls, maxInputBytes, framingTokens, maxOutputTokens, timeoutMs, authorityEpoch].every(finchCount) &&
    maxCalls >= 1 &&
    maxCalls <= 8 &&
    maxInputBytes >= 1 &&
    maxInputBytes <= finchWireLimit &&
    framingTokens >= 1 &&
    maxOutputTokens >= 16 &&
    maxOutputTokens <= 16_000 &&
    maxInputBytes + framingTokens + maxOutputTokens < 272_000 &&
    timeoutMs >= 1 &&
    timeoutMs <= 120_000
  )
}

function validOrdinal(binding: FundedFinchCallBinding, maxCalls: number) {
  const { ordinal, callId, nativeReservationId, requestSha256 } = binding
  return (
    callId.startsWith('llm-') &&
    finchUuid.test(callId.slice(4)) &&
    finchUuid.test(nativeReservationId) &&
    finchHash.test(requestSha256) &&
    finchCount(ordinal) &&
    ordinal > 0 &&
    ordinal <= maxCalls
  )
}

function validCall(binding: FundedFinchCallBinding, approval: FinchApproval) {
  const { phase, stage, routeId, model, provider, inputBound, maxOutputTokens, boundMicros } = binding
  return (
    exactFinchKeys(binding, callKeys) &&
    scopeKeys.every((key) => binding[key] === approval[key]) &&
    isDeepStrictEqual(
      [stage, routeId, model, provider],
      ['prototype', finchPhase[phase].routeId, approval.model ?? finchModel, finchProvider],
    ) &&
    validOrdinal(binding, approval.maxCalls) &&
    inputBound === approval.maxInputBytes + approval.framingTokens &&
    boundMicros ===
      (model === finchPilotResponses.model
        ? maxFinchPilotResponsesMicros(inputBound, maxOutputTokens)
        : Math.ceil((25 * inputBound + 100 * maxOutputTokens) / 10))
  )
}

function serviceControl(signal: AbortSignal, budgetMs: number): ServiceControl {
  signal.throwIfAborted()
  const ms = Math.floor(budgetMs)
  if (ms < 1) throw denied()
  return { signal: AbortSignal.any([signal, AbortSignal.timeout(ms)]), deadline: performance.now() + ms }
}

function vaultRequest(claim: FinchClaim, approval: FinchApproval): FinchVaultRequest {
  const { bundleSha256 } = approval
  const {
    approvalRef,
    projectId,
    operationId,
    taskId,
    payerResourceId,
    claimId,
    expiresAt,
    payerAccountId,
    ownerId,
    vaultRef,
    providerOrg,
    providerProject,
  } = claim
  return Object.freeze({
    approvalRef,
    bundleSha256,
    projectId,
    operationId,
    taskId,
    payerResourceId,
    claimId,
    expiresAt,
    payerAccountId,
    ownerId,
    vaultRef,
    providerOrg,
    providerProject,
  })
}

function wireReceipt(binding: FundedFinchCallBinding) {
  return {
    callId: binding.callId,
    nativeReservationId: binding.nativeReservationId,
    requestSha256: binding.requestSha256,
  }
}

function edgeBinding(approval: FinchApproval, binding: FundedFinchCallBinding, claim: FinchClaim): FinchEdgeEvidence {
  return {
    approvalRef: approval.approvalRef,
    bundleSha256: approval.bundleSha256,
    callId: binding.callId,
    inputBound: binding.inputBound,
    maxOutputTokens: binding.maxOutputTokens,
    boundMicros: binding.boundMicros,
    claimId: claim.claimId,
    operationId: claim.operationId,
    taskId: claim.taskId,
    nativeReservationId: binding.nativeReservationId,
    requestSha256: binding.requestSha256,
    phase: binding.phase,
    ordinal: binding.ordinal,
  }
}

async function acceptedProviderResponse(
  response: Response,
  call: Call,
  edge: FinchEdgeEvidence,
  session: PrivateFinchSenderSession,
) {
  if (!response.ok) throw denied()
  const bytes = new Uint8Array(await response.arrayBuffer())
  let value: unknown
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    // Invalid wire data contributes a digest to the private journal, without retaining its content.
  }
  const observed = observeFinchMeter(value, call.binding.model)
  await persistEdge(session, { ...edge, responseSha256: finchSha(bytes), observed })
  call.evidence = finchReceipt(value, observed, call.binding)
  return value
}

async function persistEdge(session: PrivateFinchSenderSession, edge: FinchEdgeEvidence) {
  const signal = AbortSignal.timeout(2000)
  const acknowledged = await boundedFinch(signal, () => session.journal.write(Object.freeze(edge), signal))
  if (!acknowledged) throw denied()
}

async function boundedFinch<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  const { promise, reject } = Promise.withResolvers<never>()
  const abort = () => reject(denied())
  signal.throwIfAborted()
  signal.addEventListener('abort', abort, { once: true })
  try {
    const value = await Promise.race([run(), promise])
    signal.throwIfAborted()
    return value
  } finally {
    signal.removeEventListener('abort', abort)
  }
}

function buildOutcome(
  binding: FundedFinchCallBinding,
  output: FundedFinchSettlement,
  evidence?: FinchReceiptEvidence,
): FinchLedgerOutcome {
  if (output.outcome === 'uncertain') return { outcome: 'uncertain', requestSha256: binding.requestSha256 }
  if (!evidence || output.providerRequestId !== evidence.responseId || output.costMicros !== evidence.costMicros)
    throw denied()
  const { inputTokens, cachedTokens, cacheWriteTokens, outputTokens, totalTokens } = evidence
  if (
    !isDeepStrictEqual(output.usage, {
      inputTokens: inputTokens - cachedTokens - cacheWriteTokens,
      cacheReadTokens: cachedTokens,
      cacheWriteTokens,
      outputTokens,
      totalTokens,
    })
  )
    throw denied()
  return { ...evidence, outcome: 'settled', requestSha256: binding.requestSha256 }
}

function settlementBinding(output: FundedFinchSettlement): FundedFinchCallBinding {
  if (!['settled', 'uncertain'].includes(output.outcome)) throw denied()
  if (output.outcome === 'settled') {
    const { outcome: _, providerRequestId: _id, costMicros: _cost, usage: _usage, ...binding } = output
    return binding
  }
  const { outcome: _, ...binding } = output
  return binding
}

class FinchPrivateSender {
  private readonly calls = new Map<number, Call>()
  private readonly responseIds = new Set<string>()
  private readonly approval: FinchApproval
  private readonly ledger: ReturnType<typeof privateFinchLedger>

  private readonly session: PrivateFinchSenderSession

  constructor(session: PrivateFinchSenderSession) {
    this.session = session
    this.approval = qualifyApproval(session)
    this.ledger = privateFinchLedger(session.privateSender, this.approval, this.approval)
  }

  private async credential(claim: FinchClaim, signal: AbortSignal): Promise<string> {
    const request = vaultRequest(claim, this.approval)
    const received = await boundedFinch(signal, () => this.session.vault.read(request, signal))
    if (!received) throw denied()
    const { sourceName, credential, ...pins } = received
    if (
      sourceName !== this.session.vaultSource ||
      !isDeepStrictEqual(pins, request) ||
      typeof credential !== 'string' ||
      !/^[\x21-\x7e]{1,1024}$/.test(credential)
    )
      throw denied()
    return credential
  }

  private async callProvider(request: FundedFinchDispatchRequest, call: Call, claim: FinchClaim, signal: AbortSignal) {
    const { session, approval } = this
    const { binding } = call
    const edge = edgeBinding(approval, binding, claim)
    await persistEdge(session, edge)
    const credential = await this.credential(claim, signal)
    const cutoff = Math.min(finchCutoff, Date.parse(binding.expiresAt), Date.parse(claim.expiresAt))
    const control = serviceControl(signal, Math.min(approval.timeoutMs, cutoff - Date.now()))
    const transport = bindFinchOpenAIResponses({
      providerOrg: claim.providerOrg,
      providerProject: claim.providerProject,
      model: binding.model,
      maxOutputTokens: binding.maxOutputTokens,
      maxRequestBytes: approval.maxInputBytes,
      maxResponseBytes: finchWireLimit,
      timeoutMs: approval.timeoutMs,
      expiresAt: cutoff,
      latestStart: cutoff - approval.timeoutMs,
      stop: approval.stop,
      matchesBody: (body) => finchSha(body) === binding.requestSha256,
    })
    const { response } = await this.ledger.authorize(
      binding,
      { claim, requestBytes: Buffer.byteLength(request.body) },
      control,
      () => {
        const launched = transport(openAIResponsesEndpoint, {
          method: 'POST',
          redirect: 'error',
          body: request.body,
          signal: control.signal,
          headers: {
            Authorization: 'Bearer ' + credential,
            'Content-Type': 'application/json',
            'OpenAI-Organization': claim.providerOrg,
            'OpenAI-Project': claim.providerProject,
          },
        }).then((incoming) => acceptedProviderResponse(incoming, call, edge, session))
        void launched.catch(() => undefined)
        return { response: launched }
      },
    )
    return boundedFinch(control.signal, () => response)
  }

  dispatch = async (request: FundedFinchDispatchRequest, signal: AbortSignal) => {
    try {
      const { body, ...binding } = request
      const { approval } = this
      const expiry = Date.parse(binding.expiresAt)
      if (
        !validCall(binding, approval) ||
        this.calls.has(binding.ordinal) ||
        !(expiry - approval.timeoutMs >= Date.now())
      )
        throw denied()
      assertFinchBody(request, approval, approval.model ?? finchModel)
      const pending = new AbortController()
      const control = serviceControl(AbortSignal.any([signal, approval.stop, pending.signal]), approval.timeoutMs)
      const call: Call = { binding: Object.freeze(binding), pending }
      this.calls.set(binding.ordinal, call)
      const claim = await this.ledger.claim(binding, Buffer.byteLength(body), control)
      call.claim = claim
      const response = await this.callProvider({ ...binding, body }, call, claim, control.signal)
      const id = call.evidence?.responseId
      if (!id || this.responseIds.has(id)) throw denied()
      this.responseIds.add(id)
      call.delivered = true
      return { ...wireReceipt(binding), response }
    } catch {
      throw denied()
    }
  }

  private async commitOutcome(call: Call, claim: FinchClaim, outcome: FinchLedgerOutcome, signal: AbortSignal) {
    if (call.recordAttempt) {
      if (call.recordAttempt.receipt && isDeepStrictEqual(outcome, call.recordAttempt.outcome))
        return call.recordAttempt.receipt
      throw denied()
    }
    const recordAttempt: NonNullable<Call['recordAttempt']> = { outcome }
    call.recordAttempt = recordAttempt
    if (outcome.outcome === 'settled') {
      const { senderLogin, senderRoleOid } = this.approval
      await persistEdge(this.session, {
        ...edgeBinding(this.approval, call.binding, claim),
        settledClosure: Object.freeze({
          approvalRef: claim.approvalRef,
          projectId: claim.projectId,
          operationId: claim.operationId,
          claimId: claim.claimId,
          callId: claim.callId,
          nativeReservationId: claim.nativeReservationId,
          requestSha256: claim.requestSha256,
          senderLogin,
          senderRoleOid,
          outcome: Object.freeze(outcome),
        }),
      })
    }
    const receipt = await this.ledger.record(claim, outcome, serviceControl(signal, 10_000))
    recordAttempt.receipt = Object.freeze(receipt)
    return recordAttempt.receipt
  }

  private settleUnclaimed(binding: FundedFinchCallBinding, call: Call | undefined) {
    if (!call) this.calls.set(binding.ordinal, { binding: Object.freeze(binding), pending: new AbortController() })
    call?.pending.abort()
    return { ...wireReceipt(binding), outcome: 'uncertain' } as const
  }

  settle = async (request: FundedFinchSettlement, signal: AbortSignal): Promise<FinchLedgerReceipt> => {
    try {
      signal.throwIfAborted()
      const binding = settlementBinding(request)
      if (!validCall(binding, this.approval)) throw denied()
      const call = this.calls.get(binding.ordinal)
      if (call && !isDeepStrictEqual(binding, call.binding)) throw denied()
      if (request.outcome === 'uncertain' && !call?.claim) return this.settleUnclaimed(binding, call)
      if (!call?.claim) throw denied()
      if (request.outcome === 'uncertain') call.pending.abort()
      const outcome = buildOutcome(binding, request, call.delivered ? call.evidence : undefined)
      return await this.commitOutcome(call, call.claim, outcome, signal)
    } catch {
      throw denied()
    }
  }
}

/** Bootstrap with the measured native attempt, original private login, named vault and protected metering journal. */
export function createPrivateFinchSender(session: PrivateFinchSenderSession) {
  const { dispatch, settle } = new FinchPrivateSender(session)
  return { dispatch, settle }
}
