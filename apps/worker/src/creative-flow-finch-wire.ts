import { createHash } from 'node:crypto'
import { finchPilotResponses } from './creative-flow-finch-pilot-responses.ts'
import { priceResponsesUsage, type ResponsesPrice } from './creative-flow-responses-pricing.ts'

export const finchCutoff = Date.parse('2027-01-09T23:00:00.000Z')
export const finchModel = 'gpt-6.1-sol'
export type FundedFinchModel = typeof finchModel | typeof finchPilotResponses.model
export const isFundedFinchModel = (value: unknown): value is FundedFinchModel =>
  value === finchModel || value === finchPilotResponses.model
const incumbentPrice = Object.freeze({
  inputMicrosPerMillion: 2_000_000,
  cachedMicrosPerMillion: 100_000,
  cacheWriteMicrosPerMillion: 2_500_000,
  outputMicrosPerMillion: 10_000_000,
})
export const finchProvider = 'openai-creative-flow-finch'
export const finchWireLimit = 262_144
export const finchPhase = {
  b1: { routeId: 'native-interactive-v1', submit: 'interactive_submit_finch_b1' },
  b2: { routeId: 'native-interactive-revision-v1', submit: 'interactive_submit_finch_b2' },
} as const
const inputTool = 'interactive_read_input'
export type FinchPhase = keyof typeof finchPhase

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
  readonly phase: FinchPhase
  readonly routeId: (typeof finchPhase)[FinchPhase]['routeId']
  readonly revisionBindingSha256: string | null
  readonly provider: typeof finchProvider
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

export type FundedFinchDispatchRequest = FundedFinchCallBinding & { readonly body: string }
export interface FinchUsage {
  readonly inputTokens: number
  readonly cacheReadTokens: number
  readonly cacheWriteTokens: number
  readonly outputTokens: number
  readonly totalTokens: number
}
export type FundedFinchSettlement = FundedFinchCallBinding &
  (
    | { readonly outcome: 'uncertain' }
    | {
        readonly outcome: 'settled'
        readonly providerRequestId: string
        readonly costMicros: number
        readonly usage: FinchUsage
      }
  )

