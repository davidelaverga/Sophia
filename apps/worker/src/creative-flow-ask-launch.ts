// Separate operator process for one delivery. The ordinary worker never loads this module or its bindings.
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import type pg from 'pg'
import { isAskOperationId } from './creative-flow-ask-dispatch.ts'
import { resolveQueuedCreativeFlowAsk, type AskDeliveryBinding } from './creative-flow-ask-ledger.ts'
import type { PrivateAskSenderSession } from './creative-flow-ask-private.ts'
import {
  runPrivateAskExecutable,
  runPrivateAskSession,
  type PrivateAskCommandReceipt,
} from './creative-flow-ask-run.ts'

export interface QueuedPrivateAskDelivery extends AskDeliveryBinding {
  readonly deliveryId: string
}

export interface PrivateAskDeliverySession {
  readonly delivery: QueuedPrivateAskDelivery
  readonly pool: pg.Pool
  readonly senderLogin: string
}

export interface PrivateAskLauncherBinding {
  /** Take one named, already approved delivery through the operator's host-bound delivery service. */
  takePrivateAskDelivery(deliveryId: string, stop: AbortSignal): Promise<PrivateAskDeliverySession | null>
  openPrivateAskLease(
    deliveryId: string,
    operationId: string,
    stop: AbortSignal,
  ): Promise<Omit<PrivateAskSenderSession, 'pool' | 'senderLogin'> | null>
}

type LaunchReceipt =
  | PrivateAskCommandReceipt
  | { state: 'blocked'; reason: 'delivery_unavailable'; deliveryId: string }
  | { state: 'held'; reason: 'delivery_unconfirmed'; deliveryId: string }

function hasBinding(value: unknown): value is PrivateAskLauncherBinding {
  return (
    typeof value === 'object' &&
    value !== null &&
    'takePrivateAskDelivery' in value &&
    typeof value.takePrivateAskDelivery === 'function' &&
    'openPrivateAskLease' in value &&
    typeof value.openPrivateAskLease === 'function'
  )
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && isAskOperationId(value)
}

function exactDelivery(value: unknown, deliveryId: string): AskDeliveryBinding | null {
  if (typeof value !== 'object' || value === null || !('deliveryId' in value) || value.deliveryId !== deliveryId)
    return null
  return deliveryScope(value)
}

function deliveryScope(value: object): AskDeliveryBinding | null {
  const { projectId, actorId, conversationId, replyId, approvalRef, executorArtifactDigest, requestKey } =
    value as Partial<Record<keyof AskDeliveryBinding, unknown>>
  if (
    !isUuid(projectId) ||
    !isUuid(actorId) ||
    !isUuid(conversationId) ||
    !isUuid(replyId) ||
    !isUuid(approvalRef) ||
    typeof executorArtifactDigest !== 'string' ||
    !/^[a-f0-9]{64}$/.test(executorArtifactDigest) ||
    typeof requestKey !== 'string' ||
    requestKey.length === 0 ||
    requestKey.length > 160
  )
    return null
  return Object.freeze({ projectId, actorId, conversationId, replyId, requestKey, approvalRef, executorArtifactDigest })
}

export async function launchQueuedPrivateAsk(
  args: readonly string[],
  stop: AbortSignal,
  load: (moduleUrl: string) => Promise<unknown>,
): Promise<LaunchReceipt> {
  const [bootstrapPath, deliveryId] = args
  if (args.length !== 2 || !bootstrapPath || !isAbsolute(bootstrapPath) || !isUuid(deliveryId))
    return { state: 'blocked', reason: 'invalid_invocation' }
  const unavailable = { state: 'blocked', reason: 'delivery_unavailable', deliveryId } as const
  if (stop.aborted) return unavailable
  let binding: unknown
  try {
    binding = await load(pathToFileURL(bootstrapPath).href)
    stop.throwIfAborted()
  } catch {
    return unavailable
  }
  if (!hasBinding(binding)) return unavailable
  return deliver(binding, deliveryId, stop)
}

async function deliver(
  binding: PrivateAskLauncherBinding,
  deliveryId: string,
  stop: AbortSignal,
): Promise<LaunchReceipt> {
  const unavailable = { state: 'blocked', reason: 'delivery_unavailable', deliveryId } as const
  const timeoutMs = 4_000
  const control = {
    deadline: performance.now() + timeoutMs,
    signal: AbortSignal.any([stop, AbortSignal.timeout(timeoutMs)]),
  }
  let session
  try {
    session = await binding.takePrivateAskDelivery(deliveryId, control.signal)
    if (!session) return unavailable
    const { pool, senderLogin } = session
    const delivery = exactDelivery(session.delivery, deliveryId)
    if (!delivery) return unavailable
    control.signal.throwIfAborted()
    const operationId = await resolveQueuedCreativeFlowAsk(pool, senderLogin, delivery, control)
    if (!operationId) return unavailable
    control.signal.throwIfAborted()
    const sender = await binding.openPrivateAskLease(deliveryId, operationId, control.signal)
    if (!sender) return { state: 'blocked', reason: 'sender_unavailable', operationId }
    control.signal.throwIfAborted()
    return await runPrivateAskSession(operationId, { ...sender, pool, senderLogin }, stop, { ...delivery, operationId })
  } catch {
    // The operator's accept may have committed. Keep that delivery for reconciliation.
    return { state: 'held', reason: 'delivery_unconfirmed', deliveryId }
  } finally {
    try {
      await session?.pool.end()
    } catch {
      // Private connection details never enter the receipt.
    }
  }
}

if (import.meta.main)
  await runPrivateAskExecutable((stop) => launchQueuedPrivateAsk(process.argv.slice(2), stop, (url) => import(url)))
