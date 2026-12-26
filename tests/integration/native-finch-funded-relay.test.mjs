import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, rmdirSync, writeFileSync } from 'node:fs'
import { createServer, request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { measureFundedFinchModel } from '../../apps/execution-host/src/creative-flow-finch-authoring-run.mjs'
import { createFundedFinchAuthoringRelay } from '../../apps/execution-host/src/creative-flow-finch-authoring-relay.mjs'
import { assertConfigOnlyPatch } from '../../packages/dsh-bundle/dist/executor-identity.js'
import { fundedFinchClosure, fundedFinchOverlay } from '../../packages/dsh-bundle/dist/funded-finch-closure.js'
import { FINCH_TOOL_DIGEST } from '../../packages/dsh-bundle/dist/native-interactive.js'

const token = () => randomBytes(32).toString('base64url')
const digest = (body) => createHash('sha256').update(body).digest('hex')

test('funded entry refuses a hostile environment before importing the private operator bootstrap', (t) => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'finch-bootstrap-'))
  t.after(() => rmSync(root, { recursive: true }))
  const bootstrap = join(root, 'operator.mjs')
  writeFileSync(bootstrap, "process.stdout.write('unexpected bootstrap import\\n')\n")
  const entry = new URL('../../apps/execution-host/src/creative-flow-finch-authoring-run.mjs', import.meta.url)
  const result = spawnSync(process.execPath, [fileURLToPath(entry), bootstrap], {
    env: { HTTPS_PROXY: 'http://127.0.0.1:9', PATH: process.env.PATH ?? '' },
    encoding: 'utf8', timeout: 5000,
  })
  assert.equal(result.status, 2)
  assert.equal(result.stdout, '')
  assert.match(result.stderr, /authoring startup or lifecycle could not be qualified/)
})

