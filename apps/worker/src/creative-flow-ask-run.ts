// One operator-launched operation. The ordinary worker server never imports this entry point.
import { isAbsolute } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isAskOperationId } from './creative-flow-ask-dispatch.ts'
import {
  executePrivateAsk,
  type OpenPrivateAskSender,
  type PrivateAskSenderSession,
  type QueuedAskAdmission,
} from './creative-flow-ask-private.ts'

export type PrivateAskCommandReceipt =
  | { state: 'blocked'; reason: 'invalid_invocation' | 'sender_unavailable'; operationId?: string }
  | { state: 'held'; reason: 'invocation_unconfirmed'; operationId: string }
  | (Awaited<ReturnType<typeof executePrivateAsk>> & { operationId: string })

function hasBootstrap(value: unknown): value is { openPrivateAskSender: OpenPrivateAskSender } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'openPrivateAskSender' in value &&
    typeof value.openPrivateAskSender === 'function'
  )
}

export async function runPrivateAskCommand(
  args: readonly string[],
  stop: AbortSignal,
  load: (moduleUrl: string) => Promise<unknown>,
): Promise<PrivateAskCommandReceipt> {
  const [bootstrapPath, operationId] = args
  if (
    args.length !== 2 ||
    !bootstrapPath ||
    !isAbsolute(bootstrapPath) ||
    !operationId ||
    !isAskOperationId(operationId)
  )
    return { state: 'blocked', reason: 'invalid_invocation' }
  const unavailable = { state: 'blocked', reason: 'sender_unavailable', operationId } as const
  if (stop.aborted) return { state: 'blocked', reason: 'stopped', operationId }

  // The launcher selects this trusted local module. The operation has no authority over its path or dependencies.
  try {
    const adapter = await load(pathToFileURL(bootstrapPath).href)
    if (!hasBootstrap(adapter)) return unavailable
    return await runPrivateAskOperation((id, signal) => adapter.openPrivateAskSender(id, signal), operationId, stop)
  } catch {
    // Bootstrap failures may include private database or vault details.
    return unavailable
  }
}

async function runPrivateAskOperation(
  openSender: OpenPrivateAskSender,
  operationId: string,
  stop: AbortSignal,
): Promise<PrivateAskCommandReceipt> {
  if (stop.aborted) return { state: 'blocked', reason: 'stopped', operationId }
  let session
  try {
    session = await openSender(operationId, stop)
  } catch {
    return { state: 'blocked', reason: 'sender_unavailable', operationId }
  }
  if (!session) return { state: 'blocked', reason: 'sender_unavailable', operationId }
  try {
    return await runPrivateAskSession(operationId, session, stop)
  } finally {
    try {
      await session.pool.end()
    } catch {
      // Pool cleanup must never replace a receipt or print a connection error.
    }
  }
}

export async function runPrivateAskSession(
  operationId: string,
  session: PrivateAskSenderSession,
  stop: AbortSignal,
  admission?: QueuedAskAdmission,
): Promise<PrivateAskCommandReceipt> {
  try {
    const outcome = await executePrivateAsk(operationId, session, stop, admission)
    return { ...outcome, operationId }
  } catch {
    return { state: 'held', reason: 'invocation_unconfirmed', operationId }
  }
}

interface ProcessReceipt {
  readonly state: string
}

export async function runPrivateAskExecutable(run: (stop: AbortSignal) => Promise<ProcessReceipt>): Promise<void> {
  const stop = new AbortController()
  const halt = () => stop.abort()
  process.once('SIGINT', halt)
  process.once('SIGTERM', halt)
  try {
    const result = await run(stop.signal)
    process.stdout.write(JSON.stringify(result) + '\n')
    process.exitCode = result.state === 'settled' ? 0 : result.state === 'held' || result.state === 'uncertain' ? 3 : 2
  } finally {
    process.off('SIGINT', halt)
    process.off('SIGTERM', halt)
  }
}

if (import.meta.main)
  await runPrivateAskExecutable((stop) => runPrivateAskCommand(process.argv.slice(2), stop, (url) => import(url)))
