import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import fs, { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { loadRuntimeUnit } from '../../../scripts/lib/common.mjs'
import { homeLayout } from '../../../scripts/lib/profile.mjs'
import { stageRecordedProfile } from '../../../tests/support/recorded-profile.mjs'
import { dispatchOnce } from './runtime-dispatch.ts'
import { launchPrivateResearchRuntime, measurePrivateResearchRuntime } from './creative-flow-research-run.ts'
import {
  artifacts,
  installedFixture,
  awaitReady,
  readMeter,
  signedTask,
  until,
} from '../../../tests/support/creative-flow-research-installed.fixture.mjs'

const unit = loadRuntimeUnit()

test(
  'operator launch publishes and reads back one signed, source-grounded Research result',
  { timeout: 65_000, skip: artifacts ? false : 'Verified installed runtime artifact required' },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'sophia-research-operator-result-'))
    let fixture
    try {
      fixture = await installedFixture(t, root, '', true)
      const { world, trace, proceed, approval } = fixture
      await awaitReady(world, fixture.runtime)
      writeFileSync(approval, JSON.stringify(await world.qualify()), { mode: 0o600 })
      writeFileSync(proceed, 'allow the deterministic provider responses', { mode: 0o600 })
      const attempt = await fixture.admit()
      const { result, task } = await until(async () => {
        const detail = await signedTask(world, attempt.taskId)
        return detail.task.phase === 'result_ready' && detail.result && { result: detail.result, task: detail.task }
      }, 'Signed source-grounded result was not published').catch(async (/** @type {unknown} */ error) => {
        const rows = await readMeter(world, attempt)
        const detail = await signedTask(world, attempt.taskId)
        t.diagnostic(
          JSON.stringify({
            phase: detail.task.phase,
            receipts: rows.map(({ state, claims, delivered, ended }) => ({ state, claims, delivered, ended })),
            fakePosts: existsSync(trace)
              ? readFileSync(trace, 'utf8')
                  .split('\n')
                  .filter((line) => line.startsWith('provider:')).length
              : 0,
          }),
        )
        throw error
      })
      assert.ok(result.sourceId)
      assert.match(result.markdown, /The reviewed note identifies the shore team/)
      const markdown = result.outputs?.find(({ format }) => format === 'markdown')
      assert.ok(markdown && task.artifactId)
      const report = await world.read(`/api/v1/sources/${markdown.sourceId}/content`)
      assert.equal(report.statusCode, 200, report.body)
      const content = /** @type {{ text: string; sha256: string }} */ (report.json())
      assert.equal(content.sha256, markdown.sha256)
      assert.equal(createHash('sha256').update(content.text).digest('hex'), markdown.sha256)
      assert.match(content.text, /The shore team assigns first in option A/)
      const citation = /\[1\]\(([0-9a-f-]{36})\)/.exec(content.text)?.[1]
      assert.ok(citation)
      const source = await world.read(
        `/api/v1/artifacts/${task.artifactId}/versions/${markdown.artifactVersionId}/sources/${citation}/content`,
      )
      assert.equal(source.statusCode, 200, source.body)
      const evidence = /** @type {{ text: string; sourceId: string; sha256: string }} */ (source.json())
      assert.equal(evidence.sourceId, citation)
      assert.equal(createHash('sha256').update(evidence.text).digest('hex'), evidence.sha256)
      assert.match(evidence.text, /shore team assigns first in option A/i)
      const receipts = await readMeter(world, attempt)
      assert.equal(receipts.length, 5)
      assert.equal(new Set(receipts.map(({ id }) => id)).size, 5)
      assert.ok(receipts.every((row) => row.state === 'settled' && row.claims === 5 && row.delivered === 1))
      const before = readFileSync(trace, 'utf8')
      const posts = before.split('\n').filter((line) => line.startsWith('provider:'))
      assert.equal(posts.length, receipts.length)
      assert.deepEqual(
        new Set(posts),
        new Set(receipts.map(({ metering }) => `provider:${metering.request_sha256}:${metering.request_bytes}`)),
      )
      assert.equal(new Set(receipts.map(({ provider_request_id }) => provider_request_id)).size, 5)
      const replay = await attempt.replay()
      assert.equal(replay.statusCode, 202, replay.body)
      const readback = /** @type {{ task: { taskId: string } }} */ (replay.json())
      assert.equal(readback.task.taskId, attempt.taskId)
      const reloaded = (await signedTask(world, attempt.taskId)).result
      assert.ok(reloaded)
      assert.equal(reloaded.sourceId, result.sourceId)
      assert.equal(reloaded.sha256, result.sha256)
      assert.equal(reloaded.outputs?.[0]?.artifactVersionId, markdown.artifactVersionId)
      const projectId = world.policy.projectId
      const goals = await world.read(`/api/v1/projects/${projectId}/snapshot`)
      assert.equal(goals.statusCode, 200)
      const snapshot = /** @type {import('../../../packages/contracts/src/generated-types.ts').Snapshot} */ (
        goals.json()
      )
      const goal = snapshot.goals.find(({ id }) => id === task.goalId)
      assert.equal(goal?.status, 'completed')
      const generation = async () => {
        const { rows } = await world.owner.query(
          'SELECT lease_id,lease_epoch,bridge_instance_id,ready_state FROM sophia.runtime_instances WHERE id=$1',
          [world.runtimeId],
        )
        return /** @type {{ lease_id: string; lease_epoch: string; bridge_instance_id: string; ready_state: string }} */ (
          rows[0]
        )
      }
      const ready = await generation()
      assert.equal(ready.ready_state, 'ready')
      const bindingBefore = await world.owner.query('SELECT state FROM sophia.execution_bindings WHERE attempt_id=$1', [
        attempt.attemptId,
      ])
      assert.deepEqual(bindingBefore.rows, [{ state: 'running' }])
      const retire = await world.signed(`/api/v1/projects/${projectId}/commands`, {
        kind: 'retire_sessions',
        goalId: goal.id,
        expectedGoalRevision: goal.revision,
        expectedAuthorityEpoch: goal.authorityEpoch,
        bodySourceId: null,
      })
      assert.equal(retire.statusCode, 202, retire.body)
      const receipt = /** @type {import('../../../packages/contracts/src/generated-types.ts').Receipt} */ (
        retire.json()
      )
      assert.equal(receipt.stage, 'admitted')
      assert.deepEqual(
        receipt.targets?.map(({ attemptId }) => attemptId),
        [attempt.attemptId],
      )
      const dispatch = await dispatchOnce(world.worker, { workerId: 'fictional-completed-research-retirement' })
      assert.deepEqual(
        dispatch.outcomes.map((outcome) => outcome.result),
        ['enqueued'],
      )
      const cleanup = await until(async () => {
        const { rows } = await world.owner.query(
          `SELECT c.state AS command,r.answered_stage AS runtime,o.state AS outbox,b.state AS binding,g.status AS goal
            FROM sophia.commands c JOIN sophia.outbox o ON (o.project_id,o.command_id)=(c.project_id,c.id)
            JOIN sophia.execution_bindings b ON (b.project_id,b.id)=(o.project_id,o.binding_id)
            JOIN sophia.goals g ON (g.project_id,g.id)=(c.project_id,c.goal_id)
            JOIN sophia.runtime_commands r ON (r.project_id,r.outbox_id)=(o.project_id,o.id)
            WHERE c.id=$1 AND c.goal_id=$2 AND b.attempt_id=$3 AND c.kind='retire_sessions'`,
          [receipt.commandId, task.goalId, attempt.attemptId],
        )
        const state =
          /** @type {{ command: string; runtime: string; outbox: string; binding: string; goal: string } | undefined} */ (
            rows[0]
          )
        return state?.command === 'checked' && state
      }, 'The original completed Research session did not receive checked cleanup')
      assert.deepEqual(cleanup, {
        command: 'checked',
        runtime: 'checked',
        outbox: 'settled',
        binding: 'settled',
        goal: 'completed',
      })
      const runtime = fixture.runtime
      const retirement = await until(
        () => runtime.child.exitCode !== null && runtime.retirement,
        'The Research runtime did not exit after checked cleanup',
      )
      assert.equal(retirement, 'retired')
      assert.deepEqual(await generation(), { ...ready, ready_state: 'not_ready' })
      const final = await signedTask(world, attempt.taskId)
      assert.equal(final.task.phase, 'result_ready')
      assert.equal(final.result?.sha256, result.sha256)
      assert.deepEqual(
        await readMeter(world, attempt),
        receipts.map((row) => ({ ...row, ended: true })),
      )
      assert.equal(readFileSync(trace, 'utf8'), before)
      t.diagnostic(
        JSON.stringify({
          taskId: attempt.taskId,
          artifactVersionId: markdown.artifactVersionId,
          reportSha256: markdown.sha256,
          citedSourceId: citation,
          citedSha256: evidence.sha256,
          deliveries: 1,
          checkedCleanup: true,
          retirement,
          settledReservations: receipts.length,
          providerCalls: 5,
        }),
      )
    } finally {
      await fixture?.runtime.stop()
      rmSync(root, { force: true, recursive: true })
    }
  },
)

