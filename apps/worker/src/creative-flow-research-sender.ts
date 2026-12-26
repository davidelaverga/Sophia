// Adapter for the injected FundedResearchPrivateAccess contract. No server, vault, or transport is configured here.
import { AsyncLocalStorage } from 'node:async_hooks'
import { addAbortListener } from 'node:events'
import type { ServiceControl } from '@sophia/persistence'
import type pg from 'pg'
import { finchPilotResponses, maxFinchPilotResponsesMicros } from './creative-flow-finch-pilot-responses.ts'
import { openAIRequestExpiry, type PrivateOpenAIRequestInit } from './creative-flow-openai-http.ts'
import {
  RESEARCH_ROUTE,
  claimCreativeFlowResearch,
  recordCreativeFlowResearchResponse,
  withCreativeFlowResearchSend,
  type ResearchClaimRequest,
  type ResearchApprovalTerms,
  type ResearchSendAuthority,
  type ResearchRequestEvidence,
  type ResearchResponseEvidence,
  type ResearchVaultLocator,
} from './creative-flow-research-ledger.ts'
import { inspectResearchResponse, matchesResearchRequest, researchSha256 } from './creative-flow-research-metering.ts'
import type { OrderResearchRequest } from './creative-flow-research-readiness.ts'

const endpoint = 'https://api.openai.com/v1/responses'
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const unit = /^[\w.-]{1,160}$/
const session = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/
const researchTools = new Set([
  'research_read_context',
  'research_write_draft',
  'research_submit_result',
  'research_report_blocker',
])
const vaultKeys = ['projectId', 'ownerId', 'payerAccountId', 'vaultRef', 'providerOrg', 'providerProject'] as const
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export interface CreativeFlowResearchPolicy extends ResearchVaultLocator, ResearchApprovalTerms {
  readonly policySha256: string
  readonly executorDigest: string
  readonly boundMicros: number
  readonly timeoutMs: number
}

interface SenderOptions {
  readonly privateSender: pg.Pool
  /** A separate existing API service connector. No sender grant is given to it. */
  readonly order?: OrderResearchRequest
  readonly policy: CreativeFlowResearchPolicy
  readonly taskId?: string
  readonly resolveQualifiedVault: (
    locator: ResearchVaultLocator,
    signal: AbortSignal,
  ) => Promise<ResearchVaultLocator & { readonly credential: string }>
  /** Allocated only for the committed send, under its current database authority. */
  readonly openTransport: () => (url: string, init: PrivateOpenAIRequestInit) => Promise<Response>
}

type ClaimTicket = NonNullable<Awaited<ReturnType<typeof claimCreativeFlowResearch>>>['ticket']

type Call =
  | { phase: 'unused' | 'spent' }
  | {
      phase: 'claimed'
      ticket: ClaimTicket
      authority: ResearchSendAuthority
      control: ServiceControl
    }
  | {
      phase: 'ready'
      ticket: ClaimTicket
      authority: ResearchSendAuthority
      control: ServiceControl
      credential: string
    }
  | {
      phase: 'received'
      control: ServiceControl
      reservationId: string
      receipt: ResearchResponseEvidence
    }

const matchesVault = (actual: ResearchVaultLocator, expected: ResearchVaultLocator) =>
  vaultKeys.every((key) => actual[key] === expected[key])

function vaultOf({ projectId, ownerId, payerAccountId, vaultRef, providerOrg, providerProject }: ResearchVaultLocator) {
  return Object.freeze({ projectId, ownerId, payerAccountId, vaultRef, providerOrg, providerProject })
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max
}

function validPolicy(policy: CreativeFlowResearchPolicy): boolean {
  return (
    [policy.projectId, policy.ownerId, policy.payerAccountId, policy.vaultRef, policy.resourceId].every((id) =>
      uuid.test(id),
    ) &&
    researchSha256.test(policy.executorDigest) &&
    researchSha256.test(policy.policySha256) &&
    [policy.providerOrg, policy.providerProject].every((ref) => /^[\w-]{1,128}$/.test(ref)) &&
    /^[\w.-]{1,100}$/.test(policy.model) &&
    inRange(policy.boundMicros, 1, 150_000_000) &&
    inRange(policy.maxInputBytes, 1, 262_144) &&
    inRange(policy.maxOutputTokens, 16, 16_000) &&
    inRange(policy.timeoutMs, 1, 120_000)
  )
}