test('the native launcher separately measures the incumbent and pilot model overlays', async (t) => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'finch-closure-'))
  t.after(() => rmSync(root, { recursive: true }))
  const runtimeDir = join(root, 'runtime')
  const dshHome = join(root, 'dsh-home')
  const profileDir = join(dshHome, 'profiles', 'sophia-runtime')
  const bundleDir = join(profileDir, 'node_modules', '@sophia', 'dsh-bundle')
  const archive = 'bundle.tgz'
  mkdirSync(join(bundleDir, 'dist'), { recursive: true })
  mkdirSync(runtimeDir)
  const entry = join(bundleDir, 'dist', 'funded-finch-install.js')
  writeFileSync(entry, 'fixture entry')
  writeFileSync(join(profileDir, 'package.json'), JSON.stringify({ dependencies: { '@sophia/dsh-bundle': 'file:bundle.tgz' },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@sophia/dsh-bundle'] } } }))
  for (const file of ['pnpm-workspace.yaml', 'pnpm-lock.yaml', archive]) {
    writeFileSync(join(profileDir, file), 'fixture input')
  }
  writeFileSync(join(profileDir, 'cordis.patch.yml'), '[]')
  const fixture = (file) => readFileSync(new URL(`../../apps/api/src/fixtures/finch-explore-source/${file}.fixture`, import.meta.url), 'utf8')
  const config = { sandboxDigest: 'sha256:' + 'a'.repeat(64), egressDigest: 'sha256:' + 'b'.repeat(64), finchB1: {
    toolDigest: FINCH_TOOL_DIGEST, behaviorContract: fixture('behavior-contract.json'), testVectors: fixture('test-vectors.json'),
  } }
  const overlay = fundedFinchOverlay(bundleDir, config)
  const inputs = { runtimeDir, dshHome, profileDir, bundleDir, archive, overlays: [Buffer.from(overlay)],
    profile: 'sophia-runtime', toolchain: { node: process.version, platform: 'linux', arch: 'x64' } }
  const recorded = fundedFinchClosure(inputs, config)
  assert.match(recorded, /^[a-f0-9]{64}$/)
  assert.throws(() => assertConfigOnlyPatch(inputs.overlays[0]), /patch_unsupported/)
  assert.throws(() => fundedFinchClosure({ ...inputs, overlays: [Buffer.from(overlay + '\n')] }, config), /exact isolated/)
  assert.throws(() => fundedFinchClosure({ ...inputs, toolchain: { ...inputs.toolchain, arch: 'arm64' } }, config), /exact isolated/)
  const altered = { ...config, finchB1: { ...config.finchB1, behaviorContract: 'altered' } }
  assert.throws(() => fundedFinchClosure(inputs, altered), /exact isolated/)
  const pilot = { ...config, model: 'gpt-6.2-sol' }
  const pilotOverlay = fundedFinchOverlay(bundleDir, pilot)
  assert.equal(JSON.parse(pilotOverlay)[1].insert[0].config.model, 'gpt-6.2-sol')
  assert.notEqual(fundedFinchClosure({ ...inputs, overlays: [Buffer.from(pilotOverlay)] }, pilot), recorded)
  assert.throws(() => fundedFinchClosure(inputs, pilot), /exact isolated/)
  assert.throws(() => fundedFinchOverlay(bundleDir, { ...config, model: 'gpt-6.1-sol' }), /model selection/)
  const { finchB1, ...digests } = config
  const { overlays: _overlays, ...identity } = inputs
  let staged
  const settings = { finchB1, identity, composition: { fundedFinchClosure, fundedFinchOverlay },
    async prepare(patch) {
      staged = patch(digests)
      return { ...digests, selected: staged }
    },
  }
  assert.deepEqual(await measureFundedFinchModel(settings), { ...digests, model: 'gpt-6.1-sol', executorDigest: recorded })
  assert.equal(staged, overlay, 'the incumbent overlay must be byte-identical')
  assert.equal((await measureFundedFinchModel({ ...settings, approvedModel: 'gpt-6.1-sol' })).executorDigest, recorded)
  assert.equal(staged, overlay)
  const expectedPilot = fundedFinchClosure({ ...inputs, overlays: [Buffer.from(pilotOverlay)] }, pilot)
  assert.deepEqual(await measureFundedFinchModel({ ...settings, approvedModel: 'gpt-6.2-sol' }),
    { ...digests, model: 'gpt-6.2-sol', executorDigest: expectedPilot })
  assert.equal(staged, pilotOverlay)
  await assert.rejects(measureFundedFinchModel({ ...settings, approvedModel: 'gpt-6.2-sol',
    prepare: () => ({ ...digests, selected: overlay }) }), /exact isolated/)
  for (const approvedModel of [null, '', 'gpt-6-luna']) {
    await assert.rejects(measureFundedFinchModel({ ...settings, approvedModel, prepare: assert.fail }), /launch unavailable/)
  }
  writeFileSync(entry, 'changed fixture entry')
  assert.notEqual(fundedFinchClosure(inputs, config), recorded)
})

test('funded relay keeps the registration token private and fences dispatch before enrollment and after Stop', {
  timeout: 5000,
}, async (t) => {
  const projectId = randomUUID()
  const actorId = randomUUID()
  const conversationId = randomUUID()
  const resourceId = randomUUID()
  const attemptId = randomUUID()
  const bridgeId = randomUUID()
  const realToken = token()
  const runtimeCapability = token()
  const senderCapability = token()
  const authorization = 'Bearer synthetic-signed-owner'
  const scope = { projectId, actorId, conversationId, nativeResourceId: resourceId,
    runtimeUnitId: 'runtime', bundle: '@sophia/dsh-bundle@0.1.0', dshVersion: '0.2.0-rc.2', roles: [] }
  const binding = { projectId, resourceId, attemptId, runtimeUnitId: scope.runtimeUnitId, authorityEpoch: 1 }
  let command = { commandId: randomUUID(), kind: 'create', binding, payload: { role: 'sophia-native-interactive-v1' } }
  let enrollments = 0
  let signedRequests = 0
  let forwarded = 0
  const api = createServer((req, res) => {
    req.resume()
    const runtime = req.url.startsWith('/v1/runtime/')
    const expected = runtime ? `Bearer ${realToken}` : authorization
    if (req.headers.authorization !== expected) return res.writeHead(403).end()
    if (runtime) forwarded++
    else signedRequests++
    if (req.url === `/api/v1/projects/${projectId}/creative-flow-pilot`) {
      res.end(JSON.stringify({ projectId, actorId, conversationId }))
    } else if (req.url === '/v1/runtime/hello') {
      res.end(JSON.stringify({ projectId, leaseId: randomUUID(), cursor: 0, bindings: [] }))
    } else if (req.url === '/v1/runtime/ready') res.writeHead(204).end()
    else if (req.url.startsWith('/v1/runtime/commands')) res.end(JSON.stringify({ commands: [{ command }] }))
    else res.writeHead(404).end()
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  t.after(() => { api.close(); api.closeAllConnections() })
  const scratch = mkdtempSync(join(tmpdir(), 'finch-relay-'))
  const socketPath = join(scratch, 'relay.sock')
  const origin = 'http://127.0.0.1:12345'
  const relay = createFundedFinchAuthoringRelay({ scope, runtimeToken: realToken, runtimeCapability, senderCapability,
    authorization, origin, api: `http://127.0.0.1:${api.address().port}`, stop: new AbortController().signal,
    waitForProcess: async () => undefined, startState: () => ({ scopeDigest: 'sha256:' + 'a'.repeat(64) }),
    verifyAttempt: async () => null, openAttempt: async () => { enrollments++; return null },
  })
  const unix = createServer(relay.handle)
  unix.listen(socketPath)
  await once(unix, 'listening')
  t.after(async () => { await new Promise((resolve) => unix.close(resolve)); rmdirSync(scratch) })

  function call(path, cap, body) {
    return new Promise((resolve, reject) => {
      const req = request({ socketPath, path, method: body === undefined ? 'GET' : 'POST', headers: {
        host: new URL(origin).host, authorization: `Bearer ${cap}`, 'x-sophia-runtime-unit': scope.runtimeUnitId,
        'x-sophia-bridge-instance': bridgeId, 'x-sophia-bridge-protocol': '1',
      } }, (res) => { res.resume(); res.once('end', () => resolve(res.statusCode)) })
      req.once('error', reject)
      req.end(body === undefined ? undefined : JSON.stringify(body))
    })
  }

  const privatePath = '/v1/finch-private/dispatch'
  const claimed = { attemptId, bridgeInstanceId: bridgeId, tokenSha256: digest(runtimeCapability), requestSha256: 'b'.repeat(64) }
  assert.equal(await call(privatePath, senderCapability, claimed), 403)
  assert.equal(await call('/v1/runtime/hello', runtimeCapability, {
    protocolVersion: 1, bundle: scope.bundle, dshVersion: scope.dshVersion, roles: scope.roles,
  }), 200)
  assert.equal(await call('/v1/runtime/ready', runtimeCapability, { state: 'ready', unrecovered: [] }), 204)
  assert.equal(relay.readinessEvidence().bridgeInstanceId, bridgeId)
  assert.equal(await call('/v1/runtime/commands?waitMs=1', runtimeCapability), 200)
  assert.equal(await call(privatePath, runtimeCapability, claimed), 403)
  assert.equal(await call(privatePath, senderCapability, { ...claimed, tokenSha256: digest(realToken) }), 403)
  assert.equal(await call(privatePath, senderCapability, claimed), 403)
  assert.equal(await call(privatePath, senderCapability, claimed), 403)
  assert.equal(enrollments, 1)
  command = { commandId: randomUUID(), kind: 'stop', binding }
  assert.equal(await call('/v1/runtime/commands?waitMs=1', runtimeCapability), 200)
  assert.equal(await call(privatePath, senderCapability, claimed), 403)
  assert.equal(enrollments, 1)
  assert.equal(forwarded, 4)
  assert.equal(signedRequests, 3)
})
