/** Operator entry for the dedicated funded Finch author and private sender. Stock worker startup never runs it. */
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { chmodSync } from 'node:fs'
import { createServer } from 'node:http'
import { isAbsolute, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { RUNTIME_DIR, loadRuntimeUnit } from '../../../scripts/lib/common.mjs'
import { assertRecordedArtifacts, profileDrift } from '../../../scripts/lib/profile.mjs'
import { createFundedFinchAuthoringRelay, finchLoopbackOrigin } from './creative-flow-finch-authoring-relay.mjs'
import { finchLinuxRelayGraceMs, makeFinchLinuxBoundary } from './creative-flow-finch-linux.mjs'
import { finchPilotResponses } from '../../worker/src/creative-flow-finch-pilot-responses.ts'
import { finchCutoff, finchHash, finchModel, finchUuid } from '../../worker/src/creative-flow-finch-wire.ts'

const refused = () => new Error('Funded Finch operator launch unavailable')
const capability = () => randomBytes(32).toString('base64url')
const roleRoutes = [
  ['sophia-native-interactive-revision-v1', 'native-interactive-revision-v1'],
  ['sophia-native-interactive-v1', 'native-interactive-v1'],
]

function expiryOf(expiry) {
  const end = Date.parse(expiry)
  if (!Number.isFinite(end) || end > finchCutoff || end <= Date.now() || new Date(end).toISOString() !== expiry) {
    throw refused()
  }
  return end
}

function launchPolicy(input, executorDigest) {
  const { projectId, nativeResourceId, payerResourceId, expiresAt, timeoutMs } = input
  const limits = ({ maxInputBytes, framingTokens, maxOutputTokens, maxCalls }) =>
    Object.freeze({ maxInputBytes, framingTokens, maxOutputTokens, maxCalls })
  // Only immutable dispatch bounds cross into the author process. The operator session never crosses this boundary.
  return Object.freeze({
    projectId,
    nativeResourceId,
    payerResourceId,
    executorDigest,
    expiresAt,
    timeoutMs,
    b1: limits(input.b1),
    b2: limits(input.b2),
  })
}

const effectiveModel = (model) => model === undefined ? finchModel : model

/** Select the approved model once for the actual staged overlay and its measurement. */
export async function measureFundedFinchModel({ approvedModel, finchB1, composition, identity, prepare }) {
  const model = effectiveModel(approvedModel)
  if (model !== finchModel && model !== finchPilotResponses.model) throw refused()
  const config = ({ sandboxDigest, egressDigest }) => ({
    sandboxDigest,
    egressDigest,
    finchB1,
    ...(model === finchPilotResponses.model ? { model } : {}),
  })
  const pins = await prepare((measured) => composition.fundedFinchOverlay(identity.bundleDir, config(measured)))
  const { sandboxDigest, egressDigest, selected } = pins
  const executorDigest = composition.fundedFinchClosure({ ...identity, overlays: [Buffer.from(selected)] }, config(pins))
  if (!finchHash.test(executorDigest)) throw refused()
  return { executorDigest, sandboxDigest, egressDigest, model }
}

function qualifiedRegistration(session, policy, proof) {
  if (
    !session ||
    typeof session.authorization !== 'string' ||
    !session.authorization.startsWith('Bearer ') ||
    typeof session.runtimeToken !== 'string' ||
    !/^[\w-]{32,128}$/.test(session.runtimeToken) ||
    typeof session.verifyAttempt !== 'function' ||
    typeof session.openAttempt !== 'function' ||
    typeof session.reportAuthorReady !== 'function' ||
    typeof session.close !== 'function' ||
    !Array.isArray(session.roles) ||
    session.roles.length !== 2 ||
    !session.roles.every(
      ({ presetDigest }) => typeof presetDigest === 'string' && /^sha256:[a-f0-9]{64}$/.test(presetDigest),
    ) ||
    !isDeepStrictEqual(session.roles.map(({ id, route }) => [id, route]).sort(), [...roleRoutes].sort()) ||
    effectiveModel(session.model) !== effectiveModel(proof.model) ||
    session.executorDigest !== proof.executorDigest ||
    session.bundleSha256 !== proof.bundleSha256 ||
    session.sandboxDigest !== proof.sandboxDigest ||
    session.egressDigest !== proof.egressDigest
  )
    throw refused()
  const { exp } = JSON.parse(Buffer.from(session.authorization.split('.')[1], 'base64url').toString('utf8'))
  if (!Number.isSafeInteger(exp) || exp * 1000 < expiryOf(policy.expiresAt)) throw refused()
}

function closeServer(server) {
  const done = new Promise((resolve) => server.close(resolve))
  server.closeAllConnections()
  return done
}

async function stopChild(runtime) {
  if (!runtime) return
  if (!(await Promise.race([runtime.stop().then(() => true), delay(finchLinuxRelayGraceMs, false)]))) {
    if (!(await Promise.race([runtime.stop('SIGKILL').then(() => true), delay(2000, false)]))) throw refused()
  }
  const { authorExited, relayExit, authorTermination } = await runtime.confinement.stopped()
  if (
    !authorExited ||
    !relayExit ||
    !authorTermination ||
    authorTermination.relayFailure !== null ||
    authorTermination.unexpectedListenerAccepts !== 0
  )
    throw refused()
}

function requireAuthorHost() {
  if (
    process.platform !== 'linux' ||
    process.arch !== 'x64' ||
    process.getuid() === 0 ||
    Object.keys(process.env).some(
      (key) => /^(?:HTTP_PROXY|HTTPS_PROXY|ALL_PROXY|NODE_USE_ENV_PROXY)$/i.test(key) && process.env[key],
    )
  )
    throw refused()
}

export async function runFundedFinchAuthoring(operator, externalStop) {
  externalStop.throwIfAborted()
  requireAuthorHost()
  const { layout, actorId, conversationId, finchB1, nodeExecutableSha256, openMeasuredRegistration } = operator
  const input = operator.policy
  if (
    typeof openMeasuredRegistration !== 'function' || !finchHash.test(nodeExecutableSha256 ?? '') ||
    ![actorId, conversationId, input.projectId, input.payerResourceId, input.nativeResourceId].every((id) =>
      finchUuid.test(id),
    )
  ) {
    throw refused()
  }
  const api = finchLoopbackOrigin(operator.apiUrl)
  const end = expiryOf(input.expiresAt)
  const stop = new AbortController()
  const expires = AbortSignal.timeout(Math.max(0, end - Date.now()))
  const signal = AbortSignal.any([externalStop, stop.signal, expires])
  const unit = loadRuntimeUnit()
  if (process.versions.node !== unit.toolchain.node_exact_version) throw refused()
  assertRecordedArtifacts(unit, RUNTIME_DIR)
  if (profileDrift({ unit, layout }).length !== 0) throw refused()
  const profileDir = join(layout.dshHome, 'profiles', unit.dsh.profile)
  const bundleDir = join(profileDir, 'node_modules', ...unit.sophia_bundle.name.split('/'))
  // This import is inside the recorded profile. The pure measurement module needs no dsh peer loader in the operator process.
  const module = await import(pathToFileURL(join(bundleDir, 'dist', 'funded-finch-closure.js')).href)
  const boundary = await makeFinchLinuxBoundary({ layout, unit, runtimeDir: RUNTIME_DIR })
  const http = { headersTimeout: 5000, requestTimeout: 30_000 }
  const direct = createServer(http, (_request, reply) => reply.writeHead(403).end())
  let relay, runtime, session, attestation
  let measured, observed
  const unix = createServer(http, (request, reply) => {
    if (relay) relay.handle(request, reply)
    else reply.writeHead(403).end()
  })

  try {
    direct.listen(0, '127.0.0.1')
    await once(direct, 'listening', { signal })
    const origin = `http://127.0.0.1:${direct.address().port}`
    unix.listen(boundary.unixPath)
    await once(unix, 'listening', { signal })
    chmodSync(boundary.unixPath, 0o600)
    const { executorDigest: closure, sandboxDigest, egressDigest, model } = await measureFundedFinchModel({
      approvedModel: input.model,
      finchB1,
      composition: module,
      identity: {
        runtimeDir: RUNTIME_DIR,
        dshHome: layout.dshHome,
        profileDir,
        bundleDir,
        archive: unit.sophia_bundle.archive,
        profile: unit.dsh.profile,
        toolchain: { node: process.version, platform: process.platform, arch: process.arch },
      },
      prepare: (patch) => boundary.prepare(origin, patch),
    })
    const policy = launchPolicy(input, closure)
    const proof = Object.freeze({
      actorId,
      conversationId,
      policy,
      runtimeUnitId: unit.id,
      executorDigest: closure,
      sandboxDigest,
      egressDigest,
      bundleSha256: unit.sophia_bundle.archive_sha256,
      ...(model === finchPilotResponses.model ? { model } : {}),
    })
    // The operator owns exact grants, fresh runtime registration and the live restricted verifier. There is no fixture fallback.
    session = await openMeasuredRegistration(proof, signal)
    qualifiedRegistration(session, policy, proof)
    const runtimeCapability = capability()
    const senderCapability = capability()
    const scope = {
      ...policy,
      actorId,
      conversationId,
      runtimeUnitId: unit.id,
      bundle: unit.sophia_bundle.name + '@' + unit.sophia_bundle.version,
      dshVersion: unit.dsh.package_version,
      roles: session.roles.slice().sort((a, b) => a.id.localeCompare(b.id)),
    }
    relay = createFundedFinchAuthoringRelay({
      api,
      origin,
      scope,
      runtimeToken: session.runtimeToken,
      runtimeCapability,
      senderCapability,
      authorization: session.authorization,
      stop: signal,
      waitForProcess: () => attestation,
      startState() {
        const now = runtime.confinement.observe()
        if (!measured || !isDeepStrictEqual(observed, now)) {
          stop.abort()
          throw refused()
        }
        return measured
      },
      async verifyAttempt(witness, active) {
        const observed = await session.verifyAttempt(witness, active)
        return observed && effectiveModel(observed.model) === model ? observed : null
      },
      openAttempt: (witness, active) => session.openAttempt(witness, active),
    })
    await relay.checkSignedWork(AbortSignal.any([signal, AbortSignal.timeout(3000)]))
    signal.throwIfAborted()
    runtime = boundary.launch({
      bridgeUrl: origin,
      runtimeCapability,
      modelCapability: senderCapability,
      closure,
      fundedPolicy: policy,
    })
    attestation = runtime.confinement.attestation.then((receipt) => {
      observed = runtime.confinement.observe()
      if (
        receipt.nodeSha256 !== nodeExecutableSha256 ||
        receipt.generation !== observed.generation ||
        receipt.pid !== observed.pid ||
        receipt.startTicks !== observed.startTicks
      ) {
        throw refused()
      }
      measured = receipt
    })
    void runtime.exited.then(() => stop.abort())
    await attestation
    const readyBy = Date.now() + 60_000
    while (!relay.ready()) {
      if (Date.now() >= readyBy) throw refused()
      await delay(50, undefined, { signal })
    }
    await session.reportAuthorReady(Object.freeze({ ...proof, ...relay.readinessEvidence(),
      host: measured, roles: scope.roles, expiresAt: policy.expiresAt }), signal)
    signal.throwIfAborted()
    if (!signal.aborted) await new Promise((resolve) => signal.addEventListener('abort', resolve, { once: true }))
    if (!externalStop.aborted && !expires.aborted) throw refused()
  } finally {
    stop.abort()
    try {
      try {
        await stopChild(runtime)
      } finally {
        await relay?.retire()
      }
    } finally {
      await Promise.all([closeServer(unix), closeServer(direct)])
      try {
        if (typeof session?.close === 'function') await session.close()
      } finally {
        await boundary.close()
      }
    }
  }
}

async function main() {
  const stop = new AbortController()
  const halt = () => stop.abort()
  process.once('SIGINT', halt)
  process.once('SIGTERM', halt)
  try {
    const [bootstrap] = process.argv.slice(2)
    if (process.argv.length !== 3 || !bootstrap || !isAbsolute(bootstrap)) throw refused()
    requireAuthorHost()
    const operator = await import(pathToFileURL(bootstrap).href)
    if (typeof operator.openFundedFinchOperator !== 'function') throw refused()
    await runFundedFinchAuthoring(await operator.openFundedFinchOperator(stop.signal), stop.signal)
    process.stdout.write('Funded Finch authoring process retired\n')
  } catch {
    process.stderr.write('Funded Finch authoring startup or lifecycle could not be qualified\n')
    process.exitCode = 2
  } finally {
    process.off('SIGINT', halt)
    process.off('SIGTERM', halt)
  }
}

if (import.meta.main) await main()
