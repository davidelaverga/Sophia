// The launcher inserts this module as the sole Sophia bridge in the installed Research process.
import type { ResearchClaimRequest } from './creative-flow-research-ledger.ts'
import {
  composePrivateResearchSender,
  qualifyPreparedResearch,
  type PrivateResearchOperation,
  type PrivateResearchPolicy,
  type PrivateResearchSession,
} from './creative-flow-research-private.ts'
import type { createCreativeFlowResearchAccess } from './creative-flow-research-sender.ts'
import { researchGateway } from './creative-flow-research-gateway.ts'
import {
  orderResearchRequests,
  type OrderResearchRequest,
  type ReadinessChannel,
  type ResearchService,
} from './creative-flow-research-readiness.ts'

export interface ResearchLaunch {
  bootstrap: string
  bundleEntry: string
  executorDigest: string
  expiresAt: string
  runtimeUnitId: string
  bundle: string
  dshVersion: string
  journal: string
  workspace: string
  readiness: ReadinessChannel
}

type AdvertisedPolicy = Omit<PrivateResearchPolicy, 'approval' | 'policySha256'>
interface Context {
  effect(run: () => () => Promise<void>): void
}
interface QuotedCall {
  readonly body: string
  readonly inputBound: number
  readonly amountUsd: number
}
interface InstalledSender {
  policy: AdvertisedPolicy
  prepare(options: unknown, meter: unknown): QuotedCall
  send(
    prepared: QuotedCall,
    claim: ResearchClaimRequest,
    signal: AbortSignal,
    current: () => boolean,
    meter: unknown,
  ): Promise<{ readonly providerRequestId: string }>
}
type Access = ReturnType<typeof createCreativeFlowResearchAccess>['access']
interface InstalledBundle {
  inject: readonly string[]
  FundedResearchSender: new (policy: PrivateResearchPolicy, access: Access) => InstalledSender
  ControlBridge: new (ctx: Context, settings: Record<string, unknown>) => { start(): () => Promise<void> }
}

type BrokerQuote = (
  options: unknown,
  meter: unknown,
) => {
  value: QuotedCall
  requestSha256: string
}
interface BrokeredResearchSession {
  readonly lease: PrivateResearchSession['lease']
  bindBrokerSender(prepare: BrokerQuote, stop: AbortSignal, order: OrderResearchRequest): InstalledSender
}

export interface PrivateResearchRuntimeHost {
  service: ResearchService
  policy: AdvertisedPolicy
  operation(): PrivateResearchOperation | undefined
  openSender(): PrivateResearchSession | BrokeredResearchSession
  close(): void | Promise<unknown>
}

const unavailable = () => new Error('Private Research runtime launch unavailable')
function launchDescriptor(value: unknown): value is ResearchLaunch {
  return (
    typeof value === 'object' &&
    value !== null &&
    'readiness' in value &&
    typeof value.readiness === 'object' &&
    value.readiness !== null &&
    'socketPath' in value.readiness &&
    typeof value.readiness.socketPath === 'string' &&
    'key' in value.readiness &&
    typeof value.readiness.key === 'string' &&
    [
      'bootstrap',
      'bundleEntry',
      'executorDigest',
      'expiresAt',
      'runtimeUnitId',
      'bundle',
      'dshVersion',
      'journal',
      'workspace',
    ].every((key) => typeof Reflect.get(value, key) === 'string')
  )
}
function installedBundle(value: unknown): value is InstalledBundle {
  return (
    typeof value === 'object' &&
    value !== null &&
    'ControlBridge' in value &&
    typeof value.ControlBridge === 'function' &&
    'FundedResearchSender' in value &&
    typeof value.FundedResearchSender === 'function' &&
    'inject' in value &&
    Array.isArray(value.inject)
  )
}
interface Bootstrap {
  openPrivateResearchRuntime(
    launch: Pick<ResearchLaunch, 'executorDigest' | 'expiresAt'>,
    stop: AbortSignal,
  ): PrivateResearchRuntimeHost | Promise<PrivateResearchRuntimeHost>
}
function isBootstrap(value: unknown): value is Bootstrap {
  return (
    typeof value === 'object' &&
    value !== null &&
    'openPrivateResearchRuntime' in value &&
    typeof value.openPrivateResearchRuntime === 'function'
  )
}

// Only the measured launcher passes this descriptor in the child's restricted environment.
const descriptor: unknown = JSON.parse(process.env.SOPHIA_PRIVATE_RESEARCH_BOOT ?? 'null')
if (!launchDescriptor(descriptor)) throw unavailable()
const launch: ResearchLaunch = Object.freeze(descriptor)
const loaded: unknown = await import(launch.bundleEntry)
if (!installedBundle(loaded)) throw unavailable()
const installed = loaded
export const { inject } = installed

function advertisedMatches(policy: AdvertisedPolicy, terms: AdvertisedPolicy) {
  const claimed = new Map(Object.entries(terms))
  return Object.entries(policy).every(
    ([key, value]) =>
      key === 'policySha256' || key === 'approval' || JSON.stringify(value) === JSON.stringify(claimed.get(key)),
  )
}

