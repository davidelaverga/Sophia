/** Dedicated, measured Cordis entry for the private funded authoring process. */
import { dirname, isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { ControlBridge } from './control-bridge.js'
import { loadedClosureInputs } from './executor-identity.js'
import { fundedFinchClosure, fundedFinchConfig, fundedFinchPluginName, type FundedFinchLaunchConfig } from './funded-finch-closure.js'
import { FundedFinchSender, fundedFinchRoute, type FundedFinchPolicy, type FundedFinchPrivateAccess } from './funded-finch.js'
import { BUNDLE, inject, PROTOCOL_VERSION } from './index.js'
import { REVISION_ROUTE, interactiveSettings, parseInteractiveConfig } from './native-interactive.js'

export { inject }
export const name = fundedFinchPluginName

const bundleDir = join(dirname(fileURLToPath(import.meta.url)), '..')
const privateWireLimit = 540_672

function loopbackOrigin(value: string) {
  const relay = new URL(value)
  if (relay.protocol !== 'http:' || relay.hostname !== '127.0.0.1' || !relay.port || relay.origin !== value) {
    throw new Error('Funded Finch requires its private loopback relay')
  }
  return relay.origin
}

async function privateReceipt(response: Response): Promise<unknown> {
  if (!response.ok || response.headers.get('content-type') !== 'application/json' || !response.body) {
    await response.body?.cancel()
    throw new Error('Funded Finch private request refused')
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return JSON.parse(Buffer.concat(chunks, length).toString('utf8')) as unknown
      length += value.byteLength
      if (length > privateWireLimit) throw new Error('Funded Finch private response exceeded its wire bound')
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error('Funded Finch operator launch is incomplete')
  return value
}

function measuredPolicy(pins: FundedFinchLaunchConfig): FundedFinchPolicy {
  // The trusted supervisor provides policy via the child launch environment, not the overlay or model input.
  const raw: unknown = JSON.parse(required('SOPHIA_FUNDED_FINCH_POLICY'))
  const keys = ['projectId', 'nativeResourceId', 'payerResourceId', 'executorDigest', 'expiresAt', 'timeoutMs', 'b1', 'b2']
  if (typeof raw !== 'object' || raw === null || Object.keys(raw).length !== keys.length ||
      !keys.every((key) => Object.hasOwn(raw, key))) throw new Error('Invalid funded Finch policy envelope')
  const archive = `sophia-dsh-bundle-${BUNDLE.version}.tgz`
  const inputs = loadedClosureInputs(process.argv, process.execArgv, process.env, bundleDir, archive,
    { node: process.version, platform: process.platform, arch: process.arch })
  const policy = raw as FundedFinchPolicy // The sender independently validates every field and limit before installation.
  if (fundedFinchClosure(inputs, pins) !== policy.executorDigest) throw new Error('Funded Finch executor closure differs')
  return policy
}

/** Attach the producer to settings after the caller has measured the private launch. */
export function fundedFinchProducer(launch: FundedFinchLaunchConfig, policy: FundedFinchPolicy, access: FundedFinchPrivateAccess) {
  const fundedFinch = new FundedFinchSender(policy, access, launch.model)
  if (!fundedFinch.deliverable()) throw new Error('Funded Finch approval expired')
  const profiles = { sandboxDigest: launch.sandboxDigest, egressDigest: launch.egressDigest,
    executorDigestEnv: 'SOPHIA_FUNDED_FINCH_CLOSURE' }
  const b1 = parseInteractiveConfig({ ...profiles, sourcedPair: true, finchB1: launch.finchB1 })
  const b2 = parseInteractiveConfig(profiles, true)
  const env = { SOPHIA_FUNDED_FINCH_CLOSURE: policy.executorDigest }
  const closure = () => policy.executorDigest
  return {
    fundedFinch,
    interactive: interactiveSettings(b1, fundedFinchRoute(policy, 'b1', fundedFinch.model), env, closure),
    interactiveRevision: interactiveSettings(b2, fundedFinchRoute(policy, 'b2', fundedFinch.model), env, closure, REVISION_ROUTE),
  }
}

export function apply(ctx: Context, config: unknown): void {
  const launch = fundedFinchConfig(config)
  const policy = measuredPolicy(launch)
  const relay = loopbackOrigin(required('SOPHIA_BRIDGE_URL'))
  const token = required('SOPHIA_BRIDGE_TOKEN')
  const capability = required('SOPHIA_FUNDED_FINCH_CAPABILITY')
  const unit = required('SOPHIA_RUNTIME_UNIT')
  const workspace = required('SOPHIA_WORKSPACE')
  const home = required('DSH_HOME')
  if (!isAbsolute(workspace) || !isAbsolute(home) || ![token, capability].every((v) => /^[\w-]{43}$/.test(v)) ||
      token === capability) throw new Error('Funded Finch requires distinct private child capabilities')

  const call = (operation: 'dispatch' | 'settle', value: object, signal: AbortSignal) => fetch(
    `${relay}/v1/finch-private/${operation}`, {
      method: 'POST', redirect: 'error', signal,
      headers: { authorization: `Bearer ${capability}`, 'content-type': 'application/json' },
      body: JSON.stringify(value),
    },
  ).then(privateReceipt)
  const producer = fundedFinchProducer(launch, policy, {
    dispatch: (request, signal) => call('dispatch', request, signal),
    settle: (request, signal) => call('settle', request, signal),
  })
  const bridge = new ControlBridge(ctx, {
    protocolVersion: PROTOCOL_VERSION, bundle: `${BUNDLE.name}@${BUNDLE.version}`, dshVersion: BUNDLE.dsh,
    runtimeUnitId: unit, service: { baseUrl: relay, token }, workspace, journalDir: join(home, 'sophia-bridge'),
    pollWaitMs: 20_000, settleTimeoutMs: 30_000, routes: {}, roleRoutes: {}, research: null,
    ...producer, log: (message) => process.stderr.write(`[${name}] ${message}\n`),
  })
  ctx.effect(() => {
    const stop = bridge.start()
    return () => { void stop() }
  })
}

export default { name, inject, apply }
