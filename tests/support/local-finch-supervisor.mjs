import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { once } from 'node:events'
import { chmodSync } from 'node:fs'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import { createFinchPeerBindings } from '../../apps/worker/src/creative-flow-finch-peer.ts'
import { finchHash, finchPhase, finchUuid, finchWireLimit } from '../../apps/worker/src/creative-flow-finch-wire.ts'
import { finchLinuxRelayGraceMs, isFinchLinuxBoundary } from './local-finch-linux.mjs'
import { localFinchAuthority } from './local-finch-authority.mjs'
import { privateMockDispatch } from './mock-llm.mjs'

const runtimePath = '/v1/runtime/'
const prototypePath = runtimePath + 'native-interactive/'
const controlPaths = new Set([
  'hello', 'ready', 'commands', 'receipts', 'observations', 'native-interactive/context',
  'native-interactive/sourced-context', 'native-interactive/reserve', 'native-interactive/settle',
  'native-interactive/result', 'native-interactive/sourced-result', 'native-interactive/revision-result',
])
const timeoutMs = 10_000
const maxCalls = 8
const controlLimit = 8 * 1024 * 1024
const refused = () => new Error('Local Finch authority unavailable')
const capability = () => randomBytes(32).toString('base64url')
const matchesBearer = (provided, expected) => {
  const value = Buffer.from(typeof provided === 'string' ? provided : '')
  const bearer = Buffer.from('Bearer ' + expected)
  return value.length === bearer.length && timingSafeEqual(value, bearer)
}

export function localFinchHttpOrigin(value) {
  const url = new URL(value)
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || url.origin !== value) {
    throw new Error('Local Finch requires explicit literal loopback HTTP origins')
  }
  return value
}

async function boundedBody(chunks, limit) {
  const buffers = []
  let length = 0
  for await (const chunk of chunks ?? []) {
    length += chunk.length
    if (length > limit) throw refused()
    buffers.push(chunk)
  }
  return Buffer.concat(buffers, length)
}

function write(reply, status, bytes, type) {
  if (reply.destroyed) return
  reply.writeHead(status, { 'cache-control': 'no-store', ...(type ? { 'content-type': type } : {}) }).end(bytes)
}

function phaseFor(observed, expected, expiresAt, remaining) {
  const phase = observed.revisionBinding === null ? 'b1' : 'b2'
  const pin = expected.phases[phase]
  if (observed.actorId !== expected.actorId || observed.projectId !== expected.projectId ||
    observed.runtimeId !== expected.runtimeId || observed.bundle !== expected.bundle ||
    observed.dshVersion !== expected.dshVersion || observed.closure !== expected.closure ||
    observed.commandBinding !== observed.revisionBinding || observed.commandToolDigest !== pin.toolDigest ||
    observed.toolDigest !== pin.toolDigest || observed.routeDigest !== pin.routeDigest ||
    observed.presetDigest !== pin.presetDigest || observed.sandboxDigest !== expected.sandboxDigest ||
    observed.egressDigest !== expected.egressDigest || observed.routeId !== finchPhase[phase].routeId ||
    observed.roleId !== pin.roleId || observed.provider !== expected.provider || observed.model !== expected.model ||
    !observed.payerRef.startsWith('fixture:') ||
    Math.min(expiresAt, observed.expiresAt.getTime()) <= Date.now() + remaining) throw refused()
  return phase
}

function checkModel(body, phase, expected) {
  const request = JSON.parse(body.toString('utf8'))
  const names = request.tools?.map(({ function: tool }) => tool?.name).sort()
  if (request.model !== expected.model || request.stream !== true ||
      !isDeepStrictEqual(names, ['interactive_read_input', finchPhase[phase].submit].sort())) throw refused()
}

