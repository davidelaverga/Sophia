/** Private, model-only path for funded native Finch. The stock plugin never constructs this dependency. */
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { brandString } from '@deepseek-ai/dsh-brand'
import { LlmAdapter } from '@deepseek-ai/dsh-llm'
import type { ContentBlock, GenerateOptions, ReasoningEffortId, StreamChunk, ToolCallId } from '@deepseek-ai/dsh-llm'
import { parameterSchemaSpecToJsonSchema } from '@deepseek-ai/dsh-tools'
import {
  FINCH_RESULT_TOOL, FINCH_TOOL_DIGEST, INTERACTIVE_ROUTE, INTERACTIVE_TOOL, REVISION_RESULT_TOOL, REVISION_ROUTE, interactiveInputSchema,
} from './native-interactive.js'
import type { InteractiveSettings } from './native-interactive.js'
import { revisionInputSchema, revisionResultSchema } from './native-interactive-revision.js'
import { sourcedFinchResultSchema } from './native-interactive-sourced.js'
import { FINCH_PILOT_EFFORT as EFFORT, FINCH_PILOT_MODEL, FINCH_PILOT_PRICES as PRICES } from './finch-pilot-responses.js'

export const FUNDED_FINCH_PROVIDER = 'openai-creative-flow-finch'
export const FUNDED_FINCH_MODEL = 'gpt-6.1-sol'
export type FundedFinchModel = typeof FUNDED_FINCH_MODEL | typeof FINCH_PILOT_MODEL
const DSH_EFFORT = brandString<ReasoningEffortId>(EFFORT)
const CONTEXT_CEILING = 272_000
const OUTPUT_WIRE_BYTES = 262_144
const CUTOFF = Date.parse('2027-01-09T23:00:00.000Z')
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const HASH = /^[0-9a-f]{64}$/
const CALL_ID = /^[A-Za-z0-9_-]{1,128}$/
const RESPONSE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const record = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

type Phase = 'b1' | 'b2'
type Route = typeof INTERACTIVE_ROUTE | typeof REVISION_ROUTE
interface Limits {
  readonly maxInputBytes: number
  readonly framingTokens: number
  readonly maxOutputTokens: number
  readonly maxCalls: number
}

export interface FundedFinchPolicy {
  readonly projectId: string
  readonly nativeResourceId: string
  readonly payerResourceId: string
  readonly executorDigest: string
  readonly expiresAt: string
  readonly timeoutMs: number
  readonly b1: Limits
  readonly b2: Limits
}

export function fundedFinchRoute(policy: FundedFinchPolicy, phase: Phase, model: FundedFinchModel = FUNDED_FINCH_MODEL) {
  return {
    provider: FUNDED_FINCH_PROVIDER,
    model,
    reasoningEffort: EFFORT,
    maxTokens: policy[phase].maxOutputTokens,
    prices: PRICES,
  }
}

export interface FundedFinchCallBinding {
  readonly tokenSha256: string
  readonly runtimeUnitId: string
  readonly bridgeInstanceId: string
  readonly executorDigest: string
  readonly projectId: string
  readonly nativeResourceId: string
  readonly payerResourceId: string
  readonly attemptId: string
  readonly nativeSessionId: string
  readonly commandId: string
  readonly authorityEpoch: number
  readonly stage: 'prototype'
  readonly phase: Phase
  readonly routeId: Route
  readonly revisionBindingSha256: string | null
  readonly provider: typeof FUNDED_FINCH_PROVIDER
  readonly model: FundedFinchModel
  readonly expiresAt: string
  readonly callId: string
  readonly ordinal: number
  readonly maxCalls: number
  readonly nativeReservationId: string
  readonly requestSha256: string
  readonly inputBound: number
  readonly maxOutputTokens: number
  readonly boundMicros: number
}

export interface FundedFinchDispatchRequest extends FundedFinchCallBinding {
  readonly body: string
}

interface FinchUsage {
  readonly inputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  readonly outputTokens: number
  readonly totalTokens: number
}

export type FundedFinchSettlement = FundedFinchCallBinding & (
  | { readonly outcome: 'uncertain' }
  | { readonly outcome: 'settled'; readonly providerRequestId: string; readonly costMicros: number; readonly usage: FinchUsage }
)

export interface FundedFinchPrivateAccess {
  /** Authorize, reserve, claim once and perform one provider send inside the private boundary. */
  dispatch(request: FundedFinchDispatchRequest, signal: AbortSignal): Promise<unknown>
  /** Correlate immutable provider evidence and return an exact acknowledgement. */
  settle(request: FundedFinchSettlement, signal: AbortSignal): Promise<unknown>
}

const phases = {
  b1: { routeId: INTERACTIVE_ROUTE, submit: FINCH_RESULT_TOOL },
  b2: { routeId: REVISION_ROUTE, submit: REVISION_RESULT_TOOL },
} as const

