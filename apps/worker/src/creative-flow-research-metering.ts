import { createHash } from 'node:crypto'
import type { ResearchRequestEvidence, ResearchResponseEvidence } from './creative-flow-research-ledger.ts'

export const researchWireLimit = 262_144
export const researchFlatPriceCeiling = 272_000
export const researchSha256 = /^[a-f0-9]{64}$/

const sha256 = (body: string) => createHash('sha256').update(body, 'utf8').digest('hex')
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export interface ResearchMeteringPolicy {
  readonly policySha256: string
  readonly model: string
  readonly framingTokens: number
  readonly maxInputBytes: number
  readonly maxOutputTokens: number
  readonly boundMicros: number
}

/** The measured sender quotes the entire approved input envelope including provider-added framing. */
export function bindResearchRequest(
  policy: ResearchMeteringPolicy,
  prepared: { readonly body: string; readonly inputBound: number; readonly amountUsd: number },
): ResearchRequestEvidence {
  const requestBytes = typeof prepared.body === 'string' ? Buffer.byteLength(prepared.body, 'utf8') : 0
  if (
    !researchSha256.test(policy.policySha256) ||
    !Number.isSafeInteger(policy.framingTokens) ||
    policy.framingTokens < 1 ||
    policy.framingTokens > researchWireLimit ||
    requestBytes < 1 ||
    requestBytes > policy.maxInputBytes ||
    requestBytes > researchWireLimit ||
    prepared.inputBound !== policy.maxInputBytes + policy.framingTokens ||
    prepared.inputBound + policy.maxOutputTokens >= researchFlatPriceCeiling ||
    prepared.amountUsd !== policy.boundMicros / 1_000_000
  ) {
    throw new Error('Private Research request does not match the approved price envelope')
  }
  return Object.freeze({
    policySha256: policy.policySha256,
    requestSha256: sha256(prepared.body),
    requestBytes,
    inputCap: prepared.inputBound,
    outputCap: policy.maxOutputTokens,
    boundMicros: policy.boundMicros,
  })
}

export function matchesResearchRequest(body: string, evidence: ResearchRequestEvidence): boolean {
  return Buffer.byteLength(body, 'utf8') === evidence.requestBytes && sha256(body) === evidence.requestSha256
}

const providerResponseId = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

function qualifiedIdentity(value: unknown, model: string) {
  if (
    !record(value) ||
    typeof value.id !== 'string' ||
    providerResponseId.exec(value.id)?.[0] !== value.id ||
    value.status !== 'completed' ||
    value.model !== model ||
    value.service_tier !== 'default' ||
    !record(value.usage) ||
    !record(value.usage.input_tokens_details)
  ) {
    throw new Error('Private Research provider evidence is incomplete')
  }
  return { responseId: value.id, usage: value.usage, details: value.usage.input_tokens_details }
}

function normalizedReceipt(value: unknown, evidence: ResearchRequestEvidence, model: string): ResearchResponseEvidence {
  const { responseId, usage, details } = qualifiedIdentity(value, model)
  const { input_tokens: input, output_tokens: output, total_tokens: total } = usage
  const { cached_tokens: read, cache_write_tokens: write } = details
  if (
    !isCount(input) ||
    !isCount(output) ||
    !isCount(total) ||
    !isCount(read) ||
    !isCount(write) ||
    input < 1 ||
    input > evidence.inputCap ||
    output < 1 ||
    output > evidence.outputCap ||
    total !== input + output ||
    read + write > input
  ) {
    throw new Error('Private Research provider evidence exceeds the approved envelope')
  }
  return {
    policySha256: evidence.policySha256,
    requestSha256: evidence.requestSha256,
    responseId,
    model,
    serviceTier: 'default',
    inputTokens: input,
    cachedTokens: read,
    cacheWriteTokens: write,
    outputTokens: output,
    totalTokens: total,
  }
}

async function responseBytes(body: ReadableStream<Uint8Array>, signal: AbortSignal) {
  const reader = body.getReader()
  const cancel = () => {
    void reader.cancel().catch(() => undefined)
  }
  const chunks: Uint8Array[] = []
  let length = 0
  signal.addEventListener('abort', cancel, { once: true })
  try {
    for (;;) {
      signal.throwIfAborted()
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) return Buffer.concat(chunks, length)
      length += value.byteLength
      if (length > researchWireLimit) throw new Error('Private Research provider evidence exceeds the byte limit')
      chunks.push(value)
    }
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
  }
}

/** Preserve the raw UTF-8 bytes for the installed sender's own completion and cost validation. */
export async function inspectResearchResponse(
  response: Response,
  evidence: ResearchRequestEvidence,
  model: string,
  signal: AbortSignal,
) {
  if (!response.ok || response.redirected || !response.body) {
    throw new Error('Private Research provider did not return a usable response')
  }
  const bytes = await responseBytes(response.body, signal)
  const payload: unknown = JSON.parse(bytes.toString('utf8'))
  return {
    receipt: normalizedReceipt(payload, evidence, model),
    response: new Response(new Uint8Array(bytes), {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    }),
  }
}
