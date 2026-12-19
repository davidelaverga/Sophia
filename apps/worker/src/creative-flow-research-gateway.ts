// The installed bridge sees only the operator's selected Research attempt.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { once } from 'node:events'
import { timingSafeEqual } from 'node:crypto'
import type { PrivateResearchOperation } from './creative-flow-research-private.ts'

export interface ResearchService {
  baseUrl: string
  token: string
}

const prefix = '/v1/runtime/'
const posts = new Set([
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
const limit = 512 * 1024
const refused = () => new Error('Private Research runtime channel unavailable')
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

function sameBearer(value: string | undefined, token: string) {
  const given = Buffer.from(value ?? '')
  const expected = Buffer.from('Bearer ' + token)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

async function limited(stream: AsyncIterable<Uint8Array> | ReadableStream<Uint8Array> | null) {
  const chunks: Uint8Array[] = []
  let length = 0
  for await (const chunk of stream ?? []) {
    length += chunk.length
    if (length > limit) throw refused()
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

function localOrigin(service: ResearchService): URL {
  const url = new URL(service.baseUrl)
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    url.href !== url.origin + '/' ||
    !/^[A-Za-z0-9_-]{32,256}$/.test(service.token)
  )
    throw refused()
  return url
}

function bindOperation(select: () => PrivateResearchOperation | undefined) {
  let target: Readonly<PrivateResearchOperation> | undefined
  return () => {
    const candidate = select()
    if (!candidate && !target) return undefined
    if (!candidate || !uuid.test(candidate.attemptId) || !uuid.test(candidate.taskId)) throw refused()
    target ??= Object.freeze({ ...candidate })
    if (
      target.attemptId !== candidate.attemptId ||
      target.taskId !== candidate.taskId ||
      target.maxCalls !== candidate.maxCalls
    )
      throw refused()
    return target
  }
}

function destination(request: IncomingMessage, origin: URL) {
  const address = new URL(request.url ?? '/', origin)
  const path = address.pathname.slice(prefix.length)
  const commands = request.method === 'GET' && path === 'commands'
  if (
    address.origin !== origin.origin ||
    !address.pathname.startsWith(prefix) ||
    !(commands || (request.method === 'POST' && posts.has(path))) ||
    (!commands && !!address.search)
  )
    throw refused()
  return { address, path, commands }
}

function requestHeaders(request: IncomingMessage, token: string, hasBody: boolean): Record<string, string> {
  if (!sameBearer(request.headers.authorization, token)) throw refused()
  const headers: Record<string, string> = { authorization: 'Bearer ' + token }
  for (const name of ['x-sophia-runtime-unit', 'x-sophia-bridge-instance', 'x-sophia-bridge-protocol']) {
    const field = request.headers[name]
    if (typeof field !== 'string') throw refused()
    headers[name] = field
  }
  if (hasBody) headers['content-type'] = 'application/json'
  return headers
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function jsonObject(raw: string): Record<string, unknown> {
  const value: unknown = JSON.parse(raw)
  if (!record(value)) throw refused()
  return value
}

function checkBody(path: string, body: string | undefined, operation: ReturnType<typeof bindOperation>) {
  if (body === undefined || (!['receipts', 'observations'].includes(path) && !path.startsWith('research/')))
    return false
  const posted = jsonObject(body)
  const target = operation()
  if (!target) throw refused()
  if (path.startsWith('research/')) {
    if (posted.attemptId !== target.attemptId) throw refused()
    return false
  }
  const batch = path === 'receipts' ? posted.receipts : posted.observations
  if (!Array.isArray(batch) || !batch.every((row: unknown) => record(row) && row.attemptId === target.attemptId))
    throw refused()
  return path === 'observations' && batch.some((row: unknown) => record(row) && row.type === 'turn/end')
}

function commandMatches(row: unknown, target: PrivateResearchOperation | undefined) {
  return (
    !!target &&
    record(row) &&
    record(row.command) &&
    record(row.command.binding) &&
    row.command.binding.attemptId === target.attemptId &&
    typeof row.command.kind === 'string' &&
    ['create', 'hold', 'stop'].includes(row.command.kind)
  )
}

function checkCommands(raw: string, target: PrivateResearchOperation | undefined) {
  const { commands } = jsonObject(raw)
  if (!Array.isArray(commands) || !commands.every((row: unknown) => commandMatches(row, target))) throw refused()
}

function checkHello(raw: string, projectId: string) {
  const hello = jsonObject(raw)
  // No previous attempt can be adopted under a newly launched funded executor.
  if (hello.projectId !== projectId || !Array.isArray(hello.bindings) || hello.bindings.length !== 0) throw refused()
}

function published(raw: string, target: PrivateResearchOperation | undefined) {
  const result = jsonObject(raw)
  return !!target && result.taskId === target.taskId && (result.outcome === 'published' || result.outcome === 'blocked')
}

export async function researchGateway(
  service: ResearchService,
  projectId: string,
  select: () => PrivateResearchOperation | undefined,
  stop: AbortSignal,
  finished: () => void,
) {
  const origin = localOrigin(service)
  const operation = bindOperation(select)
  let submitted = false
  function inspect(raw: string, path: string, ended: boolean, reply: ServerResponse) {
    if (path === 'commands') checkCommands(raw, operation())
    if (path === 'hello') checkHello(raw, projectId)
    if (path === 'research/submit') submitted ||= published(raw, operation())
    if (submitted && ended) reply.once('finish', () => setImmediate(finished))
  }
  async function forward(request: IncomingMessage, reply: ServerResponse) {
    stop.throwIfAborted()
    const { address, path, commands } = destination(request, origin)
    const headers = requestHeaders(request, service.token, !commands)
    const body = commands ? undefined : await limited(request)
    const ended = checkBody(path, body, operation)
    const response = await fetch(address, {
      method: commands ? 'GET' : 'POST',
      headers,
      ...(body === undefined ? {} : { body }),
      redirect: 'error',
      signal: AbortSignal.any([stop, AbortSignal.timeout(10_000)]),
    })
    const raw = await limited(response.body)
    if (response.ok) inspect(raw, path, ended, reply)
    reply.writeHead(response.status, raw ? { 'content-type': 'application/json' } : undefined).end(raw || undefined)
  }
  const server = createServer((request, reply) => {
    void forward(request, reply).catch(() => {
      if (!reply.headersSent) reply.writeHead(403).end()
      else reply.destroy()
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw refused()
  return {
    service: { baseUrl: 'http://127.0.0.1:' + address.port, token: service.token },
    operation,
    close() {
      server.closeAllConnections()
      return new Promise<void>((resolve) => server.close(() => resolve()))
    },
  }
}