/** Provider-side allowlist from the same definitions registered in the native agent. */
export function fundedFinchToolSchemas(phase: Phase) {
  const schemas = phase === 'b1' ? [interactiveInputSchema, sourcedFinchResultSchema] : [revisionInputSchema, revisionResultSchema]
  return schemas.map(({ name, description, parameters }) => ({
    type: 'function' as const, name, description, parameters: parameterSchemaSpecToJsonSchema(parameters), strict: false as const,
  }))
}

interface PreparedFinchCall {
  readonly phase: Phase
  readonly body: string
  readonly requestSha256: string
  readonly inputBound: number
  readonly boundMicros: number
}

type Scope = Pick<FundedFinchCallBinding, 'tokenSha256' | 'runtimeUnitId' | 'bridgeInstanceId' | 'attemptId' |
  'nativeSessionId' | 'commandId' | 'authorityEpoch' | 'revisionBindingSha256' | 'callId' | 'ordinal' | 'nativeReservationId'>

function sameCall(receipt: unknown, binding: FundedFinchCallBinding): receipt is Record<string, unknown> {
  return record(receipt) && receipt.callId === binding.callId && receipt.nativeReservationId === binding.nativeReservationId &&
    receipt.requestSha256 === binding.requestSha256
}

function within<T>(signal: AbortSignal, operation: () => Promise<T>): Promise<T> {
  signal.throwIfAborted()
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    void Promise.resolve().then(() => { signal.throwIfAborted(); return operation() }).then(resolve, reject)
      .finally(() => signal.removeEventListener('abort', abort))
  })
}

function wireInput(options: GenerateOptions, allowed: ReadonlySet<string>) {
  const input: Array<Record<string, unknown>> = []
  const pending = new Set<string>()
  const used = new Set<string>()
  if (options.system) input.push({ role: 'developer', content: options.system })
  for (const message of options.messages) {
    if (message.role === 'tool') {
      if (!pending.delete(message.toolCallId)) throw new Error('ineligible Finch tool history')
      const output = message.content.map((block) => {
        if (block.type !== 'text') throw new Error('Finch tool history must be text')
        return block.text
      }).join('\n')
      input.push({ type: 'function_call_output', call_id: message.toolCallId, output })
      continue
    }
    if (pending.size) throw new Error('unfinished Finch tool history')
    for (const block of message.content) {
      if (block.type === 'text') input.push({ role: message.role === 'system' ? 'developer' : message.role, content: block.text })
      else if (message.role === 'assistant' && block.type === 'tool-call' && allowed.has(block.name) &&
        CALL_ID.test(block.id) && !used.has(block.id)) {
        used.add(block.id)
        pending.add(block.id)
        input.push({ type: 'function_call', call_id: block.id, name: block.name, arguments: block.arguments })
      } else throw new Error('ineligible Finch history block')
    }
  }
  if (pending.size) throw new Error('unfinished Finch tool history')
  return input
}

function completedResponse(value: unknown, binding: FundedFinchCallBinding) {
  if (!record(value) || Buffer.byteLength(JSON.stringify(value)) > OUTPUT_WIRE_BYTES || value.status !== 'completed' ||
    value.model !== binding.model || value.service_tier !== 'default' || !record(value.usage) || !Array.isArray(value.output)) {
    throw new Error('ineligible Finch response')
  }
  const providerRequestId = value.id
  if (typeof providerRequestId !== 'string' || RESPONSE_ID.exec(providerRequestId)?.[0] !== providerRequestId) {
    throw new Error('invalid Finch provider response ID')
  }
  const { input_tokens: input, output_tokens: output, total_tokens: total, input_tokens_details: details } = value.usage
  const cached = record(details) ? details.cached_tokens : undefined
  const written = record(details) ? details.cache_write_tokens : undefined
  if (!integer(input) || input < 1 || input > binding.inputBound || !integer(output) || output < 1 || output > binding.maxOutputTokens ||
    !integer(total) || total !== input + output || !integer(cached) || !integer(written) || cached + written > input) {
    throw new Error('unverified Finch usage')
  }
  const blocks: ContentBlock[] = []
  for (const item of value.output) {
    if (!record(item)) throw new Error('invalid Finch output item')
    if (item.type === 'reasoning') continue
    if (item.type === 'message' && item.role === 'assistant' && item.status === 'completed' && Array.isArray(item.content)) {
      for (const content of item.content) {
        if (!record(content) || content.type !== 'output_text' || typeof content.text !== 'string') throw new Error('ineligible Finch output content')
        blocks.push({ type: 'text', text: content.text })
      }
    } else if (item.type === 'function_call' && item.status === 'completed' && typeof item.name === 'string' &&
      (item.name === INTERACTIVE_TOOL || item.name === phases[binding.phase].submit) &&
      typeof item.call_id === 'string' && CALL_ID.test(item.call_id) && typeof item.arguments === 'string' && record(JSON.parse(item.arguments))) {
      blocks.push({ type: 'tool-call', id: brandString<ToolCallId>(item.call_id), name: item.name, arguments: item.arguments })
    } else throw new Error('ineligible Finch output item')
  }
  if (blocks.length === 0 || blocks.filter((block) => block.type === 'tool-call').length > 1) throw new Error('ineligible Finch output')
  const uncached = input - cached - written
  // Rate card uses tenths of a micro per token. All totals are bounded above, so these integer products are exact.
  const costMicros = Math.floor((20 * uncached + cached + 25 * written + 100 * output + 9) / 10)
  if (costMicros > binding.boundMicros) throw new Error('Finch usage exceeded the reserved upper bound')
  return { providerRequestId, costMicros, blocks, usage: {
    inputTokens: uncached, cacheReadTokens: cached, cacheWriteTokens: written, outputTokens: output, totalTokens: total,
  } }
}

