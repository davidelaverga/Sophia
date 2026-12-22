// Only the deterministic local Finch fixture may compose the two interactive routes.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { RUNTIME_DIR, loadRuntimeUnit } from '../../scripts/lib/common.mjs'
import { parseCordisYaml } from '../../scripts/lib/patch-lint.mjs'
import { assertRecordedArtifacts, executorClosureDigest } from '../../scripts/lib/profile.mjs'
import { launchRuntime } from '../../scripts/lib/runtime.mjs'
import { makeFinchLinuxBoundary } from './local-finch-linux.mjs'
import { startLocalFinchSupervisor } from './local-finch-supervisor.mjs'

const role = 'sophia-native-interactive-v1'
const routeId = 'native-interactive-v1'
const readInput = 'interactive_read_input'
const submit = 'interactive_submit_finch_b1'
const route = {
  provider: 'fixture-finch',
  model: 'mock-model',
  reasoningEffort: null,
  maxTokens: 4096,
  prices: { input: 1, cacheRead: 0, cacheWrite: 0, output: 2 },
}
const revisionRole = 'sophia-native-interactive-revision-v1'
const revisionRouteId = 'native-interactive-revision-v1'
const revisionSubmit = 'interactive_submit_finch_b2'
const sha = (text) => createHash('sha256').update(text, 'utf8').digest('hex')
const digest = (text) => 'sha256:' + sha(text)
const toolDigest = digest(['sophia.native-interactive-inputs.v1', readInput, submit].join('\n'))
const revisionToolDigest = digest(['sophia.native-interactive-revision-inputs.v1', readInput, revisionSubmit].join('\n'))
const sandboxDigest = digest('fixture isolated cwd')
const egressDigest = digest('fixture loopback model')
const routeDigest = digest(JSON.stringify([
  'sophia.native-interactive-route.v1', routeId, route.provider, route.model, null, route.maxTokens, 1, 0, 0, 2,
]))
const revisionRouteDigest = digest(JSON.stringify([
  'sophia.native-interactive-route.v1', revisionRouteId, route.provider, route.model, null, route.maxTokens, 1, 0, 0, 2,
]))
const evidence = (name) => readFileSync(new URL(
  '../../apps/api/src/fixtures/finch-explore-source/' + name + '.fixture', import.meta.url,
), 'utf8')
const behaviorContract = evidence('behavior-contract.json')
const testVectors = evidence('test-vectors.json')

function overlay(baseURL, finch, revision, policy = { sandboxDigest, egressDigest }) {
  const { sandboxDigest: sandbox, egressDigest: egress } = policy
  const rows = parseCordisYaml(readFileSync(new URL('../../packages/dsh-bundle/cordis.patch.yml', import.meta.url), 'utf8'))
  const bridge = rows.flatMap((row) => row.insert ?? []).find((row) => row.id === 'sophia-control-bridge').config
  return JSON.stringify([
    { id: 'llm-pi-ai', config: { providers: {
      [route.provider]: {
        api: 'openai-completions', apiKeyEnv: 'FIXTURE_FINCH_MODEL',
        baseURL, models: [{ id: route.model, contextWindow: 32768, maxTokens: route.maxTokens, reasoningEfforts: false }],
      },
    } } },
    { id: 'agent-default-model', config: { provider: route.provider, model: route.model } },
    { id: 'sophia-control-bridge', config: {
      protocolVersion: bridge.protocolVersion,
      routes: { [routeId]: route, ...(revision ? { [revisionRouteId]: route } : {}) },
      ...(revision ? { interactiveRevision: {
        executorDigestEnv: 'FIXTURE_FINCH_REVISION_CLOSURE', egressDigest: egress, sandboxDigest: sandbox,
      } } : {}),
      interactive: {
        executorDigestEnv: 'FIXTURE_FINCH_CLOSURE', egressDigest: egress, sandboxDigest: sandbox,
        ...(finch ? { finchB1: { toolDigest, behaviorContract, testVectors } } : {}),
      },
    } },
  ])
}

function fixtureUrl(value, path) {
  const url = new URL(value)
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !url.port || value !== url.origin + path) {
    throw new Error('Local Finch requires literal loopback runtime and fake-provider URLs')
  }
  return value
}

