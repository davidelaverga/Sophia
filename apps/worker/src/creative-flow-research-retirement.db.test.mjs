import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import { loadRuntimeUnit, RUNTIME_DIR } from '../../../scripts/lib/common.mjs'
import { homeLayout } from '../../../scripts/lib/profile.mjs'
import { stageRecordedProfile } from '../../../tests/support/recorded-profile.mjs'
import { researchFixture } from './creative-flow-research-fixture.ts'
import { launchPrivateResearchRuntime, measurePrivateResearchRuntime } from './creative-flow-research-run.ts'

const unit = loadRuntimeUnit()
const artifacts = existsSync(join(RUNTIME_DIR, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js'))

test(
  'operator exit immediately withdraws only its active Research runtime generation',
  {
    timeout: 65_000,
    skip: artifacts ? false : 'Verified installed runtime artifact required',
  },
  async (t) => {
    const root = mkdtempSync(join(realpathSync(tmpdir()), 'sophia-research-retirement-'))
    /** @type {Set<ReturnType<typeof launchPrivateResearchRuntime>>} */
    const active = new Set()
    t.after(async () => {
      await Promise.all([...active].map((runtime) => runtime.stop('SIGKILL')))
      rmSync(root, { force: true, recursive: true })
    })
    stageRecordedProfile(unit, homeLayout(root), { fixturePeerLinks: true })
    const bootstrapPath = join(root, 'bootstrap.mjs')
    writeFileSync(
      bootstrapPath,
      `
import { readFileSync } from 'node:fs'
export function openPrivateResearchRuntime() {
  const { service, policy } = JSON.parse(readFileSync(new URL('./service.json', import.meta.url), 'utf8'))
  return {
    service,
    policy,
    operation: () => undefined,
    openSender() { throw new Error('The readiness fixture never admits a model turn') },
    close() {},
  }
}
`,
      { mode: 0o600 },
    )
    const { executorDigest } = measurePrivateResearchRuntime(root, bootstrapPath)
    const world = await researchFixture(t, { installed: true, runtimeUnitId: unit.id, limits: { executorDigest } })
    const baseUrl = await world.listen()
    writeFileSync(
      join(root, 'service.json'),
      JSON.stringify({
        service: { baseUrl, token: world.token },
        policy: world.policy,
      }),
      { mode: 0o600 },
    )

    async function readiness() {
      const { rows } = await world.owner.query(
        `SELECT ready_state, ready_reason, bridge_instance_id, lease_id, sophia.runtime_unavailable(r) AS unavailable,
              seen_at >= now() - interval '90 seconds' AS fresh
         FROM sophia.runtime_instances r WHERE id=$1`,
        [world.runtimeId],
      )
      assert.equal(rows.length, 1)
      return /** @type {{ ready_state: string, ready_reason: string, bridge_instance_id: string, lease_id: string, unavailable: string | null, fresh: boolean }} */ (
        rows[0]
      )
    }

    async function start() {
      const runtime = launchPrivateResearchRuntime({
        root,
        bootstrapPath,
        expiresAt: new Date(Date.now() + 40_000).toISOString(),
        expectedDigest: executorDigest,
      })
      active.add(runtime)
      for (let retries = 0; retries < 120; retries++) {
        const current = await readiness()
        if (current.ready_state === 'ready') {
          assert.equal(current.unavailable, null)
          return { runtime, generation: current.lease_id }
        }
        await pause(100)
      }
      throw new Error('Installed Research launcher never reported ready')
    }

    async function expectRetired(signal) {
      const { runtime, generation } = await start()
      await runtime.stop(signal)
      active.delete(runtime)
      const current = await readiness()
      assert.equal(current.lease_id, generation)
      assert.equal(current.fresh, true, 'the 90-second seen-at cutoff has not elapsed')
      assert.equal(current.ready_state, 'not_ready')
      assert.equal(current.ready_reason, 'Private Research runtime closed')
      assert.match(current.unavailable, /report ready/)
    }

    await expectRetired('SIGTERM')
    await expectRetired('SIGKILL')

    const obsolete = await start()
    const hello = await world.runtime('hello', { bundle: 'fixture', protocolVersion: 1, dshVersion: 'fixture' })
    assert.equal(hello.statusCode, 200)
    const ready = await world.runtime('ready', { state: 'ready', reason: null, unrecovered: [] })
    assert.equal(ready.statusCode, 204)
    await obsolete.runtime.stop()
    active.delete(obsolete.runtime)
    const replacement = await readiness()
    assert.notEqual(replacement.lease_id, obsolete.generation)
    assert.equal(replacement.bridge_instance_id, world.bridge)
    assert.equal(replacement.ready_state, 'ready')
    assert.equal(replacement.unavailable, null)
  },
)