for (const failure of ['short-second', 'lost-second']) {
  test(
    `installed Research holds a ${failure} turn without replacement or resend`,
    { timeout: 65_000, skip: artifacts ? false : 'Verified installed runtime artifact required' },
    async (t) => {
      const root = mkdtempSync(join(tmpdir(), 'sophia-research-second-denial-'))
      let fixture
      try {
        fixture = await installedFixture(t, root, '', true, failure)
        const { world, trace, proceed, approval } = fixture
        await awaitReady(world, fixture.runtime)
        writeFileSync(approval, JSON.stringify(await world.qualify()), { mode: 0o600 })
        writeFileSync(proceed, 'allow the deterministic provider responses', { mode: 0o600 })
        const attempt = await fixture.admit()
        const rows = await until(async () => {
          const current = await readMeter(world, attempt)
          return current.some(({ state }) => state === 'uncertain') && current
        }, 'The second reservation was not held uncertain')
        assert.equal(rows.length, 2)
        assert.equal(rows.filter(({ state }) => state === 'settled').length, 1)
        assert.equal(rows.filter(({ state }) => state === 'uncertain').length, 1)
        assert.ok(rows.every(({ claims, delivered }) => claims === 2 && delivered === 1))
        const uncertain = rows.find(({ state }) => state === 'uncertain')
        assert.equal(uncertain?.reserved_usd, '0.052480')
        assert.equal(uncertain?.provider_request_id, null)
        const before = readFileSync(trace, 'utf8')
        const posts = before.split('\n').filter((line) => line.startsWith('provider:'))
        assert.equal(posts.length, failure === 'short-second' ? 1 : 2)
        const replay = await attempt.replay()
        assert.equal(replay.statusCode, 202, replay.body)
        assert.equal(replay.json().task.taskId, attempt.taskId)
        assert.ok(!(await signedTask(world, attempt.taskId)).result)
        assert.equal(readFileSync(trace, 'utf8'), before)
        assert.equal((await readMeter(world, attempt)).length, 2)
      } finally {
        await fixture?.runtime.stop()
        rmSync(root, { force: true, recursive: true })
      }
    },
  )
}