/** Test-only supervisor. Each instance owns a fresh process, socket and pair of child capabilities. */
export async function startLocalFinchSupervisor({
  mode, apiUrl, bridgeUrl = apiUrl, verifierUrl, sender, projectId, actorId, conversationId, authorization, runtimeId,
  expected, expiresAt, boundary,
}) {
  if (mode === undefined || mode === 'off') return null
  const confined = mode === 'local-confined-linux-v1'
  if ((confined ? !isFinchLinuxBoundary(boundary) || process.platform !== 'linux' || process.arch !== 'x64'
      : mode !== 'local-deterministic-v1' || boundary) ||
    ![undefined, 'development', 'test'].includes(process.env.NODE_ENV) ||
    ['RENDER', 'RENDER_SERVICE_ID', 'RENDER_GIT_COMMIT', 'VERCEL', 'VERCEL_ENV', 'FLY_APP_NAME', 'K_SERVICE']
      .some((key) => process.env[key]) ||
    Object.keys(process.env).some((key) => /^(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NODE_USE_ENV_PROXY)$/i.test(key) &&
      process.env[key])) throw refused()
  const api = localFinchHttpOrigin(apiUrl)
  const bridgeBase = localFinchHttpOrigin(bridgeUrl)
  if (![projectId, actorId, conversationId, runtimeId].every((id) => finchUuid.test(id)) ||
      typeof authorization !== 'string' || !authorization.startsWith('Bearer ') ||
      !Number.isSafeInteger(expiresAt) || expiresAt <= Date.now() + timeoutMs || expiresAt > Date.now() + 900_000) {
    throw refused()
  }
  const dispatch = privateMockDispatch(sender)
  const authority = localFinchAuthority(verifierUrl)
  const runtimeCapability = capability()
  const modelCapability = capability()
  const peer = Object.freeze({})
  const bindPeer = createFinchPeerBindings()
  const stop = new AbortController()
  const expiry = setTimeout(() => stop.abort(), expiresAt - Date.now())
  expiry.unref()
  const calls = []
  const events = []
  const startup = Promise.withResolvers()
  // Callers can also use the captured protocol handshake. Avoid an unhandled rejection in that case.
  void startup.promise.catch(() => undefined)
  const evidence = { mode, projectId, runtimeId, expiresAt: new Date(expiresAt).toISOString() }
  let confinement
  let authorIdentity
  const verifyProcess = () => {
    if (!confined) return
    try {
      if (!isDeepStrictEqual(runtime.confinement.observe(), authorIdentity)) throw refused()
    } catch {
      stop.abort()
      throw refused()
    }
  }
  const record = (kind, { attemptId, phase, reservationId, callId, ordinal }) => {
    verifyProcess()
    events.push(Object.freeze({
      sequence: events.length + 1, kind, phase, projectId, runtimeId, attemptId, reservationId, callId, ordinal,
      ...(confined ? { processGeneration: authorIdentity.generation, confinementSha256: confinement.scopeDigest } : {}),
    }))
  }
  const reservations = new Map()
  const deliveries = new Map()
  const callIds = new Set()
  const ordinals = new Map()
  const stoppedAttempts = new Set()
  const maxFixtureCalls = 256
  let runtime
  let childDone
  let launchRequested = false
  let realToken
  let bridge
  let origin
  let scope
  let ready = false
  let pending
  let closing

  async function checkSignedWork(signal, remaining = 0) {
    const response = await fetch(api + '/api/v1/projects/' + projectId + '/creative-flow-pilot', {
      headers: { authorization }, redirect: 'error', signal,
    })
    if (!response.ok || !isDeepStrictEqual(await response.json(), { projectId, actorId, conversationId })) throw refused()
    const { exp } = JSON.parse(Buffer.from(authorization.split('.')[1], 'base64url').toString('utf8'))
    const signedExpiresAt = exp * 1000
    if (!Number.isSafeInteger(exp) || Date.now() + remaining >= signedExpiresAt) throw refused()
    return signedExpiresAt
  }

  function forward(path, method, body, bridgeId, signal) {
    return fetch(bridgeBase + path, {
      method, redirect: 'error', signal,
      ...(method === 'POST' ? { body } : {}),
      headers: { authorization: 'Bearer ' + realToken, 'content-type': 'application/json',
        'x-sophia-runtime-unit': scope.runtimeUnitId, 'x-sophia-bridge-instance': bridgeId, 'x-sophia-bridge-protocol': '1' },
    })
  }

  async function model(req, reply, signal) {
    if (!ready || !pending || pending.consumed || !pending.reservationId || req.method !== 'POST' ||
      !matchesBearer(req.headers.authorization, modelCapability)) throw refused()
    const active = pending
    active.consumed = true
    const callSignal = AbortSignal.any([signal, active.stop.signal, AbortSignal.timeout(timeoutMs)])
    const body = await boundedBody(req, finchWireLimit)
    // Root delivery and its independent receipt may cross in flight. A missing receipt is never treated as authority.
    let observed
    for (let n = 0; n < 8 && !observed; n++) {
      if (n > 0) await delay(50, undefined, { signal: callSignal })
      observed = await authority.verify({ ...active, bridge }, callSignal)
    }
    if (!observed || stoppedAttempts.has(active.ids.attemptId) ||
      observed.commandId !== active.delivery.commandId || observed.authorityEpoch !== String(active.epoch)) throw refused()
    const phase = phaseFor(observed, scope, expiresAt, timeoutMs)
    if (phase !== active.delivery.phase || observed.revisionBinding !== active.delivery.binding) throw refused()
    checkModel(body, phase, scope)
    const signedExpiresAt = await checkSignedWork(callSignal, timeoutMs)
    const current = (use) => authority.verify({ ...active, bridge }, callSignal, use)
    const dispatched = await current((verified) => {
      if (!isDeepStrictEqual(verified, observed)) throw refused()
      const ordinal = (ordinals.get(observed.attemptId) ?? 0) + 1
      if (ordinal > maxCalls || stoppedAttempts.has(observed.attemptId)) throw refused()
      callSignal.throwIfAborted()
      phaseFor(observed, scope, Math.min(expiresAt, signedExpiresAt), timeoutMs)
      ordinals.set(observed.attemptId, ordinal)
      const call = active.call = Object.freeze({
        phase, attemptId: observed.attemptId, commandId: observed.commandId, authorityEpoch: observed.authorityEpoch,
        grantId: observed.grantId, revisionBinding: observed.revisionBinding, ordinal, reservationId: active.reservationId,
        callId: active.callId,
      })
      calls.push(call)
      record('dispatch', call)
      const response = dispatch(body, callSignal)
      // No resend if verification's COMMIT or the response becomes ambiguous.
      void response.catch(() => undefined)
      return { call, response }
    })
    if (!dispatched) throw refused()
    const { call } = dispatched
    const response = await dispatched.response
    if (!response.ok || !response.headers.get('content-type')?.startsWith('text/event-stream')) throw refused()
    const bytes = await boundedBody(response.body, finchWireLimit)
    await checkSignedWork(callSignal)
    if (!isDeepStrictEqual(await current(), observed) || stoppedAttempts.has(observed.attemptId)) throw refused()
    callSignal.throwIfAborted()
    phaseFor(observed, scope, expiresAt, 0)
    record('response', call)
    write(reply, 200, bytes, 'text/event-stream')
  }

  function receiveCommands(bytes) {
    for (const { command } of JSON.parse(bytes.toString('utf8')).commands) {
      const { projectId: targetProject, runtimeUnitId, resourceId, attemptId, authorityEpoch } = command.binding
      if (targetProject !== projectId || runtimeUnitId !== scope.runtimeUnitId || resourceId !== scope.resourceId ||
          !finchUuid.test(attemptId)) throw refused()
      if (command.kind === 'stop') {
        stoppedAttempts.add(attemptId)
        if (pending?.ids.attemptId === attemptId) pending.stop.abort()
        continue
      }
      if (command.kind !== 'create') throw refused()
      if (command.payload.scrubbed === true) {
        stoppedAttempts.add(attemptId)
        if (pending?.ids.attemptId === attemptId) pending.stop.abort()
        continue
      }
      const phase = Object.keys(scope.phases).find((key) => scope.phases[key].roleId === command.payload.role)
      const binding = command.payload.interactiveRevisionBindingSha256 ?? null
      if (!phase || scope.phases[phase].routeId !== command.payload.route ||
        scope.phases[phase].toolDigest !== command.payload.interactiveToolDigest ||
        (phase === 'b1' ? binding !== null : !finchHash.test(binding ?? ''))) throw refused()
      const delivery = Object.freeze({ phase, binding, commandId: command.commandId, epoch: authorityEpoch })
      const prior = deliveries.get(attemptId)
      if (prior ? !isDeepStrictEqual(prior, delivery) : deliveries.size >= maxFixtureCalls) throw refused()
      deliveries.set(attemptId, delivery)
    }
  }

  async function control(req, reply, path, signal) {
    const bridgeId = req.headers['x-sophia-bridge-instance']
    const operation = path.pathname.slice(runtimePath.length)
    const hello = operation === 'hello'
    const commandPoll = operation === 'commands'
    if (!controlPaths.has(operation) || req.method !== (commandPoll ? 'GET' : 'POST') ||
      (!commandPoll && path.search) || !matchesBearer(req.headers.authorization, runtimeCapability) ||
      req.headers['x-sophia-runtime-unit'] !== scope.runtimeUnitId || req.headers['x-sophia-bridge-protocol'] !== '1' ||
      !finchUuid.test(bridgeId ?? '') || (hello ? !!bridge : bridge !== bridgeId)) throw refused()

    const body = await boundedBody(req, controlLimit)
    const payload = body.length ? JSON.parse(body.toString('utf8')) : null
    if (hello) {
      if (bridge || payload.bundle !== scope.bundle || payload.dshVersion !== scope.dshVersion || payload.protocolVersion !== 1 ||
          !isDeepStrictEqual(payload.roles?.slice().sort((a, b) => a.id.localeCompare(b.id)), scope.roles)) throw refused()
      if (!bindPeer(peer, bridgeId)) throw refused()
      bridge = bridgeId
    } else if (!ready && operation !== 'ready') throw refused()

    const reserve = path.pathname === prototypePath + 'reserve'
    const settle = path.pathname === prototypePath + 'settle'
    let opened
    if (reserve) {
      const { attemptId, nativeSessionId, callId, kind, provider, purpose } = payload
      const delivery = deliveries.get(attemptId)
      if (!delivery || pending || callIds.size >= maxFixtureCalls || stoppedAttempts.has(attemptId) ||
          !finchUuid.test(attemptId) || nativeSessionId !== 'sophia-' + attemptId ||
          typeof callId !== 'string' || !callId.startsWith('llm-') || !finchUuid.test(callId.slice(4)) ||
          kind !== 'model' || provider !== scope.provider || (purpose !== undefined && purpose !== 'call') ||
          callIds.has(callId)) throw refused()
      callIds.add(callId)
      opened = pending = { ids: { attemptId, nativeSessionId }, callId, epoch: delivery.epoch, delivery,
        stop: new AbortController() }
    }
    const settling = settle ? reservations.get(payload.reservationId) : undefined
    if (settle && (!settling || payload.outcome !== 'uncertain' ||
        payload.attemptId !== settling.ids.attemptId || payload.nativeSessionId !== settling.ids.nativeSessionId)) throw refused()
    const publication = ['result', 'sourced-result', 'revision-result'].some((kind) =>
      path.pathname === prototypePath + kind,
    )
    try {
      let response
      let bytes
      try {
        response = await forward(path.pathname + path.search, req.method, body, bridgeId, signal)
        bytes = await boundedBody(response.body, controlLimit)
      } catch (error) {
        // The native publisher owns exact-body replay after an ambiguous acknowledgement.
        if (!publication) throw error
        reply.destroy()
        return
      }
      if (hello) {
        const accepted = response.ok && JSON.parse(bytes.toString('utf8'))
        if (!accepted || accepted.projectId !== projectId || !finchUuid.test(accepted.leaseId) ||
            accepted.bindings.length !== 0 || accepted.cursor !== 0) throw refused()
        authority.bindLease(accepted.leaseId)
        Object.assign(evidence, { bridge, leaseId: accepted.leaseId, helloStatus: response.status })
      } else if (operation === 'ready') {
        ready = response.status === 204 && payload.state === 'ready' && payload.unrecovered.length === 0
        if (ready) {
          evidence.readyStatus = response.status
          evidence.verifiedAt = new Date().toISOString()
          startup.resolve()
        }
      } else if (opened) {
        const reservation = response.ok && JSON.parse(bytes.toString('utf8'))
        if (!reservation || reservation.state !== 'reserved' || !finchUuid.test(reservation.reservationId) ||
            reservations.has(reservation.reservationId)) throw refused()
        opened.reservationId = reservation.reservationId
        reservations.set(opened.reservationId, opened)
      } else if (settling && response.ok && !settling.settled) {
        const settled = JSON.parse(bytes.toString('utf8'))
        if (settled.reservationId !== settling.reservationId || settled.state !== 'uncertain') throw refused()
        settling.settled = true
        if (settling.call) record('settled_uncertain', settling.call)
        if (pending === settling) pending = undefined
      } else if (commandPoll && response.ok) {
        receiveCommands(bytes)
      }
      write(reply, response.status, bytes, response.headers.get('content-type'))
    } finally {
      if (opened && !opened.reservationId) pending = undefined
    }
  }

  const httpOptions = { headersTimeout: 5000, requestTimeout: 30_000 }
  const handle = (req, reply) => {
    const disconnected = new AbortController()
    reply.on('close', () => disconnected.abort())
    const signal = AbortSignal.any([stop.signal, disconnected.signal, AbortSignal.timeout(30_000)])
    void (async () => {
      if (!runtime || runtime.child.exitCode !== null || runtime.child.signalCode !== null || signal.aborted ||
          req.headers.host !== new URL(origin).host || !req.url?.startsWith('/') || req.url.startsWith('//')) throw refused()
      if (confined) {
        if (req.socket.remoteAddress !== undefined) throw refused()
        await confinementPending
        if (signal.aborted) throw refused()
        verifyProcess()
      }
      const path = new URL(req.url, origin)
      if (req.url === '/v1/chat/completions') await model(req, reply, signal)
      else if (path.pathname.startsWith(runtimePath)) await control(req, reply, path, signal)
      else throw refused()
    })().catch(() => {
      if (!reply.headersSent) write(reply, req.url === '/v1/chat/completions' ? 422 : 403)
      else reply.destroy()
    })
  }
  const server = createServer(httpOptions, handle)
  const relay = confined ? createServer(httpOptions, handle) : null
  let confinementPending

  async function close() {
    stop.abort()
    startup.reject(refused())
    clearTimeout(expiry)
    const ended = [server, ...(relay ? [relay] : [])].map((listener) => {
      const closed = new Promise((resolve) => listener.close(resolve))
      listener.closeAllConnections()
      return closed
    })
    if (runtime) {
      void runtime.stop()
      const finished = (ms) => Promise.race([childDone.then(() => true), delay(ms, false)])
      if (!(await finished(confined ? finchLinuxRelayGraceMs : 2000))) {
        void runtime.stop('SIGKILL')
        evidence.childExited = await finished(2000)
      } else evidence.childExited = true
      if (confined) Object.assign(evidence, await runtime.confinement.stopped())
    }
    if (bridge) {
      evidence.leaseNotReady = await forward(runtimePath + 'ready', 'POST',
        JSON.stringify({ state: 'not_ready', reason: 'local Finch supervisor stopped', unrecovered: [] }),
        bridge, AbortSignal.timeout(1000)).then(async (reply) => {
        await reply.body?.cancel()
        return reply.status === 204
      }, () => false)
    }
    realToken = undefined
    await Promise.all([...ended, authority.close()])
    if (confined) await boundary.close()
    evidence.closed = true
  }
  const shutdown = () => closing ??= close()
  stop.signal.addEventListener('abort', () => queueMicrotask(() => { void shutdown().catch(() => undefined) }), { once: true })
  try {
    await checkSignedWork(AbortSignal.timeout(3000))
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    origin = 'http://127.0.0.1:' + server.address().port
    if (relay) {
      relay.listen(boundary.unixPath)
      await once(relay, 'listening')
      chmodSync(boundary.unixPath, 0o600)
    }
    return {
      modelUrl: origin + '/v1',
      calls: () => calls.slice(),
      snapshot: () => events.slice(),
      evidence: () => structuredClone(evidence),
      close: shutdown,
      async launch({ token, proof, spawn }) {
        try {
          if (launchRequested || stop.signal.aborted) throw refused()
          launchRequested = true
          if (!finchHash.test(proof.closure) || proof.roles.length !== 2) throw refused()
          const resourceId = await authority.freshRegistration({
            token, projectId, actorId, conversationId, runtimeId, runtimeUnitId: proof.runtimeUnitId, expiresAt,
          }, stop.signal)
          scope = Object.freeze({ ...expected, ...proof, projectId, actorId, runtimeId, resourceId })
          Object.assign(evidence, proof, { resourceId })
          await checkSignedWork(stop.signal)
          stop.signal.throwIfAborted()
          realToken = token
          const transport = { bridgeUrl: origin, runtimeCapability, modelCapability }
          runtime = confined ? boundary.launch({ ...transport, closure: proof.closure }) : spawn(transport)
          childDone = Promise.race([runtime.exited, once(runtime.child, 'error')])
          void childDone.then(shutdown).catch(() => undefined)
          evidence.pid = runtime.child.pid
          if (confined) {
            if (!runtime.confinement) throw refused()
            confinementPending = runtime.confinement.attestation.then((measured) => {
              authorIdentity = runtime.confinement.observe()
              if (authorIdentity.generation !== measured.generation || authorIdentity.pid !== measured.pid ||
                authorIdentity.startTicks !== measured.startTicks) throw refused()
              const scopeDigest = 'sha256:' + createHash('sha256')
                .update(JSON.stringify([measured.scopeDigest, projectId, runtimeId])).digest('hex')
              confinement = Object.freeze({ ...measured, scopeDigest })
              evidence.confinement = confinement
            })
            await confinementPending
          }
          return {
            ...runtime, stop: shutdown,
            async waitReady() {
              try {
                await Promise.race([startup.promise, delay(60_000, undefined, { ref: false }).then(() => { throw refused() })])
              } catch (error) {
                await shutdown()
                throw error
              }
            },
          }
        } catch (error) {
          await shutdown()
          throw error
        }
      },
    }
  } catch (error) {
    await shutdown()
    throw error
  }
}