/** dsh resolves the pinned model through this catalog; only the private bridge can send. */
export class FundedFinchCatalog extends LlmAdapter {
  constructor(private readonly policy: FundedFinchPolicy, private readonly model: FundedFinchModel) { super() }
  override async resolveModel(provider: string, model: string) {
    if (provider !== FUNDED_FINCH_PROVIDER || model !== this.model) throw new Error('unqualified Finch model')
    return { provider, id: model, name: model, inputModalities: ['text'] as const,
      reasoning: { efforts: [{ id: DSH_EFFORT, name: 'Medium' }] },
      defaultMaxTokens: Math.max(this.policy.b1.maxOutputTokens, this.policy.b2.maxOutputTokens) }
  }
  override providerRetryPolicy() {
    return { mode: 'normal' as const, maxRetries: 0, retryableCodes: [], initialDelayMs: 1, maxDelayMs: 1, jitterRatio: 0 }
  }
  async *stream(): AsyncGenerator<StreamChunk> { throw new Error('funded Finch requires the private bridge') }
}

export class FundedFinchSender {
  readonly policy: FundedFinchPolicy
  private readonly cutoff: number
  private readonly prepared = new WeakSet<PreparedFinchCall>()

  constructor(policy: FundedFinchPolicy, private readonly access: FundedFinchPrivateAccess, readonly model: FundedFinchModel = FUNDED_FINCH_MODEL) {
    if (model !== FUNDED_FINCH_MODEL && model !== FINCH_PILOT_MODEL) throw new Error('invalid funded Finch model')
    const cutoff = Date.parse(policy.expiresAt)
    if (![policy.projectId, policy.nativeResourceId, policy.payerResourceId].every((id) => UUID.test(id)) ||
      !HASH.test(policy.executorDigest) || !integer(policy.timeoutMs) || policy.timeoutMs < 1 || policy.timeoutMs > 120_000 ||
      !Number.isFinite(cutoff) || cutoff > CUTOFF || new Date(cutoff).toISOString() !== policy.expiresAt) {
      throw new Error('invalid funded Finch policy')
    }
    for (const limits of [policy.b1, policy.b2]) {
      const { maxInputBytes, framingTokens, maxOutputTokens, maxCalls } = limits
      if (![maxInputBytes, framingTokens, maxOutputTokens, maxCalls].every(integer) ||
        maxInputBytes < 1 || framingTokens < 1 || maxOutputTokens < 16 || maxOutputTokens > 16_000 || maxCalls < 1 || maxCalls > 8 ||
        maxInputBytes + framingTokens + maxOutputTokens >= CONTEXT_CEILING) throw new Error('invalid funded Finch bounds')
    }
    this.cutoff = cutoff
    this.policy = Object.freeze({ ...policy, b1: Object.freeze({ ...policy.b1 }), b2: Object.freeze({ ...policy.b2 }) })
  }

  matches(profile: InteractiveSettings | null | undefined, phase: Phase): boolean {
    const route = profile?.route
    return !!route && profile.executorDigest === this.policy.executorDigest &&
      (phase === 'b2' || (profile.sourcedPair === true && profile.finchB1?.toolDigest === FINCH_TOOL_DIGEST)) &&
      route.provider === FUNDED_FINCH_PROVIDER && route.model === this.model && route.reasoningEffort === EFFORT &&
      route.maxTokens === this.policy[phase].maxOutputTokens &&
      Object.entries(PRICES).every(([key, value]) => route.prices[key as keyof typeof PRICES] === value)
  }

