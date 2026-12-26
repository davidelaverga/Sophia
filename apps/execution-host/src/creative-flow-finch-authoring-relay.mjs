/** Private transport for one measured author generation. Each send still enters the funded router and SQL ledger. */
import { createHash, timingSafeEqual } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { createPrivateFinchRouter } from '../../worker/src/creative-flow-finch-router.ts'
import { finchHash, finchRecord, finchUuid } from '../../worker/src/creative-flow-finch-wire.ts'

const runtimePrefix = '/v1/runtime/'
const privatePrefix = '/v1/finch-private/'
const runtimePaths = new Set([
  'hello',
  'ready',
  'commands',
  'receipts',
  'observations',
  'native-interactive/context',
  'native-interactive/sourced-context',
  'native-interactive/reserve',
  'native-interactive/settle',
  'native-interactive/sourced-result',
  'native-interactive/revision-result',
])
const commandRoles = new Set(['sophia-native-interactive-v1', 'sophia-native-interactive-revision-v1'])
/** @type {ReadonlySet<unknown>} */
const cleanupKinds = new Set(['hold', 'stop'])
const refused = () => new Error('Funded Finch authoring relay refused')
const hash = (value) => createHash('sha256').update(value, 'utf8').digest('hex')
const privateWireLimit = 540_672
const runtimeWireLimit = 8 * 1024 * 1024

export function finchLoopbackOrigin(value) {
  const parsed = new URL(value)
  if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1' || !parsed.port || parsed.origin !== value) {
    throw refused()
  }
  return parsed.origin
}

function bearer(value, capability) {
  const found = Buffer.from(typeof value === 'string' ? value : '')
  const expected = Buffer.from('Bearer ' + capability)
  return found.length === expected.length && timingSafeEqual(found, expected)
}

async function boundedBody(chunks, limit) {
  const buffers = []
  let length = 0
  for await (const chunk of chunks ?? []) {
    length += chunk.byteLength
    if (length > limit) throw refused()
    buffers.push(chunk)
  }
  return Buffer.concat(buffers, length)
}

function write(reply, status, bytes, type) {
  if (reply.destroyed) return
  reply.writeHead(status, { 'cache-control': 'no-store', ...(type ? { 'content-type': type } : {}) }).end(bytes)
}

function jsonBody(bytes) {
  const value = JSON.parse(bytes.toString('utf8'))
  if (!finchRecord(value)) throw refused()
  return value
}

function checkCommands(bytes, scope, attempts, routerStops) {
  const { commands } = jsonBody(bytes)
  if (!Array.isArray(commands)) throw refused()
  for (const { command } of commands) {
    const binding = command.binding
    if (
      !finchUuid.test(binding.attemptId) ||
      binding.projectId !== scope.projectId ||
      binding.resourceId !== scope.nativeResourceId ||
      binding.runtimeUnitId !== scope.runtimeUnitId
    )
      throw refused()
    // Interactive work cannot resume on this attempt, so Hold also retires its funded dispatch authority.
    if (cleanupKinds.has(command.kind) || (command.kind === 'create' && command.payload?.scrubbed === true)) {
      let revoked = routerStops.get(binding.attemptId)
      if (!revoked) {
        if (routerStops.size >= 256) throw refused()
        revoked = new AbortController()
        routerStops.set(binding.attemptId, revoked)
      }
      revoked.abort()
      attempts.delete(binding.attemptId)
      continue
    }
    if (command.kind !== 'create' || !commandRoles.has(command.payload?.role) || !finchUuid.test(command.commandId)) {
      throw refused()
    }
    const current = attempts.get(binding.attemptId)
    // Keep an entire generation's replay fence bounded. Once at capacity it must retire rather than evict identities.
    if (
      current ? !isDeepStrictEqual(current, command) : routerStops.has(binding.attemptId) || routerStops.size >= 256
    ) {
      throw refused()
    }
    if (!current) {
      attempts.set(binding.attemptId, command)
      routerStops.set(binding.attemptId, new AbortController())
    }
  }
}

