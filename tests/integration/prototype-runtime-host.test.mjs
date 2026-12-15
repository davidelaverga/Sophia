import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { REPO_ROOT, loadRuntimeUnit } from '../../scripts/lib/common.mjs'
import { homeLayout } from '../../scripts/lib/profile.mjs'
import { recordedBridge } from '../../scripts/lib/service-overlay.mjs'
import { command, startFixtureService } from '../support/fixture-service.mjs'
import { startOwned } from '../support/owned-process.mjs'
import { stageRecordedProfile } from '../support/recorded-profile.mjs'

const unit = loadRuntimeUnit()
const host = 'scripts/runtime-host.mjs'
const b1 = 'native-interactive-v1'
const b2 = 'native-interactive-revision-v1'
const ambient = 'synthetic-ambient-key-canary'

async function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'prototype-host-'))
  const root = join(dir, 'root')
  const service = await startFixtureService({ runtimeUnitId: unit.id })
  const env = {
    PATH: process.env.PATH,
    HOME: dir,
    SOPHIA_ARTIFACTS_DIR: process.env.SOPHIA_ARTIFACTS_DIR,
    npm_config_offline: 'true',
    SOPHIA_SERVICE_URL: service.url,
    SOPHIA_RUNTIME_TOKEN: service.token,
  }
  t.after(async () => {
    await service.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return { dir, root, service, env }
}

function assertHeld(w, args, extraEnv = {}) {
  const result = spawnSync(process.execPath, [host, '--root', w.root, ...args], {
    cwd: REPO_ROOT, env: { ...w.env, ...extraEnv }, encoding: 'utf8', timeout: 30_000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, 2, result.stderr)
  assert.match(result.stderr, /prototype_host_unqualified: enforced Prototype sandbox and egress isolation and a recorded priced Prototype route are required/)
  assert.doesNotMatch(result.stdout + result.stderr, new RegExp(ambient))
  assert.equal(result.stdout, '')
  assert.equal(existsSync(w.root), false)
  assert.equal(w.service.hellos.length, 0)
  assert.equal(w.service.polls, 0)
}

test('the shipped host holds explicit Prototype launch before setup or any credential fallback', async (t) => {
  const w = await fixture(t)
  assertHeld(w, ['--prototype'])
  assertHeld(w, ['--prototype', '--rehearse'], {
    OPENAI_API_KEY: ambient,
    OPENAI_RESEARCH_API_KEY: ambient,
    SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-v1',
    FIXTURE_PROTOTYPE_CLOSURE: 'd'.repeat(64),
  })
  assertHeld(w, ['--prototype', '--print-executor-digest'])
})

test('the conversation overlay cannot publish or launch a Prototype closure', async (t) => {
  const w = await fixture(t)
  const { bridge } = await recordedBridge(unit)
  const replies = { mode: 'service', routeId: 'conversation-service-luna-high-v1', executorDigestEnv: 'FIXTURE_REPLY_CLOSURE' }
  const isolation = { executorDigestEnv: 'FIXTURE_PROTOTYPE_CLOSURE', egressDigest: 'sha256:' + 'e'.repeat(64), sandboxDigest: 'sha256:' + 'f'.repeat(64) }
  const file = join(w.dir, 'overlay.json')
  const providerRoute = bridge.routes['research-sol-medium-v1']
  for (const [activation, route] of [
    [{ interactive: isolation }, b1],
    [{ interactive: { ...isolation, sourcedPair: true } }, b1],
    [{ interactiveRevision: isolation, replies }, b2],
    [{ replies }, b1],
    [{ replies }, b2],
  ]) {
    writeFileSync(file, JSON.stringify([{ id: 'sophia-control-bridge', config: {
      ...bridge,
      ...activation,
      routes: { ...bridge.routes, [route]: providerRoute },
    } }]))
    assertHeld(w, ['--service-overlay', file, '--print-executor-digest'])
    assertHeld(w, ['--service-overlay', file], {
      OPENAI_API_KEY: ambient,
      FIXTURE_REPLY_CLOSURE: 'a'.repeat(64),
      FIXTURE_PROTOTYPE_CLOSURE: 'd'.repeat(64),
    })
  }
})

test('default shipped host reaches installed readiness without advertising Prototype roles', async (t) => {
  const w = await fixture(t)
  stageRecordedProfile(unit, homeLayout(w.root))
  const run = startOwned(process.execPath, [host, '--root', w.root, '--rehearse'], {
    cwd: REPO_ROOT, env: { ...w.env, SOPHIA_LOCAL_CREATIVE_FLOW: 'finch-v1' },
  })
  try {
    await w.service.waitForReady(60_000)
    await w.service.waitFor(() => /ready against/.test(run.stdout()), 10_000, 'supervisor readiness')
    assert.equal(w.service.hellos.length, 1)
    assert.ok(w.service.hellos[0].roles.length > 0)
    assert.ok(w.service.hellos[0].roles.every(({ id, route }) => ![b1, b2].includes(route) && !id.startsWith('sophia-native-interactive-')))
    const request = command('create', {
      attemptId: 'prototype-held-by-default', runtimeUnitId: unit.id,
      role: 'sophia-native-interactive-v1', route: b1, text: 'Use only fictional Finch input.',
    })
    w.service.enqueue(request)
    const rejection = await w.service.waitForReceipt(request.commandId, 'rejected', 10_000)
    assert.equal(rejection.reason, 'interactive profile unavailable')
    assert.equal(rejection.nativeSessionId, null)
    assert.deepEqual(w.service.observations.filter(({ attemptId }) => attemptId === request.binding.attemptId), [])
  } finally {
    try {
      process.kill(run.pid, 'SIGTERM')
      assert.deepEqual(await run.ended(15_000), { code: 0, signal: null })
      assert.equal(existsSync(join(w.root, 'supervisor.lease')), false)
    } catch (error) {
      await run.settle()
      throw error
    }
  }
})
