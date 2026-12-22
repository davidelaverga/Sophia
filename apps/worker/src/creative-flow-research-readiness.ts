// The launcher owns the signed hello/ready lane so it can retire a child even after an abrupt exit.
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface ResearchService {
  baseUrl: string
  token: string
}

export interface ReadinessChannel {
  socketPath: string
  key: string
}

export type OrderResearchRequest = <T>(run: () => Promise<T>) => Promise<T>

export function orderResearchRequests(): OrderResearchRequest {
  let tail = Promise.resolve()
  return (run) => {
    const sent = tail.then(run)
    tail = sent.then(
      () => undefined,
      () => undefined,
    )
    return sent
  }
}

export type ReadinessRetirement = 'retired' | 'superseded' | 'unannounced' | 'unconfirmed'
interface Generation {
  service: ResearchService
  headers: Record<string, string>
}
interface Request extends Generation {
  route: string
  body?: string
}

export const runtimePosts = new Set([
  'hello',
  'ready',
  'receipts',
  'observations',
  'research/context',
  'research/reserve',
  'research/settle',
  'research/draft',
  'research/submit',
])
const pollRoute = /^commands\?after=(0|[1-9][0-9]{0,15})&waitMs=(0|[1-9][0-9]?|100)$/
const maximumQueued = 12
const generationHeaders = ['x-sophia-runtime-unit', 'x-sophia-bridge-instance', 'x-sophia-bridge-protocol'] as const
const limit = 512 * 1024
const unavailable = () => new Error('Private Research readiness channel unavailable')