function freezeApprovalTerms(policy: CreativeFlowResearchPolicy) {
  const approval = Object.freeze({ ...policy.approval })
  const prices = Object.freeze({ ...policy.prices })
  if (
    ![approval.executorId, approval.approvalRef].every((id) => typeof id === 'string' && uuid.test(id)) ||
    typeof approval.senderLogin !== 'string' ||
    approval.senderLogin.length === 0 ||
    Buffer.byteLength(approval.senderLogin, 'utf8') > 63 ||
    approval.senderLogin.includes('\0') ||
    !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}(?::?\d{2})?)$/.test(approval.expiresAt) ||
    approval.serviceTier !== 'default' ||
    approval.cacheRetention !== 'default' ||
    !/^[A-Za-z0-9_.-]{1,100}$/.test(approval.pricingRegion) ||
    !inRange(policy.framingTokens, 1, 262_144) ||
    ![prices.input, prices.cacheRead, prices.cacheWrite, prices.output].every(
      (price) => Number.isFinite(price) && price >= 0 && price <= 1000,
    )
  ) {
    throw new Error('Invalid private Research approval')
  }
  return Object.freeze({ ...policy, approval, prices })
}

function qualifyPilotMeter(policy: CreativeFlowResearchPolicy) {
  const { prices, maxInputBytes, framingTokens, maxOutputTokens, boundMicros } = policy
  const { price } = finchPilotResponses
  if (
    !inRange(maxInputBytes, 1, 262_144) ||
    !inRange(maxOutputTokens, 16, 16_000) ||
    prices.input !== price.inputMicrosPerMillion / 1_000_000 ||
    prices.cacheRead !== price.cachedMicrosPerMillion / 1_000_000 ||
    prices.cacheWrite !== price.cacheWriteMicrosPerMillion / 1_000_000 ||
    prices.output !== price.outputMicrosPerMillion / 1_000_000 ||
    boundMicros !== maxFinchPilotResponsesMicros(maxInputBytes + framingTokens, maxOutputTokens)
  )
    throw new Error('Invalid private Research pilot rates')
}

function copyRequest({
  tokenSha256,
  runtimeUnitId,
  bridgeInstanceId,
  request,
}: ResearchClaimRequest): ResearchClaimRequest {
  const { attemptId, reservationId, nativeSessionId } = request
  if (
    tokenSha256.byteLength !== 32 ||
    !unit.test(runtimeUnitId) ||
    !unit.test(bridgeInstanceId) ||
    !uuid.test(attemptId) ||
    !uuid.test(reservationId) ||
    !session.test(nativeSessionId)
  ) {
    throw new Error('Invalid scoped Research claim')
  }
  return {
    tokenSha256: Buffer.from(tokenSha256),
    runtimeUnitId,
    bridgeInstanceId,
    request: { attemptId, reservationId, nativeSessionId },
  }
}

function matchesClaimEvidence(value: unknown, evidence: ResearchRequestEvidence): value is Record<string, unknown> {
  return record(value) && value.policySha256 === evidence.policySha256 && value.requestSha256 === evidence.requestSha256
}

function boundAuthority(
  value: unknown,
  policy: CreativeFlowResearchPolicy,
  reservationId: string,
  evidence: ResearchRequestEvidence,
): ResearchSendAuthority {
  if (
    !matchesClaimEvidence(value, evidence) ||
    !vaultKeys.every((key) => value[key] === policy[key]) ||
    value.executorDigest !== policy.executorDigest ||
    value.resourceId !== policy.resourceId ||
    value.boundMicros !== policy.boundMicros ||
    value.routeId !== RESEARCH_ROUTE ||
    value.reservationId !== reservationId ||
    typeof value.taskId !== 'string' ||
    !uuid.test(value.taskId) ||
    typeof value.expiresAt !== 'string' ||
    !(Date.parse(value.expiresAt) > Date.now())
  ) {
    throw new Error('Research claim unavailable')
  }
  return Object.freeze({
    ...vaultOf(policy),
    resourceId: policy.resourceId,
    executorDigest: policy.executorDigest,
    routeId: RESEARCH_ROUTE,
    taskId: value.taskId,
    reservationId,
    expiresAt: value.expiresAt,
    boundMicros: policy.boundMicros,
  })
}

function remaining(
  timeoutMs: number,
  signal: AbortSignal,
  prior?: ServiceControl,
  authority?: ResearchSendAuthority,
): ServiceControl {
  const now = performance.now()
  const wall = authority ? Date.parse(authority.expiresAt) - Date.now() : timeoutMs
  const deadline = Math.min(now + wall, prior?.deadline ?? now + timeoutMs)
  const ms = Math.floor(deadline - now)
  signal.throwIfAborted()
  prior?.signal.throwIfAborted()
  if (ms < 1) throw new Error('Research send expired')
  return { signal: AbortSignal.any([signal, prior?.signal ?? signal, AbortSignal.timeout(ms)]), deadline }
}

