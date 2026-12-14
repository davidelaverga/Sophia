import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { loadRuntimeUnit, RUNTIME_DIR } from '../../../scripts/lib/common.mjs'
import { verifyProfile } from '../../../scripts/lib/gate.mjs'
import { homeLayout } from '../../../scripts/lib/profile.mjs'
import { launchRuntime } from '../../../scripts/lib/runtime.mjs'
import { stageRecordedProfile } from '../../../tests/support/recorded-profile.mjs'
import { admitResearch, researchFixture } from './creative-flow-research-fixture.ts'

const unit = loadRuntimeUnit()
const role = 'sophia-research-md-v1'
const route = 'creative-flow-research-model-v1'
const composition = new URL('./creative-flow-research-private.ts', import.meta.url)
const pgEntry = pathToFileURL(fileURLToPath(import.meta.resolve('pg')))
const artifacts = existsSync(join(RUNTIME_DIR, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'))

/** Synthetic bootstrap only. Its database urls are disposable fixture logins, never operator or provider material. */
function fixturePlugin(bundle, dshVersion) {
  return String.raw`
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { setTimeout as pause } from 'node:timers/promises'
import pg from ${JSON.stringify(pgEntry.href)}
import { ControlBridge, FundedResearchSender, inject } from ${JSON.stringify(pathToFileURL(join(bundle, 'dist/index.js')).href)}
import { composePrivateResearchSender } from ${JSON.stringify(composition.href)}
export { inject }

export function apply(ctx, { bootstrap }) {
  const { lease, unitId, service, trace, proceed, approval, journalDir, workspace, privateSenderUrl, scopedApiUrl } =
    JSON.parse(readFileSync(bootstrap, 'utf8'))
  const privateSender = new pg.Pool({ connectionString: privateSenderUrl, max: 1 })
  const scopedApi = new pg.Pool({ connectionString: scopedApiUrl, max: 1 })
  const end = new AbortController()
  const record = (phase) => appendFileSync(trace, phase + '\n')
  // Hello establishes the actual native lease. This fixture reads the SQL-issued digest on first prepare,
  // after signed readiness and before the parent dispatches work.
  let composed
  const getSender = () => composed ??= composePrivateResearchSender({
    lease: {
      ...lease, stop: end.signal,
      policy: { ...lease.policy, ...JSON.parse(readFileSync(approval, 'utf8')) },
    },
    privateSender, scopedApi,
    vault: {
      name: lease.vaultSource,
      async read(locator, signal) {
        record('vault-after-claim')
        while (!existsSync(proceed)) await pause(20, undefined, { signal })
        const { runtimeUnitId, expiresAt, ...pin } = locator
        assert.equal(runtimeUnitId, unitId)
        assert.equal(expiresAt, lease.expiresAt)
        return { ...pin, sourceName: lease.vaultSource, credential: 'fictional-finch-fixture-token' }
      },
    },
    async transport(url, init) {
      const bytes = Buffer.from(init.body, 'utf8')
      record('provider:' + createHash('sha256').update(bytes).digest('hex') + ':' + bytes.length)
      assert.equal(url, 'https://api.openai.com/v1/responses')
      assert.equal(init.redirect, 'error')
      assert.equal(new Headers(init.headers).get('authorization'), 'Bearer fictional-finch-fixture-token')
      const body = JSON.parse(init.body)
      assert.equal(body.model, lease.policy.model)
      assert.equal(body.service_tier, 'default')
      assert.equal(body.max_output_tokens, 64)
      assert.equal(body.tools.length, 4)
      return Response.json({
        id: 'resp_cf_fictional_research', model: body.model, status: 'completed', service_tier: 'default',
        output: [{
          type: 'function_call', status: 'completed', call_id: 'cf_fictional_blocker',
          name: 'research_report_blocker', arguments: JSON.stringify({
            reason: 'One-shot fictional fixture ends here.', remainingWork: 'Retain the cited question.',
          }),
        }],
        usage: { input_tokens: 321, output_tokens: 22, total_tokens: 343,
          input_tokens_details: { cached_tokens: 0, cache_write_tokens: 321 } },
      })
    },
  }, (policy, access) => new FundedResearchSender(policy, access))
  const fundedResearch = {
    policy: lease.policy,
    prepare: (...args) => getSender().prepare(...args),
    send: (...args) => getSender().send(...args),
  }
  const bridge = new ControlBridge(ctx, {
    protocolVersion: 1, bundle: '@sophia/dsh-bundle@0.1.0', dshVersion: ${JSON.stringify(dshVersion)},
    runtimeUnitId: unitId, service, journalDir, workspace, pollWaitMs: 100,
    settleTimeoutMs: 5000, routes: {}, roleRoutes: {}, research: null, fundedResearch,
    log: (message) => process.stderr.write(message + '\n'),
  })
  ctx.effect(() => {
    const stop = bridge.start()
    return () => {
      end.abort()
      void Promise.resolve(stop()).finally(() => Promise.allSettled([privateSender.end(), scopedApi.end()]))
    }
  })
}
`
}

/**
 * @template T
 * @param {() => Promise<T | false>} read
 * @param {string} description
 */
async function until(read, description, timeoutMs = 14_000) {
  const deadline = performance.now() + timeoutMs
  while (performance.now() < deadline) {
    const result = await read()
    if (result) return result
    await pause(30)
  }
  throw new Error(description)
}

async function installedFixture(t, root, drift = '') {
  const world = await researchFixture(t, {
    installed: true,
    runtimeUnitId: unit.id,
    limits: {
      model: 'finch-fixture-snapshot',
      timeoutMs: 15_000,
    },
  })
  const layout = homeLayout(root)
  const bundle = stageRecordedProfile(unit, layout, { fixturePeerLinks: true })
  const gate = verifyProfile({ unit, runtimeDir: RUNTIME_DIR, ...layout })
  assert.equal(gate.ok, true, JSON.stringify(gate.checks.filter(({ ok }) => !ok)))
  const modulePath = join(root, 'funded-research-fixture.mjs')
  const bootstrap = join(root, 'funded-research-fixture.json')
  const trace = join(root, 'fixture-trace.txt')
  const proceed = join(root, 'vault-reviewed')
  const approval = join(root, 'meter-policy.sha256')
  const url = await world.listen()
  writeFileSync(modulePath, fixturePlugin(bundle, unit.dsh.package_version), { mode: 0o600 })
  writeFileSync(
    bootstrap,
    JSON.stringify({
      unitId: unit.id,
      service: { baseUrl: url, token: world.token },
      trace,
      proceed,
      approval,
      journalDir: join(layout.dshHome, 'funded-fin-fixture-journal'),
      workspace: layout.cwd,
      privateSenderUrl: world.privateSenderUrl,
      scopedApiUrl: world.scopedApiUrl,
      lease: {
        id: randomUUID(),
        runtimeUnitId: unit.id,
        expiresAt: new Date(Date.now() + 55_000).toISOString(),
        vaultSource: 'fictional-finch-vault',
        policy: {
          ...world.policy,
          ...(drift === 'model' && { model: 'finch-unapproved-snapshot' }),
          ...(drift === 'rates' && { prices: { ...world.policy.prices, input: 1 } }),
          nativeResourceId: world.nativeResourceId,
        },
      },
    }),
    { mode: 0o600 },
  )
  const runtime = launchRuntime({
    unit,
    runtimeDir: RUNTIME_DIR,
    layout,
    overlays: [
      JSON.stringify([
        { id: 'sophia-control-bridge', disabled: true },
        {
          insert: [
            {
              id: 'funded-research-fixture',
              name: pathToFileURL(modulePath).href,
              config: { bootstrap },
            },
          ],
        },
      ]),
    ],
  })
  return { world, runtime, trace, proceed, approval }
}

/** @param {Awaited<ReturnType<typeof researchFixture>>} world */
async function awaitReady({ owner, runtimeId }) {
  await until(async () => {
    const { rows } = await owner.query('SELECT roles,ready_state FROM sophia.runtime_instances WHERE id=$1', [
      runtimeId,
    ])
    const ready = /** @type {{ ready_state: string, roles: { id: string, route: string }[] } | undefined} */ (rows[0])
    if (ready?.ready_state !== 'ready') return false
    assert.deepEqual(
      ready.roles.map(({ id, route: selected }) => [id, selected]),
      [[role, route]],
    )
    return true
  }, 'Installed isolated Research did not become ready')
}

/**
 * @param {Awaited<ReturnType<typeof researchFixture>>} world
 * @param {Awaited<ReturnType<typeof admitResearch>>} attempt
 */
async function readMeter(world, attempt) {
  const { rows } = await world.owner.query(
    `SELECT r.id,r.state,r.reserved_usd::text,r.settled_usd::text,r.usage,r.provider_request_id,
       (SELECT row_to_json(s) FROM sophia.creative_flow_research_sends s
        WHERE (s.project_id,s.reservation_id)=(t.project_id,r.id)) AS metering,
       (SELECT count(*)::int FROM sophia.creative_flow_research_sends s
        WHERE (s.project_id,s.task_id)=(t.project_id,t.job_id)) AS claims,
       (SELECT count(*)::int FROM sophia.runtime_receipts rr
        JOIN sophia.runtime_commands cmd ON (cmd.project_id,cmd.id)=(rr.project_id,rr.runtime_command_id)
        WHERE (cmd.project_id,cmd.attempt_id,rr.stage)=(t.project_id,$2,'delivered')) AS delivered,
       EXISTS(SELECT 1 FROM sophia.native_observations n
        JOIN sophia.execution_bindings b ON (b.project_id,b.id)=(n.project_id,n.binding_id)
        WHERE (b.project_id,b.attempt_id,n.type)=(t.project_id,$2,'turn/end')) AS ended
     FROM sophia.research_tasks t
     LEFT JOIN sophia.research_reservations r ON (r.project_id,r.allowance_id)=(t.project_id,t.allowance_id)
     WHERE (t.project_id,t.job_id)=($1,$3)`,
    [world.policy.projectId, attempt.attemptId, attempt.taskId],
  )
  return /** @type {{id: string, state: string, reserved_usd: string, settled_usd: string | null, provider_request_id: string | null, metering: { policy_sha256: string, request_sha256: string, request_bytes: number, input_cap: number, output_cap: number, metered_response: object | null }, usage: { model: string, outputTokens: number }, claims: number, delivered: number, ended: boolean}[]} */ (
    rows
  )
}

for (const revokedScope of [null, 'stage', 'tariff']) {
  const label = revokedScope
    ? `denies an installed send when the ${revokedScope} is revoked during vault lookup`
    : 'settles one installed funded Research send through the signed database'
  test(
    label,
    { timeout: 65_000, skip: artifacts ? false : 'Verified installed runtime artifact required' },
    async (t) => {
      const revoke = revokedScope !== null
      const root = mkdtempSync(join(tmpdir(), 'sophia-research-signed-installed-'))
      let fixture
      try {
        fixture = await installedFixture(t, root)
        const { world, trace, proceed, approval } = fixture
        await awaitReady(world)
        const enrollment = await world.qualify()
        const { policySha256 } = enrollment
        writeFileSync(approval, JSON.stringify(enrollment), { mode: 0o600 })
        const attempt = await admitResearch(world, true)
        const duringVault = await until(async () => {
          if (!existsSync(trace)) return false
          const rows = await readMeter(world, attempt)
          return rows[0]?.claims === 1 && rows
        }, 'Installed sender did not reach the vault with a committed claim')
        assert.equal(duringVault.length, 1)
        assert.equal(duringVault[0].delivered, 1)
        assert.equal(duringVault[0].state, 'reserved')
        assert.equal(duringVault[0].reserved_usd, '0.042880')
        assert.equal(duringVault[0].metering.policy_sha256, policySha256)
        assert.equal(duringVault[0].metering.input_cap, 16_896)
        assert.equal(duringVault[0].metering.output_cap, 64)
        assert.equal(duringVault[0].metering.metered_response, null)
        assert.equal(readFileSync(trace, 'utf8'), 'vault-after-claim\n')
        if (revokedScope === 'stage') {
          const revoked = await world.owner.query(
            "UPDATE sophia.creative_flow_live_stage_grants SET revoked_at=clock_timestamp() WHERE resource_id=$1 AND stage='research'",
            [world.policy.resourceId],
          )
          assert.equal(revoked.rowCount, 1)
        }
        if (revokedScope === 'tariff') {
          const revoked = await world.owner.query(
            'UPDATE sophia.creative_flow_research_meter_policies SET revoked_at=clock_timestamp() WHERE policy_sha256=$1',
            [policySha256],
          )
          assert.equal(revoked.rowCount, 1)
        }
        writeFileSync(proceed, 'continue synthetic vault response', { mode: 0o600 })
        const expected = revoke ? 'uncertain' : 'settled'
        const [receipt] = await until(async () => {
          const rows = await readMeter(world, attempt)
          return rows[0]?.state === expected && rows
        }, 'Signed canonical settlement did not reach PostgreSQL')
        assert.equal(receipt.id, duringVault[0].id)
        assert.equal(receipt.settled_usd, revoke ? null : '0.001023')
        assert.equal(receipt.claims, 1)
        if (!revoke) {
          assert.equal(receipt.provider_request_id, 'resp_cf_fictional_research')
          assert.deepEqual(receipt.metering.metered_response, {
            policySha256,
            requestSha256: receipt.metering.request_sha256,
            responseId: 'resp_cf_fictional_research',
            model: world.policy.model,
            serviceTier: 'default',
            inputTokens: 321,
            cachedTokens: 0,
            cacheWriteTokens: 321,
            outputTokens: 22,
            totalTokens: 343,
          })
          assert.equal(receipt.usage.model, world.policy.model)
          assert.equal(receipt.usage.outputTokens, 22)
          await until(async () => (await readMeter(world, attempt))[0]?.ended, 'Signed turn/end was absent')
        }
        const replay = await attempt.replay()
        assert.equal(replay.statusCode, revokedScope === 'stage' ? 503 : 202, replay.body)
        if (!revoke) {
          const body = /** @type {{ task: { taskId: string }} } */ (JSON.parse(replay.body))
          assert.equal(body.task.taskId, attempt.taskId)
        }
        assert.deepEqual(
          (await readMeter(world, attempt)).map((row) => [row.id, row.claims]),
          [[receipt.id, 1]],
        )
        const transportEntry = `provider:${receipt.metering.request_sha256}:${receipt.metering.request_bytes}\n`
        assert.equal(readFileSync(trace, 'utf8'), 'vault-after-claim\n' + (revoke ? '' : transportEntry))
        t.diagnostic(
          JSON.stringify({
            projectId: world.policy.projectId,
            taskId: attempt.taskId,
            reservationId: receipt.id,
            claims: receipt.claims,
            revokedScope,
            providerCalls: revoke ? 0 : 1,
            state: receipt.state,
            settledUsd: receipt.settled_usd,
            policySha256: receipt.metering.policy_sha256,
            requestSha256: receipt.metering.request_sha256,
            archiveSha256: unit.sophia_bundle.archive_sha256,
          }),
        )
      } finally {
        await fixture?.runtime.stop()
        rmSync(root, { force: true, recursive: true })
      }
    },
  )
}

for (const drift of ['model', 'rates']) {
  test(
    `denies changed installed ${drift} before claim or transport with the same digest and quote`,
    { timeout: 65_000, skip: artifacts ? false : 'Verified installed runtime artifact required' },
    async (t) => {
      const root = mkdtempSync(join(tmpdir(), 'sophia-research-approval-drift-'))
      let fixture
      try {
        fixture = await installedFixture(t, root, drift)
        const { world, trace, proceed, approval } = fixture
        await awaitReady(world)
        const enrollment = await world.qualify()
        writeFileSync(approval, JSON.stringify(enrollment), { mode: 0o600 })
        writeFileSync(proceed, 'allow a synthetic send to expose a failed fence', { mode: 0o600 })
        const attempt = await admitResearch(world, true)
        const [receipt] = await until(async () => {
          const rows = await readMeter(world, attempt)
          return (rows[0]?.state === 'uncertain' || rows[0]?.state === 'settled') && rows
        }, 'The installed attempt did not finish its signed settlement')
        assert.equal(receipt.delivered, 1)
        assert.equal(receipt.reserved_usd, '0.042880')
        assert.equal(receipt.state, 'uncertain')
        assert.equal(receipt.claims, 0)
        assert.equal(existsSync(trace), false)
        const replay = await attempt.replay()
        assert.equal(replay.statusCode, 202, replay.body)
        assert.deepEqual(
          (await readMeter(world, attempt)).map((row) => [row.id, row.claims]),
          [[receipt.id, 0]],
        )
        t.diagnostic(JSON.stringify({ drift, claims: receipt.claims, fakePosts: 0, quote: receipt.reserved_usd }))
      } finally {
        await fixture?.runtime.stop()
        rmSync(root, { force: true, recursive: true })
      }
    },
  )
}
