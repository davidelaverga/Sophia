import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { loadRuntimeUnit, RUNTIME_DIR } from '../../../scripts/lib/common.mjs'
import { homeLayout } from '../../../scripts/lib/profile.mjs'
import { stageRecordedProfile } from '../../../tests/support/recorded-profile.mjs'
import { admitResearch, researchFixture } from './creative-flow-research-fixture.ts'
import { launchPrivateResearchRuntime, measurePrivateResearchRuntime } from './creative-flow-research-run.ts'

const unit = loadRuntimeUnit()
const artifacts = existsSync(join(RUNTIME_DIR, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'))

// The ordinary installed sender is used through the claim, vault and final send checks.
// The provider boundary records invocation and fails locally if it is ever reached.
const bootstrap = String.raw`
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import https from 'node:https'
import { setTimeout as pause } from 'node:timers/promises'
import pg from ${JSON.stringify(import.meta.resolve('pg'))}

const json = (file) => JSON.parse(readFileSync(file, 'utf8'))
export function openPrivateResearchRuntime(launch, stop) {
  const { service, policy, paths, privateSenderUrl, scopedApiUrl } = json(new URL('./fixture.json', import.meta.url))
  const privateSender = new pg.Pool({ connectionString: privateSenderUrl, max: 1 })
  const scopedApi = new pg.Pool({ connectionString: scopedApiUrl, max: 1 })
  const record = (value) => appendFileSync(paths.trace, value + '\n')
  const originalRequest = https.request
  https.request = () => {
    record('provider-invoked')
    throw new Error('Unqualified fictional provider send')
  }
  return {
    service,
    policy,
    operation: () => existsSync(paths.selected) ? json(paths.selected) : undefined,
    openSender: () => ({
      privateSender,
      scopedApi,
      promotionalCutoff: '2027-01-09T23:00:00Z',
      lease: { id: paths.lease, runtimeUnitId: paths.unit, expiresAt: launch.expiresAt, stop,
        vaultSource: 'fictional-finch-vault', policy: { ...policy, ...json(paths.approved) } },
      vault: {
        name: 'fictional-finch-vault',
        async read(locator, signal) {
          record('vault-after-claim')
          try {
            while (!existsSync(paths.released)) await pause(15, undefined, { signal })
            signal.throwIfAborted()
            return { ...locator, sourceName: 'fictional-finch-vault', credential: 'fictional-finch-fixture-token' }
          } catch (error) {
            if (signal.aborted) record('vault-cancelled')
            throw error
          }
        },
      },
    }),
    close: () => {
      https.request = originalRequest
      return Promise.allSettled([privateSender.end(), scopedApi.end()])
    },
  }
}
`

/** @param {import('node:http').IncomingHttpHeaders} incoming */
function forwardedHeaders(incoming) {
  const headers = new Headers()
  for (const [key, value] of Object.entries(incoming)) {
    if (typeof value === 'string' && key !== 'host' && key !== 'connection') headers.set(key, value)
  }
  return headers
}

/** @param {string} base @param {() => boolean} shouldLose */
async function dropOnePoll(base, shouldLose) {
  /** @type {(() => void) | undefined} */
  let markLost
  const lost = new Promise((resolve) => {
    markLost = resolve
  })
  let dropped = false
  const proxy = createServer((incoming, reply) => {
    const forward = async () => {
      const path = incoming.url ?? '/'
      const chunks = []
      for await (const chunk of incoming) chunks.push(/** @type {Buffer} */ (chunk))
      const response = await fetch(new URL(path, base), {
        method: incoming.method,
        headers: forwardedHeaders(incoming.headers),
        ...(chunks.length && { body: Buffer.concat(chunks) }),
        redirect: 'error',
      })
      const bytes = Buffer.from(await response.arrayBuffer())
      if (!dropped && path.startsWith('/v1/runtime/commands?') && response.ok && shouldLose()) {
        dropped = true
        reply.writeHead(200, { 'content-type': 'application/json', 'content-length': bytes.length })
        reply.write(bytes.subarray(0, 1), () => {
          reply.destroy()
          markLost?.()
        })
        return
      }
      const contentType = response.headers.get('content-type')
      reply.writeHead(response.status, contentType ? { 'content-type': contentType } : undefined).end(bytes)
    }
    void forward().catch(() => reply.destroy())
  })
  proxy.listen(0, '127.0.0.1')
  await once(proxy, 'listening')
  const address = proxy.address()
  assert.ok(address && typeof address !== 'string')
  return {
    baseUrl: 'http://127.0.0.1:' + address.port,
    lost,
    async close() {
      proxy.closeAllConnections()
      await new Promise((resolve) => proxy.close(resolve))
    },
  }
}

/** @template T @param {() => Promise<T> | T} read @param {string} message */
async function until(read, message) {
  for (let count = 0; count < 500; count++) {
    const value = await read()
    if (value) return value
    await pause(25)
  }
  throw new Error(message)
}

test(
  'a lost poll cancels the vault wait and retires the exact Research generation without a send',
  {
    timeout: 65_000,
    skip: artifacts ? false : 'Verified installed runtime artifact required',
  },
  async (t) => {
    const root = mkdtempSync(join(realpathSync(tmpdir()), 'sophia-research-lostpoll-'))
    const paths = {
      lease: randomUUID(),
      unit: unit.id,
      trace: join(root, 'trace'),
      approved: join(root, 'approved.json'),
      selected: join(root, 'selected.json'),
      released: join(root, 'released'),
    }
    /** @type {ReturnType<typeof launchPrivateResearchRuntime> | undefined} */
    let runtime
    /** @type {Awaited<ReturnType<typeof dropOnePoll>> | undefined} */
    let proxy
    try {
      stageRecordedProfile(unit, homeLayout(root), { fixturePeerLinks: true })
      const bootstrapPath = join(root, 'bootstrap.mjs')
      writeFileSync(bootstrapPath, bootstrap, { mode: 0o600 })
      const { executorDigest } = measurePrivateResearchRuntime(root, bootstrapPath)
      const world = await researchFixture(t, {
        installed: true,
        runtimeUnitId: unit.id,
        limits: { executorDigest, model: 'finch-fixture-snapshot', timeoutMs: 20_000 },
      })
      proxy = await dropOnePoll(await world.listen(), () => existsSync(paths.trace))
      writeFileSync(
        join(root, 'fixture.json'),
        JSON.stringify({
          service: { baseUrl: proxy.baseUrl, token: world.token },
          policy: { ...world.policy, nativeResourceId: world.nativeResourceId },
          scopedApiUrl: world.scopedApiUrl,
          privateSenderUrl: world.privateSenderUrl,
          paths,
        }),
        { mode: 0o600 },
      )
      runtime = launchPrivateResearchRuntime({
        root,
        bootstrapPath,
        expiresAt: new Date(Date.now() + 55_000).toISOString(),
        expectedDigest: executorDigest,
      })
      async function readiness() {
        const { rows } = await world.owner.query(
          `SELECT ready_state, lease_id, bridge_instance_id, sophia.runtime_unavailable(r) AS unavailable,
           seen_at >= now() - interval '90 seconds' AS fresh FROM sophia.runtime_instances r WHERE id=$1`,
          [world.runtimeId],
        )
        assert.equal(rows.length, 1)
        return /** @type {{ ready_state: string, lease_id: string, bridge_instance_id: string, unavailable: string | null, fresh: boolean }} */ (
          rows[0]
        )
      }
      const initial = await until(async () => {
        const state = await readiness()
        return state.ready_state === 'ready' && state
      }, 'The installed runtime did not become ready')
      writeFileSync(paths.approved, JSON.stringify(await world.qualify()), { mode: 0o600 })
      const operation = await admitResearch(world, true, (selected) => {
        writeFileSync(paths.selected, JSON.stringify({ ...selected, maxCalls: 1 }), { mode: 0o600 })
      })
      await Promise.race([
        proxy.lost,
        pause(12_000, undefined, { ref: false }).then(() =>
          assert.fail('No poll reached the drop point during vault lookup'),
        ),
      ])
      // Let the held lookup complete if shutdown failed to cancel it. A provider call here would be a regression.
      await pause(250)
      writeFileSync(paths.released, 'release fixture lookup', { mode: 0o600 })
      const trace = await until(() => {
        const text = readFileSync(paths.trace, 'utf8')
        return /vault-cancelled|provider-invoked/.test(text) && text
      }, 'Neither cancellation nor a provider call was observed after losing the poll')
      assert.doesNotMatch(trace, /provider-invoked/)
      assert.equal(trace, 'vault-after-claim\nvault-cancelled\n')
      const retirement = await Promise.race([
        runtime.retirement,
        pause(10_000, undefined, { ref: false }).then(() =>
          assert.fail('The terminal poll did not shut down the runtime'),
        ),
      ])
      assert.equal(retirement, 'retired')
      const after = await readiness()
      assert.equal(after.lease_id, initial.lease_id)
      assert.equal(after.bridge_instance_id, initial.bridge_instance_id)
      assert.equal(after.ready_state, 'not_ready')
      assert.equal(after.fresh, true)
      assert.match(after.unavailable ?? '', /report ready/)
      const { rows } = await world.owner.query(
        `SELECT r.state, r.reserved_usd::text, r.settled_usd::text, r.provider_request_id, s.metered_response
       FROM sophia.creative_flow_research_sends s
       JOIN sophia.research_reservations r ON (r.project_id,r.id)=(s.project_id,s.reservation_id)
       WHERE s.project_id=$1 AND s.task_id=$2`,
        [world.policy.projectId, operation.taskId],
      )
      assert.deepEqual(rows, [
        {
          state: 'reserved',
          reserved_usd: '0.042880',
          settled_usd: null,
          provider_request_id: null,
          metered_response: null,
        },
      ])
      t.diagnostic('One committed claim and its reserved exposure were retained. No provider send occurred.')
    } finally {
      await runtime?.stop('SIGKILL')
      await proxy?.close()
      rmSync(root, { force: true, recursive: true })
    }
  },
)