function signalExit() {
  let closing = false
  return () => {
    if (closing) return
    closing = true
    process.kill(process.pid, 'SIGTERM')
  }
}

function brokeredSender(session: BrokeredResearchSession, stop: AbortSignal, order: OrderResearchRequest) {
  const policy = session.lease.policy
  // Only the existing installed preparer is used in the worker. Paid capabilities remain in the broker.
  const refuse = (): never => {
    throw unavailable()
  }
  const quote = new installed.FundedResearchSender(policy, { claim: refuse, resolveVault: refuse, fetch: refuse })
  return session.bindBrokerSender(
    (options, meter) => {
      const { value, evidence } = qualifyPreparedResearch(policy, quote.prepare(options, meter))
      return { value, requestSha256: evidence.requestSha256 }
    },
    stop,
    order,
  )
}

function installedSender(
  host: PrivateResearchRuntimeHost,
  policy: AdvertisedPolicy,
  operation: () => PrivateResearchOperation | undefined,
  stop: AbortSignal,
  order: OrderResearchRequest,
): InstalledSender {
  let sender: InstalledSender | undefined
  function activeSender() {
    stop.throwIfAborted()
    const target = operation()
    if (!target) throw unavailable()
    if (sender) return sender
    const session = host.openSender()
    const { approval: _approval, policySha256: _policySha256, ...terms } = session.lease.policy
    if (
      Date.parse(session.lease.expiresAt) > Date.parse(launch.expiresAt) ||
      session.lease.runtimeUnitId !== launch.runtimeUnitId ||
      !advertisedMatches(policy, terms)
    )
      throw unavailable()
    const active = AbortSignal.any([stop, session.lease.stop])
    if ('bindBrokerSender' in session) {
      sender = brokeredSender(session, active, order)
      return sender
    }
    sender = composePrivateResearchSender(
      {
        ...session,
        order,
        lease: { ...session.lease, stop: active },
      },
      (approved, access) => new installed.FundedResearchSender(approved, access),
      target,
    )
    return sender
  }
  // The bridge reads the policy at hello. Approval is bound to the resulting lease at first preparation.
  return {
    policy,
    prepare: (...args) => activeSender().prepare(...args),
    send: (...args) => activeSender().send(...args),
  }
}

function logReadiness(message: string) {
  if (message === 'readiness=ready') process.stderr.write('private Research readiness=ready\n')
}

function manageBridge(
  ctx: Context,
  bridge: { start(): () => Promise<void> },
  lifecycle: {
    channel: Awaited<ReturnType<typeof researchGateway>>
    host: PrivateResearchRuntimeHost
    stop: AbortSignal
    shutdown: () => void
    end: AbortController
  },
) {
  const { channel, host, stop, shutdown, end } = lifecycle
  ctx.effect(() => {
    const dispose = bridge.start()
    stop.addEventListener('abort', shutdown, { once: true })
    if (stop.aborted) shutdown()
    return async () => {
      stop.removeEventListener('abort', shutdown)
      end.abort()
      await channel.close()
      await dispose()
      await host.close()
    }
  })
}

export async function apply(ctx: Context) {
  const end = new AbortController()
  const remaining = Date.parse(launch.expiresAt) - Date.now()
  if (!(remaining > 0) || remaining > 900_000) throw unavailable()
  const stop = AbortSignal.any([end.signal, AbortSignal.timeout(remaining)])
  const bootstrap: unknown = await import(launch.bootstrap)
  if (!isBootstrap(bootstrap)) throw unavailable()
  const host = await bootstrap.openPrivateResearchRuntime(
    Object.freeze({ executorDigest: launch.executorDigest, expiresAt: launch.expiresAt }),
    stop,
  )
  const policy = Object.freeze({ ...host.policy, prices: Object.freeze({ ...host.policy.prices }) })
  const shutdown = signalExit()
  const paidWork = new AbortController()
  const order = orderResearchRequests()
  let gateway: Awaited<ReturnType<typeof researchGateway>> | undefined
  try {
    if (policy.executorDigest !== launch.executorDigest) throw unavailable()
    gateway = await researchGateway(host.service, policy.projectId, () => host.operation(), {
      stop,
      finished: shutdown,
      fencePaidWork: () => paidWork.abort(),
      readiness: launch.readiness,
      order,
      failed: () => end.abort(),
    })
    const channel = gateway
    const bridge = new installed.ControlBridge(ctx, {
      protocolVersion: 1,
      bundle: launch.bundle,
      dshVersion: launch.dshVersion,
      runtimeUnitId: launch.runtimeUnitId,
      service: channel.service,
      journalDir: launch.journal,
      workspace: launch.workspace,
      pollWaitMs: 100,
      settleTimeoutMs: 5000,
      routes: {},
      roleRoutes: {},
      research: null,
      fundedResearch: installedSender(host, policy, channel.operation, AbortSignal.any([stop, paidWork.signal]), order),
      log: logReadiness,
    })
    manageBridge(ctx, bridge, { channel, host, stop, shutdown, end })
  } catch {
    end.abort()
    await gateway?.close()
    await host.close()
    throw unavailable()
  }
}