/** Prepare the measured profiles before fixture grants are issued. The child gets only its scoped runtime token. */
export async function prepareLocalFinchAuthoring({ layout, bridgeUrl, modelUrl, finch = true, revision = true }) {
  const url = fixtureUrl(bridgeUrl, '')
  const selected = overlay(fixtureUrl(modelUrl, '/v1'), finch, revision)
  const unit = loadRuntimeUnit()
  const { digest: closure } = await executorClosureDigest({ unit, runtimeDir: RUNTIME_DIR, layout, overlays: [selected] })
  return {
    closure,
    launch(token, { rootPin = closure, revisionPin = closure } = {}) {
      return launchRuntime({
        unit, runtimeDir: RUNTIME_DIR, layout, bridge: { url, token },
        overlays: [selected],
        extraEnv: {
          FIXTURE_FINCH_CLOSURE: rootPin,
          FIXTURE_FINCH_MODEL: 'synthetic',
          ...(revision ? { FIXTURE_FINCH_REVISION_CLOSURE: revisionPin } : {}),
        },
      })
    },
  }
}

const fixturePreset = (role, submitTool) => digest(JSON.stringify({
  preset: role, definition: '[]\n',
  policy: { nativeTools: [readInput, submitTool], goalContinuation: false, rawHostShell: false },
}))
const phases = {
  b1: { roleId: role, routeId, toolDigest, routeDigest, presetDigest: fixturePreset(role, submit) },
  b2: { roleId: revisionRole, routeId: revisionRouteId, toolDigest: revisionToolDigest,
    routeDigest: revisionRouteDigest, presetDigest: fixturePreset(revisionRole, revisionSubmit) },
}

/** Supported local-only composition. The caller owns the installed home and the signed disposable fixture. */
export async function prepareSupervisedLocalFinchAuthoring({ layout, ...settings }) {
  const unit = loadRuntimeUnit()
  const boundary = settings.mode === 'local-confined-linux-v1'
    ? await makeFinchLinuxBoundary({ layout, unit, runtimeDir: RUNTIME_DIR }) : null
  let supervisor
  try {
    supervisor = await startLocalFinchSupervisor({
      ...settings, boundary, expected: { provider: route.provider, model: route.model, phases },
    })
    if (!supervisor) return null
    assertRecordedArtifacts(unit, RUNTIME_DIR)
    const policy = boundary
      ? await boundary.prepare(new URL(supervisor.modelUrl).origin, (pins) => overlay(supervisor.modelUrl, true, true, pins))
      : { sandboxDigest, egressDigest, selected: overlay(supervisor.modelUrl, true, true) }
    const { sandboxDigest: sandbox, egressDigest: egress, selected } = policy
    const { digest: closure } = await executorClosureDigest({ unit, runtimeDir: RUNTIME_DIR, layout, overlays: [selected] })
    const proof = {
      closure, bundle: unit.sophia_bundle.name + '@' + unit.sophia_bundle.version,
      sandboxDigest: sandbox, egressDigest: egress,
      bundleSha256: unit.sophia_bundle.archive_sha256, runtimeUnitId: unit.id, dshVersion: unit.dsh.package_version,
      roles: Object.entries(phases).map(([phase, pin]) => ({
        id: pin.roleId, route: pin.routeId,
        presetDigest: digest([
          phase === 'b1' ? 'sophia.native-interactive-profile.v1' : 'sophia.native-interactive-revision-profile.v1',
          pin.presetDigest, closure, pin.routeDigest, pin.toolDigest, egress, sandbox, route.provider, route.model,
        ].join('\n')),
      })).sort((a, b) => a.id.localeCompare(b.id)),
    }
    return {
      closure,
      phases,
      sandboxDigest: sandbox,
      egressDigest: egress,
      stop: supervisor.close,
      calls: supervisor.calls,
      snapshot: supervisor.snapshot,
      evidence: supervisor.evidence,
      async launch(token) {
        return supervisor.launch({ token, proof, spawn: ({ bridgeUrl, runtimeCapability, modelCapability }) =>
          launchRuntime({
            unit, runtimeDir: RUNTIME_DIR, layout, bridge: { url: bridgeUrl, token: runtimeCapability },
            overlays: [selected],
            extraEnv: {
              FIXTURE_FINCH_CLOSURE: closure, FIXTURE_FINCH_REVISION_CLOSURE: closure, FIXTURE_FINCH_MODEL: modelCapability,
            },
          }),
        })
      },
    }
  } catch (error) {
    if (supervisor) await supervisor.close()
    else await boundary?.close()
    throw error
  }
}

export {
  behaviorContract, digest, egressDigest, evidence, readInput, revisionRole, revisionRouteDigest, revisionRouteId,
  revisionSubmit, revisionToolDigest, role, route, routeDigest, sandboxDigest, sha, submit, testVectors, toolDigest,
}
