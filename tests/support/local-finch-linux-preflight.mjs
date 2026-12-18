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
import { finchLinuxAbi, makeFinchLinuxBoundary } from './local-finch-linux.mjs'

const abi = finchLinuxAbi()
const unit = loadRuntimeUnit()
assertRecordedArtifacts(unit, RUNTIME_DIR)
const scratch = mkdtempSync(join(realpathSync(tmpdir()), 'cf-i18-preflight-'))
const layout = homeLayout(join(scratch, 'author'))
const observed = Promise.withResolvers()
let boundary
let runtime
let verified = false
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
  const proof = await runtime.confinement.attestation
  verified = true
  await Promise.race([
    observed.promise,
    delay(60_000, undefined, { ref: false }).then(() => {
      throw new Error('CF-I18 preflight did not observe the installed runtime on the private relay')
    }),
  ])
  assert.equal(directRequests, 0)
  assert.equal(proof.landlockAbi, abi)
  assert.equal(proof.checksPassed && proof.descendantChecksPassed && proof.onlyLoopbackRoutes, true)
  console.log(
    JSON.stringify({ kind: 'CF-I18 preflight, no signed admission', proof, closure, sandboxDigest, egressDigest }),
  )
} finally {
  try {
    if (runtime) {
      const stopped = await Promise.race([runtime.stop().then(() => true), delay(2000, false)])
      if (!stopped) {
        const killed = await Promise.race([runtime.stop('SIGKILL').then(() => true), delay(2000, false)])
        assert.equal(killed, true)
      }
      if (verified) assert.equal(await runtime.confinement.stopped(), true)
    }
  } finally {
    await Promise.all([close(unix), close(direct)])
    await boundary?.close()
    rmSync(scratch, { recursive: true })
  }
}