test(
  'changed OpenAI guard, factory, or adapter bytes invalidate the approved Research executor measurement',
  { timeout: 65_000, skip: artifacts ? false : 'Verified installed runtime artifact required' },
  (t) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'sophia-research-executor-pin-')))
    t.after(() => rmSync(root, { force: true, recursive: true }))
    stageRecordedProfile(unit, homeLayout(root), { fixturePeerLinks: true })
    const bootstrapPath = join(root, 'bootstrap.mjs')
    writeFileSync(bootstrapPath, 'export const noop = true\n', { mode: 0o600 })
    const { executorDigest } = measurePrivateResearchRuntime(root, bootstrapPath)
    const original = readFileSync
    for (const module of ['openai-http', 'openai-private', 'research-private']) {
      const changed = new URL('./creative-flow-' + module + '.ts', import.meta.url)
      const read = t.mock.method(fs, 'readFileSync', (file, options) => {
        const bytes = original(file, options)
        return file instanceof URL && file.href === changed.href
          ? Buffer.concat([Buffer.from(bytes), Buffer.from('\n')])
          : bytes
      })
      syncBuiltinESMExports()
      try {
        assert.notEqual(measurePrivateResearchRuntime(root, bootstrapPath).executorDigest, executorDigest, module)
        assert.throws(
          () =>
            launchPrivateResearchRuntime({
              root,
              bootstrapPath,
              expiresAt: new Date(Date.now() + 55_000).toISOString(),
              expectedDigest: executorDigest,
            }),
          /Private Research launch unavailable/,
        )
      } finally {
        read.mock.restore()
        syncBuiltinESMExports()
      }
    }
    assert.equal(measurePrivateResearchRuntime(root, bootstrapPath).executorDigest, executorDigest)
  },
)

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
        await awaitReady(world, fixture.runtime)
        const enrollment = await world.qualify()
        const { policySha256 } = enrollment
        writeFileSync(approval, JSON.stringify(enrollment), { mode: 0o600 })
        const attempt = await fixture.admit()
        const duringVault = await until(async () => {
          if (!existsSync(trace)) return false
          const rows = await readMeter(world, attempt)
          return rows[0]?.claims === 1 && rows
        }, 'Installed sender did not reach the vault with a committed claim')
        assert.equal(duringVault.length, 1)
        assert.equal(duringVault[0].delivered, 1)
        assert.equal(duringVault[0].state, 'reserved')
        assert.equal(duringVault[0].reserved_usd, '0.052480')
        assert.equal(duringVault[0].metering.policy_sha256, policySha256)
        assert.equal(duringVault[0].metering.input_cap, 16_896)
        assert.equal(duringVault[0].metering.output_cap, 1024)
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
        assert.equal(replay.statusCode, revoke ? 503 : 202, replay.body)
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
    `denies changed installed ${drift} before claim or transport`,
    { timeout: 65_000, skip: artifacts ? false : 'Verified installed runtime artifact required' },
    async (t) => {
      const root = mkdtempSync(join(tmpdir(), 'sophia-research-approval-drift-'))
      let fixture
      try {
        fixture = await installedFixture(t, root, drift)
        const { world, trace, proceed, approval } = fixture
        await awaitReady(world, fixture.runtime)
        const enrollment = await world.qualify()
        writeFileSync(approval, JSON.stringify(enrollment), { mode: 0o600 })
        writeFileSync(proceed, 'allow a synthetic send to expose a failed fence', { mode: 0o600 })
        const attempt = await fixture.admit()
        const [receipt] = await until(async () => {
          const rows = await readMeter(world, attempt)
          const row = rows[0]
          if (!row) return false
          return (drift === 'rates' ? row.ended : row.state === 'uncertain' || row.state === 'settled') && rows
        }, 'The installed attempt did not finish its denied turn')
        assert.equal(receipt.delivered, 1)
        // Invalid Sol rates fail during sender preparation, before the stock reservation call.
        assert.equal(receipt.reserved_usd, drift === 'rates' ? null : '0.052480')
        assert.equal(receipt.state, drift === 'rates' ? null : 'uncertain')
        assert.equal(receipt.claims, 0)
        assert.equal(existsSync(trace), false)
        const replay = await attempt.replay()
        assert.equal(replay.statusCode, drift === 'rates' ? 503 : 202, replay.body)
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
