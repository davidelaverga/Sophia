// Only the deterministic local Finch fixture may compose the two interactive routes.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { RUNTIME_DIR, loadRuntimeUnit } from '../../scripts/lib/common.mjs'
import { parseCordisYaml } from '../../scripts/lib/patch-lint.mjs'
import { executorClosureDigest } from '../../scripts/lib/profile.mjs'
import { launchRuntime } from '../../scripts/lib/runtime.mjs'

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

function overlay(baseURL, finch, revision) {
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
        executorDigestEnv: 'FIXTURE_FINCH_REVISION_CLOSURE', egressDigest, sandboxDigest,
      } } : {}),
      interactive: {
        executorDigestEnv: 'FIXTURE_FINCH_CLOSURE', egressDigest, sandboxDigest,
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

export {
  behaviorContract, digest, egressDigest, evidence, readInput, revisionRole, revisionRouteDigest, revisionRouteId,
  revisionSubmit, revisionToolDigest, role, route, routeDigest, sandboxDigest, sha, submit, testVectors, toolDigest,
}