/** Forward capability traffic using the real registration token. The child never receives that token. */
export function createFundedFinchAuthoringRelay(settings) {
  const {
    api,
    origin,
    scope,
    runtimeToken,
    runtimeCapability,
    senderCapability,
    authorization,
    startState,
    stop,
    verifyAttempt,
    openAttempt,
  } = settings
  const peer = Object.freeze({})
  const tokenHash = hash(runtimeToken)
  const childHash = hash(runtimeCapability)
  const attempts = new Map()
  const routerStops = new Map()
  const enrolled = new Map()
  let bridge
  let lease
  let ready = false

  function witness(attemptId) {
    const host = startState()
    const command = attempts.get(attemptId)
    const attemptStop = routerStops.get(attemptId)?.signal
    if (!ready || !bridge || !lease || !command || !attemptStop || attemptStop.aborted || stop.aborted) throw refused()
    return { host, command, attemptId, lease, bridgeInstanceId: bridge, tokenSha256: tokenHash }
  }

  const router = createPrivateFinchRouter({
    async verifyAttempt(receivedPeer, attemptId, signal) {
      if (receivedPeer !== peer) return null
      const observed = witness(attemptId)
      const verified = await verifyAttempt(observed, signal)
      if (!verified || !isDeepStrictEqual(observed, witness(attemptId))) return null
      const { host, command } = observed
      const authority = verified.scope
      const phase = command.payload.role === 'sophia-native-interactive-v1' ? 'b1' : 'b2'
      if (
        verified.host?.proofSha256 !== host.scopeDigest.replace(/^sha256:/, '') ||
        authority?.attemptId !== attemptId ||
        authority.tokenSha256 !== tokenHash ||
        authority.bridgeInstanceId !== bridge ||
        authority.runtimeUnitId !== scope.runtimeUnitId ||
        authority.projectId !== scope.projectId ||
        authority.nativeResourceId !== scope.nativeResourceId ||
        authority.payerResourceId !== scope.payerResourceId ||
        authority.executorDigest !== scope.executorDigest ||
        authority.phase !== phase ||
        authority.expiresAt !== scope.expiresAt ||
        authority.maxCalls !== scope[phase].maxCalls ||
        authority.maxOutputTokens !== scope[phase].maxOutputTokens ||
        authority.commandId !== command.commandId ||
        authority.authorityEpoch !== command.binding.authorityEpoch ||
        authority.revisionBindingSha256 !== (command.payload.interactiveRevisionBindingSha256 ?? null) ||
        verified.actorId !== scope.actorId
      )
        return null
      return { ...verified, peer }
    },
  })

  async function checkSignedWork(signal) {
    const response = await fetch(`${api}/api/v1/projects/${scope.projectId}/creative-flow-pilot`, {
      headers: { authorization },
      redirect: 'error',
      signal,
    })
    const body = await boundedBody(response.body, 4096)
    if (
      !response.ok ||
      !isDeepStrictEqual(jsonBody(body), {
        projectId: scope.projectId,
        actorId: scope.actorId,
        conversationId: scope.conversationId,
      })
    )
      throw refused()
  }

  async function privateRequest(request, reply, path, signal) {
    const operation = path.pathname.slice(privatePrefix.length)
    if (
      request.method !== 'POST' ||
      path.search ||
      !bearer(request.headers.authorization, senderCapability) ||
      (operation !== 'dispatch' && operation !== 'settle')
    )
      throw refused()
    const supplied = jsonBody(await boundedBody(request, privateWireLimit))
    if (
      !finchUuid.test(supplied.attemptId) ||
      supplied.bridgeInstanceId !== bridge ||
      supplied.tokenSha256 !== childHash ||
      !finchHash.test(supplied.requestSha256 ?? '')
    )
      throw refused()
    const binding = { ...supplied, tokenSha256: tokenHash }
    if (operation === 'dispatch') {
      const observed = witness(supplied.attemptId)
      const attemptSignal = AbortSignal.any([signal, stop, routerStops.get(supplied.attemptId).signal])
      await checkSignedWork(attemptSignal)
      let registration = enrolled.get(supplied.attemptId)
      if (!registration) {
        registration = (async () => {
          const enrollment = await openAttempt(observed, attemptSignal)
          if (!enrollment || enrollment.hostProofSha256 !== observed.host.scopeDigest.replace(/^sha256:/, ''))
            throw refused()
          await router.enroll(peer, enrollment, attemptSignal)
        })()
        enrolled.set(supplied.attemptId, registration)
      }
      await registration
      const receipt = await router.dispatch(peer, binding, attemptSignal)
      write(reply, 200, JSON.stringify(receipt), 'application/json')
    } else {
      const receipt = await router.settle(peer, binding, signal)
      write(reply, 200, JSON.stringify(receipt), 'application/json')
    }
  }

  function forward(path, method, body, bridgeId, signal) {
    return fetch(api + path, {
      method,
      redirect: 'error',
      signal,
      ...(method === 'POST' ? { body } : {}),
      headers: {
        authorization: 'Bearer ' + runtimeToken,
        'content-type': 'application/json',
        'x-sophia-runtime-unit': scope.runtimeUnitId,
        'x-sophia-bridge-instance': bridgeId,
        'x-sophia-bridge-protocol': '1',
      },
    })
  }

  async function control(request, reply, path, signal) {
    const operation = path.pathname.slice(runtimePrefix.length)
    const incomingBridge = request.headers['x-sophia-bridge-instance']
    const isHello = operation === 'hello'
    const isPoll = operation === 'commands'
    if (
      !runtimePaths.has(operation) ||
      request.method !== (isPoll ? 'GET' : 'POST') ||
      (!isPoll && path.search) ||
      !bearer(request.headers.authorization, runtimeCapability) ||
      request.headers['x-sophia-runtime-unit'] !== scope.runtimeUnitId ||
      request.headers['x-sophia-bridge-protocol'] !== '1' ||
      !finchUuid.test(incomingBridge ?? '') ||
      (isHello ? bridge !== undefined : incomingBridge !== bridge) ||
      (!isHello && !ready && operation !== 'ready')
    )
      throw refused()
    const bytes = await boundedBody(request, runtimeWireLimit)
    if (isHello) {
      const payload = jsonBody(bytes)
      if (
        payload.protocolVersion !== 1 ||
        payload.bundle !== scope.bundle ||
        payload.dshVersion !== scope.dshVersion ||
        !isDeepStrictEqual(
          payload.roles?.slice().sort((a, b) => a.id.localeCompare(b.id)),
          scope.roles,
        )
      )
        throw refused()
      await checkSignedWork(signal)
      if (bridge !== undefined) throw refused()
      bridge = incomingBridge
    }
    const response = await forward(path.pathname + path.search, request.method, bytes, incomingBridge, signal)
    const body = await boundedBody(response.body, runtimeWireLimit)
    if (isHello) {
      const data = jsonBody(body)
      if (
        !response.ok ||
        data.projectId !== scope.projectId ||
        !finchUuid.test(data.leaseId ?? '') ||
        data.cursor !== 0 ||
        !Array.isArray(data.bindings) ||
        data.bindings.length !== 0
      )
        throw refused()
      lease = data.leaseId
    } else if (operation === 'ready') {
      const payload = jsonBody(bytes)
      ready = Boolean(
        lease &&
        response.status === 204 &&
        payload.state === 'ready' &&
        Array.isArray(payload.unrecovered) &&
        payload.unrecovered.length === 0,
      )
    } else if (isPoll && response.ok) {
      checkCommands(body, scope, attempts, routerStops)
    }
    write(reply, response.status, body, response.headers.get('content-type'))
  }

  return {
    ready: () => ready && !stop.aborted,
    readinessEvidence() {
      if (!ready || !bridge || !lease || stop.aborted) throw refused()
      return Object.freeze({ bridgeInstanceId: bridge, leaseId: lease })
    },
    checkSignedWork,
    async retire() {
      ready = false
      if (!bridge) return
      const response = await forward(
        runtimePrefix + 'ready',
        'POST',
        JSON.stringify({
          state: 'not_ready',
          reason: 'funded Finch supervisor stopped',
          unrecovered: [],
        }),
        bridge,
        AbortSignal.timeout(1000),
      )
      await response.body?.cancel()
      if (response.status !== 204) throw refused()
    },
    handle(request, reply) {
      const cancelled = new AbortController()
      reply.on('close', () => cancelled.abort())
      void (async () => {
        if (
          request.socket.remoteAddress !== undefined ||
          request.headers.host !== new URL(origin).host ||
          !request.url?.startsWith('/') ||
          request.url.startsWith('//')
        )
          throw refused()
        await settings.waitForProcess()
        startState()
        const path = new URL(request.url, origin)
        if (path.pathname.startsWith(privatePrefix)) {
          await privateRequest(request, reply, path, AbortSignal.any([cancelled.signal, AbortSignal.timeout(120_000)]))
        } else if (path.pathname.startsWith(runtimePrefix)) {
          const signal = AbortSignal.any([stop, cancelled.signal, AbortSignal.timeout(30_000)])
          try {
            await control(request, reply, path, signal)
          } catch (error) {
            if (path.pathname.endsWith('-result')) return reply.destroy()
            throw error
          }
        } else throw refused()
      })().catch(() => {
        if (reply.headersSent) reply.destroy()
        else write(reply, 403)
      })
    },
  }
}
