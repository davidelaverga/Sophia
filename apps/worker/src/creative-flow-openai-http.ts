import { type IncomingHttpHeaders, type IncomingMessage } from 'node:http'
import https from 'node:https'
import { checkServerIdentity } from 'node:tls'

export const openAIResponsesEndpoint = 'https://api.openai.com/v1/responses'
export const openAIPromotionCutoff = Date.parse('2027-01-09T23:00:00Z')
const origin = new URL(openAIResponsesEndpoint)

/** A committed claim may end sooner than the operator's transport lease. This stays in process. */
export const openAIRequestExpiry = Symbol('openAIRequestExpiry')
export interface PrivateOpenAIRequestInit extends RequestInit {
  readonly [openAIRequestExpiry]?: number | undefined
}

export interface OpenAIResponsesBinding {
  readonly providerOrg: string
  readonly providerProject: string
  readonly model: string
  readonly maxOutputTokens: number
  readonly maxRequestBytes: number
  readonly maxResponseBytes: number
  readonly timeoutMs: number
  readonly expiresAt: number
  readonly latestStart: number
  readonly stop: AbortSignal
  readonly matchesBody?: (body: string) => boolean
}

type Outbound = { body: string; headers: Record<string, string> }

function denied(): Error {
  return new Error('Private Responses request refused')
}

function isJson(mediaType: string | undefined): boolean {
  return mediaType?.split(';', 1)[0]?.trim().toLowerCase() === 'application/json'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Only fields emitted by the reviewed Ask, Research and Finch serializers. Keep cache and pricing defaults.
const approvedFields = new Set([
  'model',
  'input',
  'tools',
  'tool_choice',
  'parallel_tool_calls',
  'instructions',
  'reasoning',
  'text',
  'store',
  'stream',
  'background',
  'truncation',
  'service_tier',
  'max_output_tokens',
])

function plainInput(input: unknown): boolean {
  // The trusted cursors serialize message content, tool arguments and tool results as text.
  // Structured content blocks would allow per-breakpoint cache overrides.
  return (
    typeof input === 'string' ||
    (Array.isArray(input) &&
      input.every(
        (item: unknown) =>
          isRecord(item) &&
          !Object.hasOwn(item, 'prompt_cache_breakpoint') &&
          (!('content' in item) || typeof item.content === 'string'),
      ))
  )
}

function approvedPayload(body: string, binding: OpenAIResponsesBinding): boolean {
  const value: unknown = JSON.parse(body)
  return (
    isRecord(value) &&
    Object.keys(value).every((key) => approvedFields.has(key)) &&
    plainInput(value.input) &&
    value.model === binding.model &&
    value.max_output_tokens === binding.maxOutputTokens &&
    value.service_tier === 'default' &&
    value.store === false &&
    value.stream === false &&
    (!('background' in value) || value.background === false)
  )
}

function authorizedHeaders(input: RequestInit['headers'], binding: OpenAIResponsesBinding) {
  const headers = new Headers(input)
  const authorization = headers.get('authorization')
  if (
    !authorization ||
    !/^Bearer [\x21-\x7e]{1,1024}$/.test(authorization) ||
    headers.get('openai-organization') !== binding.providerOrg ||
    headers.get('openai-project') !== binding.providerProject ||
    headers.get('content-type') !== 'application/json'
  ) {
    throw denied()
  }
  return {
    Authorization: authorization,
    'OpenAI-Organization': binding.providerOrg,
    'OpenAI-Project': binding.providerProject,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'Accept-Encoding': 'identity',
  }
}

function outboundRequest(url: unknown, init: RequestInit, binding: OpenAIResponsesBinding): Outbound {
  const { body, method, redirect } = init
  if (url !== openAIResponsesEndpoint || method !== 'POST' || redirect !== 'error' || typeof body !== 'string')
    throw denied()
  const bytes = Buffer.byteLength(body, 'utf8')
  if (bytes < 1 || bytes > binding.maxRequestBytes || !approvedPayload(body, binding)) throw denied()

  return {
    body,
    headers: { ...authorizedHeaders(init.headers, binding), 'Content-Length': String(bytes) },
  }
}

function approvedResponseHeaders(headers: IncomingHttpHeaders, limit: number): boolean {
  if (!isJson(headers['content-type'])) return false
  const encoding = headers['content-encoding']
  if (encoding !== undefined && encoding !== 'identity') return false
  const length = headers['content-length']
  return length === undefined || (/^\d+$/.test(length) && Number(length) <= limit)
}

async function collectResponse(response: IncomingMessage, limit: number, signal: AbortSignal): Promise<Response> {
  const status = response.statusCode
  // Preserve status for the incumbent 429/provider-error accounting path. Discard its untrusted body and headers.
  if (status !== undefined && status >= 400 && status <= 599) {
    response.destroy()
    return new Response(null, { status })
  }
  if (status !== 200 || !approvedResponseHeaders(response.headers, limit)) {
    response.destroy()
    throw denied()
  }
  const chunks: Buffer[] = []
  let length = 0
  for await (const part of response) {
    signal.throwIfAborted()
    const chunk: unknown = part
    if (!Buffer.isBuffer(chunk) || chunk.byteLength > limit - length) throw denied()
    length += chunk.byteLength
    chunks.push(chunk)
  }
  signal.throwIfAborted()
  if (!response.complete) throw denied()
  return new Response(new Uint8Array(Buffer.concat(chunks, length)), {
    headers: { 'content-type': 'application/json' },
  })
}

async function sendHttps(outbound: Outbound, binding: OpenAIResponsesBinding, signal: AbortSignal) {
  // A fresh direct agent avoids ambient proxy configuration and connection reuse.
  const agent = new https.Agent({ keepAlive: false, maxSockets: 1 })
  try {
    signal.throwIfAborted()
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      const request = https.request(
        {
          protocol: origin.protocol,
          hostname: origin.hostname,
          port: 443,
          path: origin.pathname,
          method: 'POST',
          headers: outbound.headers,
          rejectUnauthorized: true,
          servername: origin.hostname,
          checkServerIdentity,
          agent,
          signal,
        },
        (incoming) => {
          incoming.on('error', () => undefined)
          resolve(incoming)
        },
      )
      request.once('error', reject)
      request.end(outbound.body, 'utf8')
    })
    signal.throwIfAborted()
    return await collectResponse(response, binding.maxResponseBytes, signal)
  } finally {
    agent.destroy()
  }
}