export function sameBearer(value: string | undefined, token: string) {
  const given = Buffer.from(value ?? '')
  const expected = Buffer.from('Bearer ' + token)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

export async function limited(stream: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array> | null) {
  const chunks: Uint8Array[] = []
  let length = 0
  for await (const chunk of stream ?? []) {
    length += chunk.length
    if (length > limit) throw unavailable()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export function localOrigin(service: ResearchService): URL {
  const url = new URL(service.baseUrl)
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    url.href !== url.origin + '/' ||
    !/^[A-Za-z0-9_-]{32,256}$/.test(service.token)
  )
    throw unavailable()
  return url
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readRequest(raw: string, runtimeUnitId: string): Request {
  const value: unknown = JSON.parse(raw)
  if (!isRecord(value)) throw unavailable()
  const { route, service, headers, body } = value
  if (
    typeof route !== 'string' ||
    !(typeof body === 'string' ? runtimePosts.has(route) : body === undefined && pollRoute.test(route)) ||
    !isRecord(service) ||
    typeof service.baseUrl !== 'string' ||
    typeof service.token !== 'string'
  )
    throw unavailable()
  return {
    route,
    service: { baseUrl: service.baseUrl, token: service.token },
    ...(typeof body === 'string' && { body }),
    headers: transport(headers, runtimeUnitId),
  }
}

function transport(headers: unknown, runtimeUnitId: string) {
  if (
    !isRecord(headers) ||
    headers['x-sophia-runtime-unit'] !== runtimeUnitId ||
    headers['x-sophia-bridge-protocol'] !== '1' ||
    typeof headers['x-sophia-bridge-instance'] !== 'string' ||
    !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(headers['x-sophia-bridge-instance'])
  )
    throw unavailable()
  return {
    'x-sophia-runtime-unit': runtimeUnitId,
    'x-sophia-bridge-instance': headers['x-sophia-bridge-instance'],
    'x-sophia-bridge-protocol': '1',
  }
}

async function exchange({ route, service, headers, body }: Request) {
  const response = await fetch(new URL('/v1/runtime/' + route, localOrigin(service)), {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      ...headers,
      authorization: 'Bearer ' + service.token,
      ...(body !== undefined && { 'content-type': 'application/json' }),
    },
    ...(body !== undefined && { body }),
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  })
  return { status: response.status, raw: await limited(response.body) }
}

export function relayRuntimeRequest(channel: ReadinessChannel, body: Request, signal: AbortSignal) {
  return new Promise<Awaited<ReturnType<typeof exchange>>>((resolve, reject) => {
    const sent = request(
      {
        socketPath: channel.socketPath,
        path: '/',
        method: 'POST',
        headers: { authorization: 'Bearer ' + channel.key },
        signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
      },
      (reply) => {
        void limited(reply).then((raw) => resolve({ status: reply.statusCode ?? 403, raw }), reject)
      },
    )
    sent.once('error', reject)
    sent.end(JSON.stringify(body))
  })
}

class ResearchRuntimeRequests {
  private generation: Generation | undefined
  private helloAccepted = false
  private readySent = false
  private unansweredRoute: string | undefined
  private closing = false
  private queued = 0
  private tail = Promise.resolve()

  get terminal() {
    return this.unansweredRoute !== undefined
  }

  forward(message: Request, connected: () => boolean) {
    if (this.closing || this.queued >= maximumQueued) throw unavailable()
    this.queued++
    // Funded poll takes the runtime row before the project. Reservation and other writes take them in the reverse
    // order. Keep at most one upstream request from this generation in flight, with a bounded 100 ms poll wait.
    const sent = this.tail.then(() => {
      if (this.closing || this.terminal || !connected()) throw unavailable()
      return this.send(message)
    })
    this.tail = sent.then(
      () => {
        this.queued--
      },
      () => {
        this.queued--
      },
    )
    return sent
  }

  private async send(message: Request) {
    const { headers, service } = message
    const generation = this.generation
    if (message.route === 'hello') {
      if (generation) throw unavailable()
      localOrigin(service)
      // Remember the exact tuple before dispatch, including on an ambiguous upstream acknowledgement.
      this.generation = { service, headers }
    } else {
      if (
        !generation ||
        !this.helloAccepted ||
        generation.service.baseUrl !== service.baseUrl ||
        generation.service.token !== service.token ||
        generationHeaders.some((name) => generation.headers[name] !== headers[name])
      )
        throw unavailable()
      if (message.route === 'ready') {
        if (this.readySent) throw unavailable()
        this.readySent = true
      }
    }
    try {
      const reply = await exchange(message)
      if (message.route === 'hello') this.helloAccepted = reply.status === 200
      return reply
    } catch (error) {
      // The API may still be completing a disconnected request. No subsequent model or poll traffic may overtake it.
      this.unansweredRoute = message.route
      throw error
    }
  }

  async retire(): Promise<ReadinessRetirement> {
    this.closing = true
    await this.tail
    if (!this.generation) return 'unannounced'
    try {
      const { status } = await exchange({
        ...this.generation,
        route: 'ready',
        body: JSON.stringify({ state: 'not_ready', reason: 'Private Research runtime closed', unrecovered: [] }),
      })
      // Only a delayed ready write can put this same generation back into ready after retirement.
      if (status === 204 && this.unansweredRoute !== 'ready') return 'retired'
      // A superseded lease is already unavailable. Never say hello again to obtain a new one.
      return status === 409 ? 'superseded' : 'unconfirmed'
    } catch {
      return 'unconfirmed'
    }
  }
}

export function superviseResearchReadiness(runtimeUnitId: string) {
  const directory = mkdtempSync(join(tmpdir(), 'srr-'))
  const channel = { socketPath: join(directory, 's'), key: randomBytes(32).toString('base64url') }
  const lifecycle = new ResearchRuntimeRequests()
  let closing = false
  const server = createServer((incoming, reply) => {
    const run = async () => {
      if (
        incoming.method !== 'POST' ||
        incoming.url !== '/' ||
        !sameBearer(incoming.headers.authorization, channel.key)
      )
        throw unavailable()
      const message = readRequest(await limited(incoming), runtimeUnitId)
      if (closing) throw unavailable()
      const { status, raw } = await lifecycle.forward(message, () => !reply.destroyed)
      reply.writeHead(status).end(raw || undefined)
    }
    void run().catch(() => {
      // A broken private relay must cancel the child, while an ordinary API refusal stays an HTTP response.
      if (lifecycle.terminal || reply.headersSent) reply.destroy()
      else reply.writeHead(403).end()
    })
  })
  server.on('error', () => {
    closing = true
  })
  try {
    server.listen(channel.socketPath)
  } catch (error) {
    rmSync(directory, { recursive: true, force: true })
    throw error
  }
  let closed: Promise<ReadinessRetirement> | undefined
  return {
    channel,
    close() {
      closed ??= (async () => {
        closing = true
        server.closeAllConnections()
        const listenerClosed = new Promise<void>((resolve) => server.close(() => resolve()))
        try {
          return await lifecycle.retire()
        } finally {
          await listenerClosed
          rmSync(directory, { recursive: true, force: true })
        }
      })()
      return closed
    },
  }
}