  prepare(phase: Phase, options: GenerateOptions): PreparedFinchCall {
    const limits = this.policy[phase]
    const tools = options.tools ?? []
    const schemas = fundedFinchToolSchemas(phase)
    if (Date.now() >= this.cutoff || options.provider !== FUNDED_FINCH_PROVIDER || options.model !== this.model ||
      options.reasoningEffort !== DSH_EFFORT || options.maxTokens !== limits.maxOutputTokens ||
      options.purpose !== undefined || options.stop !== undefined || options.temperature !== undefined ||
      tools.length !== schemas.length || schemas.some((schema) => !tools.some((tool) => !tool.deferLoading &&
        tool.name === schema.name && tool.description === schema.description && isDeepStrictEqual(tool.parameters, schema.parameters)))) {
      throw new Error('ineligible funded Finch request')
    }
    const body = JSON.stringify({ model: this.model, input: wireInput(options, new Set(schemas.map(({ name }) => name))),
      tools: schemas,
      reasoning: { effort: EFFORT }, store: false, stream: false, parallel_tool_calls: false, service_tier: 'default',
      max_output_tokens: limits.maxOutputTokens })
    if (!body.isWellFormed() || Buffer.byteLength(body) > limits.maxInputBytes) throw new Error('funded Finch input exceeds the pinned limit')
    const inputBound = limits.maxInputBytes + limits.framingTokens
    const boundMicros = Math.floor((25 * inputBound + 100 * limits.maxOutputTokens + 9) / 10)
    const prepared = Object.freeze({ phase, body, requestSha256: createHash('sha256').update(body).digest('hex'), inputBound, boundMicros })
    this.prepared.add(prepared)
    return prepared
  }

  async send(prepared: PreparedFinchCall, scope: Scope, signal: AbortSignal, current: () => boolean) {
    if (!this.prepared.delete(prepared)) throw new Error('funded Finch request was already consumed or never prepared')
    const { phase, body, requestSha256, inputBound, boundMicros } = prepared
    const limits = this.policy[phase]
    const { projectId, nativeResourceId, payerResourceId, executorDigest, expiresAt } = this.policy
    if (!HASH.test(scope.tokenSha256) || ![scope.bridgeInstanceId, scope.attemptId, scope.commandId, scope.nativeReservationId].every((id) => UUID.test(id)) ||
      scope.nativeSessionId !== 'sophia-' + scope.attemptId || !scope.runtimeUnitId || !integer(scope.authorityEpoch) || scope.authorityEpoch < 1 ||
      !scope.callId.startsWith('llm-') || !UUID.test(scope.callId.slice(4)) ||
      !integer(scope.ordinal) || scope.ordinal < 1 || scope.ordinal > limits.maxCalls ||
      (phase === 'b1' ? scope.revisionBindingSha256 !== null : !HASH.test(scope.revisionBindingSha256 ?? ''))) {
      throw new Error('funded Finch dispatch scope is invalid')
    }
    const binding = Object.freeze({ ...scope, executorDigest, projectId, nativeResourceId, payerResourceId, stage: 'prototype',
      phase, routeId: phases[phase].routeId, provider: FUNDED_FINCH_PROVIDER, model: this.model, expiresAt,
      maxCalls: limits.maxCalls, requestSha256, inputBound, maxOutputTokens: limits.maxOutputTokens, boundMicros } satisfies FundedFinchCallBinding)
    const sendSignal = AbortSignal.any([signal, AbortSignal.timeout(Math.max(0, Math.min(this.policy.timeoutMs, this.cutoff - Date.now())))])
    const settlementSignal = () => AbortSignal.timeout(Math.min(this.policy.timeoutMs, 10_000))
    try {
      const receipt = await within(sendSignal, () => {
        if (!current() || Date.now() >= this.cutoff) throw new Error('funded Finch authority expired before dispatch')
        return this.access.dispatch(Object.freeze({ ...binding, body }), sendSignal)
      })
      if (!sameCall(receipt, binding)) throw new Error('funded Finch dispatch receipt does not match')
      const result = completedResponse(receipt.response, binding)
      const { costMicros, providerRequestId, usage } = result
      const settleSignal = settlementSignal()
      const settled = await within(settleSignal, () => this.access.settle(Object.freeze({ ...binding, outcome: 'settled',
        providerRequestId, costMicros, usage: Object.freeze(usage) }), settleSignal))
      if (!sameCall(settled, binding) || settled.outcome !== 'settled' ||
        settled.providerRequestId !== providerRequestId || settled.costMicros !== costMicros) throw new Error('funded Finch settlement did not match')
      return result
    } catch (error) {
      const settleSignal = settlementSignal()
      await within(settleSignal, () => this.access.settle(Object.freeze({ ...binding, outcome: 'uncertain' }), settleSignal)).catch(() => undefined)
      throw error
    }
  }

  deliverable(): boolean { return Date.now() < this.cutoff }
}
