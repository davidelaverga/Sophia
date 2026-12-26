// The installed bridge sees only the operator's selected Research attempt.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { once } from 'node:events'
import type { PrivateResearchOperation } from './creative-flow-research-private.ts'
import {
  limited,
  localOrigin,
  relayRuntimeRequest,
  runtimePosts,
  sameBearer,
  type OrderResearchRequest,
  type ReadinessChannel,
  type ResearchService,
} from './creative-flow-research-readiness.ts'

const prefix = '/v1/runtime/'
const refused = () => new Error('Private Research runtime channel unavailable')
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/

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
    !(commands || (request.method === 'POST' && runtimePosts.has(path))) ||
    (!commands && !!address.search)
  )
    throw refused()
  return { address, path, commands }
}

function requestHeaders(request: IncomingMessage, token: string): Record<string, string> {
  if (!sameBearer(request.headers.authorization, token)) throw refused()
  const headers: Record<string, string> = {}
  for (const name of ['x-sophia-runtime-unit', 'x-sophia-bridge-instance', 'x-sophia-bridge-protocol']) {
    const field = request.headers[name]
    if (typeof field !== 'string') throw refused()
    headers[name] = field
  }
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
    return undefined
  const posted = jsonObject(body)
  const target = operation()
  if (!target) throw refused()
  if (path.startsWith('research/')) {
    if (posted.attemptId !== target.attemptId) throw refused()
    return posted
  }
  const batch = path === 'receipts' ? posted.receipts : posted.observations
  if (!Array.isArray(batch) || !batch.every((row: unknown) => record(row) && row.attemptId === target.attemptId))
    throw refused()
  return posted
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

function checkCommands(raw: string, target: PrivateResearchOperation | undefined, cleanup?: Set<string>) {
  const { commands } = jsonObject(raw)
  if (!Array.isArray(commands) || !commands.every((row: unknown) => commandMatches(row, target))) throw refused()
  if (!cleanup) return
  const stops = commands.map((row: unknown) => {
    if (
      !record(row) ||
      !record(row.command) ||
      row.command.kind !== 'stop' ||
      typeof row.command.commandId !== 'string' ||
      !uuid.test(row.command.commandId)
    )
      throw refused()
    return row.command.commandId
  })
  for (const id of stops) cleanup.add(id)
}

function checkHello(raw: string, projectId: string) {
  const hello = jsonObject(raw)
  // No previous attempt can be adopted under a newly launched funded executor.
  if (hello.projectId !== projectId || !Array.isArray(hello.bindings) || hello.bindings.length !== 0) throw refused()
}

function submitted(raw: string, target: PrivateResearchOperation | undefined, posted?: Record<string, unknown>) {
  const result = jsonObject(raw)
  if (
    !target ||
    result.taskId !== target.taskId ||
    typeof posted?.nativeSessionId !== 'string' ||
    !posted.nativeSessionId ||
    (result.outcome !== 'published' && result.outcome !== 'blocked')
  )
    throw refused()
  return {
    outcome: result.outcome,
    session: posted.nativeSessionId,
    stops: new Set<string>(),
    turnEnded: false,
    stopChecked: false,
  }
}

function sameSession(batch: unknown, session: string, match: (row: Record<string, unknown>) => boolean) {
  return (
    Array.isArray(batch) && batch.some((row: unknown) => record(row) && row.nativeSessionId === session && match(row))
  )
}

async function listen(server: Server): Promise<string> {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw refused()
  return 'http://127.0.0.1:' + address.port
}

interface GatewayControl {
  stop: AbortSignal
  finished: () => void
  fencePaidWork: () => void
  readiness: ReadinessChannel
  order: OrderResearchRequest
  failed: () => void
}

function completionControl(operation: ReturnType<typeof bindOperation>, control: GatewayControl, projectId: string) {
  let terminal: ReturnType<typeof submitted> | undefined
  let finishing = false
  return {
    allows(path: string) {
      return !finishing && (!terminal || !path.startsWith('research/') || path === 'research/settle')
    },
    inspect(raw: string, path: string, status: number, reply: ServerResponse, posted?: Record<string, unknown>) {
      if (path === 'commands')
        checkCommands(raw, operation(), terminal?.outcome === 'published' ? terminal.stops : undefined)
      if (path === 'hello') checkHello(raw, projectId)
      if (path === 'research/submit') {
        // Fence the direct sender inside the same request order, before releasing the publication response.
        control.fencePaidWork()
        terminal = submitted(raw, operation(), posted)
      }
      if (!terminal || status !== 204) return
      if (recordTerminalEvidence(terminal, path, posted)) {
        finishing = true
        reply.once('finish', () => setImmediate(control.finished))
      }
    },
  }
}

function recordTerminalEvidence(
  terminal: ReturnType<typeof submitted>,
  path: string,
  posted: Record<string, unknown> | undefined,
) {
  const { session, stops } = terminal
  if (path === 'observations') {
    terminal.turnEnded ||= sameSession(posted?.observations, session, (row) => row.type === 'turn/end')
  }
  if (path === 'receipts') {
    terminal.stopChecked ||= sameSession(
      posted?.receipts,
      session,
      (row) => row.stage === 'checked' && typeof row.commandId === 'string' && stops.has(row.commandId),
    )
  }
  return terminal.turnEnded && (terminal.outcome === 'blocked' || terminal.stopChecked)
}

export async function researchGateway(
  service: ResearchService,
  projectId: string,
  select: () => PrivateResearchOperation | undefined,
  control: GatewayControl,
) {
  const { stop, readiness, order, failed } = control
  const origin = localOrigin(service)
  const operation = bindOperation(select)
  const completion = completionControl(operation, control, projectId)
  async function forward(request: IncomingMessage, reply: ServerResponse) {
    stop.throwIfAborted()
    const { address, commands, path } = destination(request, origin)
    const headers = requestHeaders(request, service.token)
    const body = commands ? undefined : await limited(request)
    const posted = checkBody(path, body, operation)
    const { status, raw } = await order(async () => {
      stop.throwIfAborted()
      if (reply.destroyed || !completion.allows(path)) throw refused()
      const response = await relayRuntimeRequest(
        readiness,
        { route: path + address.search, service, headers, ...(body !== undefined && { body }) },
        stop,
      ).catch((error: unknown) => {
        // Fence the direct ledger/provider path before the shared request order can advance.
        failed()
        throw error
      })
      if (response.status >= 200 && response.status < 300) {
        try {
          completion.inspect(response.raw, path, response.status, reply, posted)
        } catch (error) {
          if (path === 'research/submit') failed()
          throw error
        }
      }
      return response
    })
    reply.writeHead(status, raw ? { 'content-type': 'application/json' } : undefined).end(raw || undefined)
  }
  const server = createServer((request, reply) => {
    void forward(request, reply).catch(() => {
      if (!reply.headersSent) reply.writeHead(403).end()
      else reply.destroy()
    })
  })
  return {
    service: { baseUrl: await listen(server), token: service.token },
    operation,
    close() {
      server.closeAllConnections()
      return new Promise<void>((resolve) => server.close(() => resolve()))
    },
  }
}