const researchTools = new Set([
  'research_read_context',
  'research_write_draft',
  'research_submit_result',
  'research_report_blocker',
])

function genericTools(body: string): boolean {
  const value: unknown = JSON.parse(body)
  return (
    isRecord(value) &&
    Array.isArray(value.tools) &&
    value.tools.every(
      (tool) =>
        isRecord(tool) && tool.type === 'function' && typeof tool.name === 'string' && researchTools.has(tool.name),
    )
  )
}

/** The Ask and Research wire cannot send a native Finch function tool. */
export function bindOpenAIResponses(binding: OpenAIResponsesBinding): typeof fetch {
  const configured = binding.matchesBody
  return bindResponses(binding, (body) => genericTools(body) && (!configured || configured(body)))
}

/** The private Finch sender supplies its already verified exact-byte predicate. */
export function bindFinchOpenAIResponses(
  binding: OpenAIResponsesBinding & { readonly matchesBody: NonNullable<OpenAIResponsesBinding['matchesBody']> },
): typeof fetch {
  return bindResponses(binding, binding.matchesBody)
}

/** One transport closure per approved invocation. It receives credentials only from the incumbent sender. */
function bindResponses(binding: OpenAIResponsesBinding, wireAllowed: (body: string) => boolean): typeof fetch {
  const pinned = Object.freeze({ ...binding })
  if (
    ![pinned.providerOrg, pinned.providerProject].every((value) => /^[\w-]{1,128}$/.test(value)) ||
    !/^[\w.-]{1,100}$/.test(pinned.model) ||
    ![pinned.maxOutputTokens, pinned.maxRequestBytes, pinned.maxResponseBytes, pinned.timeoutMs].every(
      (value) => Number.isSafeInteger(value) && value > 0,
    ) ||
    !Number.isFinite(pinned.expiresAt) ||
    !Number.isFinite(pinned.latestStart) ||
    !(pinned.stop instanceof AbortSignal)
  ) {
    throw denied()
  }
  const latestStart = Math.min(pinned.latestStart, Math.min(pinned.expiresAt, openAIPromotionCutoff) - pinned.timeoutMs)
  let consumed = false
  return async (url, init?: PrivateOpenAIRequestInit) => {
    if (consumed) throw denied()
    consumed = true
    try {
      if (!init?.signal || init.signal.aborted || pinned.stop.aborted) throw denied()
      const outbound = outboundRequest(url, init, pinned)
      if (!wireAllowed(outbound.body)) throw denied()
      const requestExpiry = init[openAIRequestExpiry] ?? pinned.expiresAt
      if (!Number.isFinite(requestExpiry) || Date.now() > Math.min(latestStart, requestExpiry - pinned.timeoutMs))
        throw denied()
      const signal = AbortSignal.any([init.signal, pinned.stop, AbortSignal.timeout(pinned.timeoutMs)])
      return await sendHttps(outbound, pinned, signal)
    } catch {
      // The socket, provider body and header errors are untrusted and may contain private material.
      throw denied()
    }
  }
}