async function bounded<T>(signal: AbortSignal, operation: () => Promise<T>): Promise<T> {
  signal.throwIfAborted()
  const { promise: aborted, reject } = Promise.withResolvers<never>()
  const listener = addAbortListener(signal, () => reject(new Error('Research operation aborted')))
  try {
    const result = await Promise.race([operation(), aborted])
    signal.throwIfAborted()
    return result
  } catch {
    // Do not surface credential resolver or transport errors.
    throw new Error('Private Research operation unavailable')
  } finally {
    listener[Symbol.dispose]()
  }
}

export function matchesFinchPilotResearchBody(body: string, maxOutputTokens: number): boolean {
  return approvedBody(body, finchPilotResponses.model, maxOutputTokens, true)
}

export function matchesIncumbentResearchBody(body: string, model: string, maxOutputTokens: number): boolean {
  return approvedBody(body, model, maxOutputTokens, false)
}

function matchesApprovedResearchBody(
  body: string,
  policy: Pick<CreativeFlowResearchPolicy, 'model' | 'maxOutputTokens'>,
) {
  const { model, maxOutputTokens } = policy
  return model === finchPilotResponses.model
    ? matchesFinchPilotResearchBody(body, maxOutputTokens)
    : matchesIncumbentResearchBody(body, model, maxOutputTokens)
}

function approvedBody(body: string, model: string, maxOutputTokens: number, pilot: boolean) {
  let payload: unknown
  try {
    payload = JSON.parse(body)
  } catch {
    return false
  }
  return (
    record(payload) &&
    approvedBodyShape(payload, body, maxOutputTokens, pilot) &&
    payload.model === model &&
    payload.service_tier === 'default' &&
    payload.max_output_tokens === maxOutputTokens &&
    payload.store === false &&
    payload.stream === false &&
    payload.parallel_tool_calls === false &&
    Array.isArray(payload.input) &&
    approvedTools(payload.tools)
  )
}

function approvedBodyShape(
  payload: Record<string, unknown>,
  body: string,
  maxOutputTokens: number,
  pilot: boolean,
): boolean {
  if (Object.keys(payload).length !== (pilot ? 9 : 8)) return false
  if (!pilot) return true
  return (
    Number.isSafeInteger(maxOutputTokens) &&
    maxOutputTokens > 0 &&
    body.isWellFormed() &&
    JSON.stringify(payload) === body &&
    record(payload.reasoning) &&
    Object.keys(payload.reasoning).length === 1 &&
    payload.reasoning.effort === finchPilotResponses.reasoningEffort
  )
}

function approvedTools(tools: unknown): boolean {
  if (!Array.isArray(tools) || tools.length !== researchTools.size) return false
  const names = new Set<string>()
  for (const tool of tools) {
    if (!record(tool) || tool.type !== 'function' || typeof tool.name !== 'string' || !researchTools.has(tool.name))
      return false
    names.add(tool.name)
  }
  return names.size === researchTools.size
}

function providerRequest(
  url: string,
  init: RequestInit,
  policy: CreativeFlowResearchPolicy,
  authorization: { credential: string; evidence: ResearchRequestEvidence },
  scope: { signal: AbortSignal; expiresAt: number },
): PrivateOpenAIRequestInit {
  const headers = new Headers(init.headers)
  const userAgent = headers.get('user-agent')
  if (
    url !== endpoint ||
    init.method !== 'POST' ||
    init.redirect !== 'error' ||
    headers.get('authorization') !== `Bearer ${authorization.credential}` ||
    headers.get('openai-organization') !== policy.providerOrg ||
    headers.get('openai-project') !== policy.providerProject ||
    headers.get('content-type') !== 'application/json' ||
    typeof init.body !== 'string' ||
    !matchesResearchRequest(init.body, authorization.evidence) ||
    !matchesApprovedResearchBody(init.body, policy)
  ) {
    throw new Error('Research request exceeds its qualification')
  }
  return {
    method: 'POST',
    redirect: 'error',
    body: init.body,
    signal: scope.signal,
    [openAIRequestExpiry]: scope.expiresAt,
    headers: {
      ...(userAgent && { 'User-Agent': userAgent }),
      authorization: `Bearer ${authorization.credential}`,
      'content-type': 'application/json',
      'OpenAI-Organization': policy.providerOrg,
      'OpenAI-Project': policy.providerProject,
    },
  }
}

class ResearchAccess {
  private readonly options: SenderOptions
  private readonly scopes = new AsyncLocalStorage<{ call: Call; evidence: ResearchRequestEvidence }>()

  /** Gate only the ledger transaction. Vault lookup and provider response streaming stay outside this queue. */
  private inDatabase<T>(run: () => Promise<T>): Promise<T> {
    return this.options.order ? this.options.order(run) : run()
  }

  constructor(options: SenderOptions) {
    const policy = freezeApprovalTerms(options.policy)
    if (!validPolicy(policy)) {
      throw new Error('Invalid private Research qualification')
    }
    if (policy.model === finchPilotResponses.model) qualifyPilotMeter(policy)
    this.options = { ...options, policy }
  }