export const finchUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
export const finchHash = /^[a-f0-9]{64}$/
const historyId = /^[A-Za-z0-9_-]{1,128}$/
const responseId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/
export const finchRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
export const finchCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
export const exactFinchKeys = (value: object, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
export const finchSha = (body: string | Uint8Array) => createHash('sha256').update(body).digest('hex')

function allowedTool(name: unknown, phase: FinchPhase) {
  return name === inputTool || name === finchPhase[phase].submit
}

/** Digest the complete ordered tool definitions emitted by the measured runtime for this phase. */
export function finchToolSchemaDigest(tools: readonly unknown[]): string {
  return finchSha(JSON.stringify(tools))
}

function approvedTools(tools: unknown, phase: FinchPhase, expectedSha: string): boolean {
  if (!Array.isArray(tools) || tools.length !== 2 || finchToolSchemaDigest(tools) !== expectedSha) return false
  const names = new Set<unknown>()
  for (const tool of tools) {
    if (!finchRecord(tool) || !exactFinchKeys(tool, ['type', 'name', 'description', 'parameters', 'strict']))
      return false
    if (tool.type !== 'function' || tool.strict !== false || !allowedTool(tool.name, phase)) return false
    if (typeof tool.description !== 'string' || !finchRecord(tool.parameters)) return false
    names.add(tool.name)
  }
  return names.size === 2
}

function approvedHistory(input: unknown, phase: FinchPhase): boolean {
  if (!Array.isArray(input) || input.length === 0) return false
  const pending = new Set<string>()
  const used = new Set<string>()
  for (const item of input) {
    if (!finchRecord(item)) return false
    if (item.type === 'function_call') {
      if (!canStartHistoryCall(item, phase, pending, used)) return false
      used.add(item.call_id)
      pending.add(item.call_id)
    } else if (item.type === 'function_call_output') {
      if (!validHistoryOutput(item, pending)) return false
    } else if (pending.size || !historyMessage(item)) return false
  }
  return pending.size === 0
}

function validHistoryOutput(item: Record<string, unknown>, pending: Set<string>) {
  return (
    exactFinchKeys(item, ['type', 'call_id', 'output']) &&
    typeof item.output === 'string' &&
    typeof item.call_id === 'string' &&
    pending.delete(item.call_id)
  )
}

function canStartHistoryCall(
  item: Record<string, unknown>,
  phase: FinchPhase,
  pending: Set<string>,
  used: Set<string>,
): item is { call_id: string } {
  return pending.size === 0 && validHistoryCall(item, phase) && !used.has(item.call_id)
}

function validHistoryCall(value: Record<string, unknown>, phase: FinchPhase): value is { call_id: string } {
  return (
    exactFinchKeys(value, ['type', 'call_id', 'name', 'arguments']) &&
    allowedTool(value.name, phase) &&
    typeof value.call_id === 'string' &&
    historyId.exec(value.call_id)?.[0] === value.call_id &&
    typeof value.arguments === 'string' &&
    finchRecord(JSON.parse(value.arguments))
  )
}

function historyMessage(value: Record<string, unknown>) {
  return (
    exactFinchKeys(value, ['role', 'content']) &&
    (value.role === 'developer' || value.role === 'user' || value.role === 'assistant') &&
    typeof value.content === 'string'
  )
}

interface FinchBodyLimits {
  readonly maxInputBytes: number
  readonly toolSchemaSha256: string
}

/** A pure serializer for an explicitly selected pilot. It does not create a funded Finch dispatch request. */
export function finchPilotPrototypeResponsesBody(
  phase: FinchPhase,
  input: readonly unknown[],
  tools: readonly unknown[],
  maxOutputTokens: number,
  limits: FinchBodyLimits,
): string {
  const body = JSON.stringify({
    model: finchPilotResponses.model,
    input,
    tools,
    reasoning: { effort: finchPilotResponses.reasoningEffort },
    store: false,
    stream: false,
    parallel_tool_calls: false,
    service_tier: finchPilotResponses.serviceTier,
    max_output_tokens: maxOutputTokens,
  })
  if (
    !finchCount(maxOutputTokens) ||
    maxOutputTokens === 0 ||
    !finchCount(limits.maxInputBytes) ||
    !body.isWellFormed() ||
    Buffer.byteLength(body) > limits.maxInputBytes ||
    !approvedFinchEnvelope(JSON.parse(body), finchPilotResponses.model, maxOutputTokens, phase, limits)
  ) {
    throw new Error('Private Finch pilot request refused')
  }
  return body
}

export function assertFinchBody(
  request: FundedFinchDispatchRequest,
  limits: FinchBodyLimits,
  approvedModel: FundedFinchModel,
) {
  const { body, requestSha256, phase, maxOutputTokens } = request
  if (
    request.model !== approvedModel ||
    typeof body !== 'string' ||
    !body.isWellFormed() ||
    Buffer.byteLength(body) > limits.maxInputBytes ||
    finchSha(body) !== requestSha256
  )
    throw new Error('Private Finch request refused')
  const value: unknown = JSON.parse(body)
  if (JSON.stringify(value) !== body || !approvedFinchEnvelope(value, approvedModel, maxOutputTokens, phase, limits))
    throw new Error('Private Finch request refused')
}

function approvedFinchEnvelope(
  value: unknown,
  model: string,
  maxOutputTokens: number,
  phase: FinchPhase,
  limits: FinchBodyLimits,
) {
  return (
    finchRecord(value) &&
    exactFinchKeys(value, [
      'model',
      'input',
      'tools',
      'reasoning',
      'store',
      'stream',
      'parallel_tool_calls',
      'service_tier',
      'max_output_tokens',
    ]) &&
    validEnvelope(value, model, maxOutputTokens) &&
    approvedTools(value.tools, phase, limits.toolSchemaSha256) &&
    approvedHistory(value.input, phase)
  )
}

function validEnvelope(value: Record<string, unknown>, model: string, output: number) {
  const { reasoning } = value
  return (
    value.model === model &&
    value.service_tier === 'default' &&
    value.max_output_tokens === output &&
    value.store === false &&
    value.stream === false &&
    value.parallel_tool_calls === false &&
    finchRecord(reasoning) &&
    exactFinchKeys(reasoning, ['effort']) &&
    reasoning.effort === 'medium'
  )
}

export interface FinchObservedMeter {
  readonly responseId: string | null
  readonly model: string | null
  readonly serviceTier: string | null
  readonly inputTokens: number | null
  readonly cachedTokens: number | null
  readonly cacheWriteTokens: number | null
  readonly outputTokens: number | null
  readonly totalTokens: number | null
}
export interface FinchReceiptEvidence<Model extends string = FundedFinchModel> extends FinchObservedMeter {
  readonly responseId: string
  readonly model: Model
  readonly serviceTier: 'default'
  readonly inputTokens: number
  readonly cachedTokens: number
  readonly cacheWriteTokens: number
  readonly outputTokens: number
  readonly totalTokens: number
  readonly costMicros: number
}

export function observeFinchMeter(value: unknown, model: FundedFinchModel): FinchObservedMeter {
  return observeMeter(value, model)
}

function observeMeter(value: unknown, model: string): FinchObservedMeter {
  const row = finchRecord(value) ? value : {}
  const usage = finchRecord(row.usage) ? row.usage : {}
  const cache = finchRecord(usage.input_tokens_details) ? usage.input_tokens_details : {}
  const count = (counter: unknown) => (finchCount(counter) ? counter : null)
  return {
    responseId: typeof row.id === 'string' && responseId.exec(row.id)?.[0] === row.id ? row.id : null,
    model: row.model === model ? model : null,
    serviceTier: row.service_tier === 'default' ? row.service_tier : null,
    inputTokens: count(usage.input_tokens),
    cachedTokens: count(cache.cached_tokens),
    cacheWriteTokens: count(cache.cache_write_tokens),
    outputTokens: count(usage.output_tokens),
    totalTokens: count(usage.total_tokens),
  }
}

type FinchMeterLimits = Pick<FundedFinchCallBinding, 'phase' | 'inputBound' | 'maxOutputTokens' | 'boundMicros'>

export function finchReceipt(
  value: unknown,
  meter: FinchObservedMeter,
  binding: FundedFinchCallBinding,
): FinchReceiptEvidence {
  return receipt(
    value,
    meter,
    binding,
    binding.model,
    binding.model === finchPilotResponses.model ? finchPilotResponses.price : incumbentPrice,
  )
}

export function readFinchPilotPrototypeReceipt(value: unknown, limits: FinchMeterLimits) {
  return receipt(
    value,
    observeMeter(value, finchPilotResponses.model),
    limits,
    finchPilotResponses.model,
    finchPilotResponses.price,
  )
}

function receipt<Model extends string>(
  value: unknown,
  meter: FinchObservedMeter,
  binding: FinchMeterLimits,
  model: Model,
  price: ResponsesPrice,
): FinchReceiptEvidence<Model> {
  if (
    !finchRecord(value) ||
    value.status !== 'completed' ||
    !Array.isArray(value.output) ||
    !approvedOutput(value.output, binding.phase) ||
    !approvedMeter(meter, binding, model)
  ) {
    throw new Error('Private Finch response evidence unavailable')
  }
  const { inputTokens, cachedTokens, cacheWriteTokens, outputTokens } = meter
  const costMicros = priceResponsesUsage(price, inputTokens, cachedTokens, cacheWriteTokens, outputTokens)
  if (costMicros > binding.boundMicros) throw new Error('Private Finch response evidence unavailable')
  return { ...meter, costMicros }
}

function approvedMeter<Model extends string>(
  meter: FinchObservedMeter,
  binding: FinchMeterLimits,
  expectedModel: Model,
): meter is Omit<FinchReceiptEvidence<Model>, 'costMicros'> {
  const {
    responseId: id,
    model,
    serviceTier,
    inputTokens,
    cachedTokens,
    cacheWriteTokens,
    outputTokens,
    totalTokens,
  } = meter
  return (
    id !== null &&
    model === expectedModel &&
    serviceTier === 'default' &&
    positiveWithin(inputTokens, binding.inputBound) &&
    positiveWithin(outputTokens, binding.maxOutputTokens) &&
    totalTokens === inputTokens + outputTokens &&
    cachedTokens !== null &&
    cacheWriteTokens !== null &&
    cachedTokens + cacheWriteTokens <= inputTokens
  )
}

function positiveWithin(value: number | null, limit: number): value is number {
  return value !== null && value >= 1 && value <= limit
}

function approvedOutput(output: readonly unknown[], phase: FinchPhase) {
  let functions = 0
  let blocks = 0
  for (const item of output) {
    if (!finchRecord(item)) return false
    if (item.type === 'reasoning') continue
    if (item.type === 'function_call') {
      if (!outputFunction(item, phase) || ++functions > 1) return false
      blocks++
    } else {
      if (!outputMessage(item)) return false
      blocks += item.content.length
    }
  }
  return blocks > 0
}

function outputFunction(item: Record<string, unknown>, phase: FinchPhase) {
  return (
    item.status === 'completed' &&
    allowedTool(item.name, phase) &&
    typeof item.call_id === 'string' &&
    historyId.exec(item.call_id)?.[0] === item.call_id &&
    typeof item.arguments === 'string' &&
    finchRecord(JSON.parse(item.arguments))
  )
}

function outputMessage(item: Record<string, unknown>): item is { content: unknown[] } {
  return (
    item.type === 'message' &&
    item.role === 'assistant' &&
    item.status === 'completed' &&
    Array.isArray(item.content) &&
    item.content.every((part) => finchRecord(part) && part.type === 'output_text' && typeof part.text === 'string')
  )
}
