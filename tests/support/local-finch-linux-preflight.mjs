import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { chmodSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { RUNTIME_DIR, loadRuntimeUnit } from '../../scripts/lib/common.mjs'
import {
  assertRecordedArtifacts,
  executorClosureDigest,
  homeLayout,
  installProfile,
} from '../../scripts/lib/profile.mjs'
import { finchLinuxAbi, finchLinuxRelayGraceMs, makeFinchLinuxBoundary } from './local-finch-linux.mjs'

const abi = finchLinuxAbi()
const unit = loadRuntimeUnit()
assertRecordedArtifacts(unit, RUNTIME_DIR)
const scratch = mkdtempSync(join(realpathSync(tmpdir()), 'cf-i18-preflight-'))
const layout = homeLayout(join(scratch, 'author'))
const observed = Promise.withResolvers()
let boundary
let runtime
let preflight
let shutdown
let failureStage
let directRequests = 0
const direct = createServer((_req, reply) => {
  directRequests++
  reply.writeHead(403).end()
})
const unix = createServer((request, reply) => {
  if (request.method === 'POST' && request.url === '/v1/runtime/hello') observed.resolve()
  request.resume()
  reply.writeHead(403).end() // This probe never admits a runtime, command, or model call.
})
const close = (server) => {
  const closed = new Promise((resolve) => server.close(resolve))
  server.closeAllConnections()
  return closed
}

function reportedFailure(text) {
  const launcher = text.match(/^author policy or exec refused \((\d{1,3}|None)\)$/m)
  const relay = text.match(/^local Finch confinement refused \((\d{1,3}|None)\)$/m)
  const loader = text.match(/error while loading shared libraries: ([\w.+-]+):/)
  const knownLibraries = new Set([
    'ld-linux-x86-64.so.2',
    'libc.so.6',
    'libdl.so.2',
    'libgcc_s.so.1',
    'libm.so.6',
    'libpthread.so.0',
    'librt.so.1',
    'libstdc++.so.6',
  ])
  return {
    launcherErrno: launcher && launcher[1] !== 'None' ? Number(launcher[1]) : null,
    launcherRefused: !!launcher,
    relayErrno: relay && relay[1] !== 'None' ? Number(relay[1]) : null,
    relayRefused: !!relay,
    dynamicLoaderError: !!loader,
    library: knownLibraries.has(loader?.[1]) ? loader[1] : null,
    nodeAssertion: /Assertion failed|Assertion .* failed/.test(text),
    threadStartupError: /uv_thread_create|WorkerThreadsTaskRunner/.test(text),
    moduleResolutionError: /ERR_MODULE_NOT_FOUND|MODULE_NOT_FOUND/.test(text),
    accessError: /EACCES|EPERM|Permission denied|Operation not permitted/.test(text),
    opensslConfigError: /OpenSSL configuration error/i.test(text),
    opensslBioFileError: /BIO_(?:new_file|routines)|BIO routines/i.test(text),
    bridgeLoaded: /^\[sophia-control-bridge\] loaded /m.test(text),
    outputPresent: text.length > 0,
  }
}

try {
  installProfile({ unit, runtimeDir: RUNTIME_DIR, layout })
  chmodSync(layout.root, 0o700)
  boundary = await makeFinchLinuxBoundary({ layout, unit, runtimeDir: RUNTIME_DIR })
  direct.listen(0, '127.0.0.1')
  await once(direct, 'listening')
  const bridgeUrl = 'http://127.0.0.1:' + direct.address().port
  unix.listen(boundary.unixPath)
  await once(unix, 'listening')
  chmodSync(boundary.unixPath, 0o600)
  const { selected, sandboxDigest, egressDigest } = await boundary.prepare(bridgeUrl, () => '[]')
  const { digest: closure } = await executorClosureDigest({
    unit,
    runtimeDir: RUNTIME_DIR,
    layout,
    overlays: [selected],
  })
  runtime = boundary.launch({
    bridgeUrl,
    runtimeCapability: randomBytes(32).toString('base64url'),
    modelCapability: randomBytes(32).toString('base64url'),
    closure,
  })
  failureStage = 'author-attestation'
  const proof = await runtime.confinement.attestation
  failureStage = 'relay-hello'
  await Promise.race([
    observed.promise,
    runtime.exited.then(() => {
      throw new Error('CF-I18 author exited before the private relay observed hello')
    }),
    delay(60_000, undefined, { ref: false }).then(() => {
      throw new Error('CF-I18 preflight did not observe the installed runtime on the private relay')
    }),
  ])
  assert.equal(directRequests, 0)
  assert.equal(proof.landlockAbi, abi)
  assert.equal(proof.checksPassed && proof.descendantChecksPassed && proof.onlyLoopbackRoutes, true)
  assert.equal(proof.sameNamespaceControlAccepted, true)
  assert.equal(proof.unexpectedListenerAccepts, 0)
  preflight = { kind: 'CF-I18 preflight, no signed admission', proof, closure, sandboxDigest, egressDigest }
} finally {
  try {
    if (runtime) {
      const stopped = await Promise.race([runtime.stop().then(() => true), delay(finchLinuxRelayGraceMs, false)])
      if (!stopped) {
        const killed = await Promise.race([runtime.stop('SIGKILL').then(() => true), delay(2000, false)])
        assert.equal(killed, true)
      }
      shutdown = await runtime.confinement.stopped()
      if (!preflight)
        console.error(
          JSON.stringify({
            kind: 'CF-I18 preflight startup failure',
            stage: failureStage,
            authorExited: shutdown.authorExited,
            relayExit: shutdown.relayExit,
            authorTermination: shutdown.authorTermination,
            reported: reportedFailure(runtime.stderr()),
          }),
        )
      if (preflight) {
        assert.equal(shutdown.authorExited, true)
        assert.equal(shutdown.relayExit?.signal, null)
        assert.notEqual(shutdown.relayExit.code, 78)
        assert.equal(shutdown.authorTermination?.unexpectedListenerAccepts, 0)
        assert.equal(shutdown.authorTermination.relayFailure, null)
        assert.equal(directRequests, 0)
      }
    }
  } finally {
    await Promise.all([close(unix), close(direct)])
    await boundary?.close()
    rmSync(scratch, { recursive: true })
  }
}
console.log(JSON.stringify({ ...preflight, shutdown }))