  claim = async (input: ResearchClaimRequest, signal: AbortSignal) => {
    const { policy, privateSender } = this.options
    const frame = this.scopes.getStore()
    if (frame?.call.phase !== 'unused') throw new Error('No unused Research send scope')
    frame.call = { phase: 'spent' }
    if (policy.model !== finchPilotResponses.model) throw new Error('Private Research requires the owner-metered model')
    const request = copyRequest(input)
    const control = remaining(policy.timeoutMs, signal)
    const { evidence } = frame
    const claim = await this.inDatabase(() =>
      claimCreativeFlowResearch(privateSender, request, { evidence, terms: policy }, control, (value) => {
        const authority = boundAuthority(value, policy, request.request.reservationId, evidence)
        if (this.options.taskId !== undefined && authority.taskId !== this.options.taskId)
          throw new Error('Research claim belongs to another operation')
        return authority
      }),
    )
    control.signal.throwIfAborted()
    if (!claim) return null
    const { authority } = claim
    frame.call = { phase: 'claimed', ticket: claim.ticket, authority, control }
    return authority
  }
  resolveVault = async (locator: ResearchVaultLocator, signal: AbortSignal) => {
    const { policy, resolveQualifiedVault } = this.options
    const frame = this.scopes.getStore()
    if (frame?.call.phase !== 'claimed' || !matchesVault(locator, frame.call.authority)) {
      throw new Error('No matching Research vault claim')
    }
    const { ticket, authority, control: prior } = frame.call
    frame.call = { phase: 'spent' }
    const control = remaining(policy.timeoutMs, signal, prior, authority)
    const expected = vaultOf(authority)
    const value = await bounded(control.signal, () => resolveQualifiedVault(expected, control.signal))
    if (
      !matchesVault(value, expected) ||
      typeof value.credential !== 'string' ||
      !value.credential ||
      /\s/.test(value.credential)
    ) {
      throw new Error('Qualified Research vault unavailable')
    }
    frame.call = { phase: 'ready', ticket, authority, control, credential: value.credential }
    return value.credential
  }
  fetch = async (url: string, init: RequestInit) => {
    const { policy, privateSender, openTransport } = this.options
    const frame = this.scopes.getStore()
    if (frame?.call.phase !== 'ready' || !init.signal) throw new Error('No qualified Research send scope')
    const { ticket, authority, control: prior, credential } = frame.call
    frame.call = { phase: 'spent' }
    const control = remaining(policy.timeoutMs, init.signal, prior, authority)
    const { evidence } = frame
    const outbound = providerRequest(
      url,
      init,
      policy,
      { credential, evidence },
      {
        signal: control.signal,
        expiresAt: Date.parse(authority.expiresAt),
      },
    )
    const { response } = await this.inDatabase(() =>
      withCreativeFlowResearchSend(privateSender, ticket, authority, control, () => {
        const launched = bounded(control.signal, () => openTransport()(endpoint, outbound))
        // Preserve uncertainty if the scope transaction fails after launching the request.
        void launched.catch(() => undefined)
        return { response: launched }
      }),
    )
    const received = await bounded(control.signal, async () =>
      inspectResearchResponse(await response, evidence, policy.model, control.signal),
    )
    frame.call = { phase: 'received', control, reservationId: authority.reservationId, receipt: received.receipt }
    return received.response
  }

  withSendScope = <T extends { readonly providerRequestId: string }>(
    evidence: ResearchRequestEvidence,
    send: () => Promise<T>,
  ) => {
    const { policy, privateSender } = this.options
    if (evidence.policySha256 !== policy.policySha256 || evidence.boundMicros !== policy.boundMicros)
      throw new Error('Private Research approval does not match the request')
    const frame: { call: Call; evidence: ResearchRequestEvidence } = {
      call: { phase: 'unused' },
      evidence: Object.freeze({ ...evidence }),
    }
    return this.scopes.run(frame, async () => {
      try {
        const outcome = await send()
        if (frame.call.phase !== 'received') throw new Error('Private Research response was not verified')
        const { reservationId, receipt, control } = frame.call
        if (outcome.providerRequestId !== receipt.responseId) {
          throw new Error('Installed Research response differs from the private receipt')
        }
        await this.inDatabase(() => recordCreativeFlowResearchResponse(privateSender, reservationId, receipt, control))
        return outcome
      } finally {
        frame.call = { phase: 'spent' }
      }
    })
  }
}

/** The host wraps each FundedResearchSender.send in withSendScope. No process-wide or cross-call claim is held. */
export function createCreativeFlowResearchAccess(options: SenderOptions) {
  const { claim, resolveVault, fetch, withSendScope } = new ResearchAccess(options)
  return { access: { claim, resolveVault, fetch }, withSendScope }
}
