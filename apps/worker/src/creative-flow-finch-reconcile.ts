import { addAbortListener } from 'node:events'
import type pg from 'pg'
import {
  replaySettledFinchClosure,
  type FinchReceiptBinding,
  type FinchSenderLogin,
  type FinchSettledOutcome,
  type FinchSettledReceipt,
} from './creative-flow-finch-ledger.ts'
import {
  exactFinchKeys,
  finchCount,
  finchHash,
  isFundedFinchModel,
  finchRecord,
  finchUuid,
} from './creative-flow-finch-wire.ts'

/** Exact validated outcome persisted before SQL can commit. This entry does not establish that it committed. */
export interface FinchSettledJournalEntry extends FinchReceiptBinding, FinchSenderLogin {
  readonly approvalRef: string
  readonly projectId: string
  readonly operationId: string
  readonly outcome: FinchSettledOutcome
}

export interface FinchClosureReplay {
  readonly callReceipt: FinchSettledReceipt
  /** The sender receipt carries no aggregate state or settled amount. These require an independent authorized read. */
  readonly runVerification: 'unverified'
}

interface FinchClosureSession {
  readonly originalSender: pg.Pool
  readonly originalLogin: FinchSenderLogin
  /** Read an authenticated, validated settlement entry from the protected operator journal. */
  readonly journal: {
    readSettled(claimId: string, signal: AbortSignal): Promise<unknown>
  }
}

function denied(): Error {
  return new Error('Private Finch closure replay refused')
}

function validOutcome(value: unknown, requestSha256: string): value is FinchSettledOutcome {
  if (
    !finchRecord(value) ||
    !exactFinchKeys(value, [
      'outcome',
      'requestSha256',
      'responseId',
      'model',
      'serviceTier',
      'inputTokens',
      'cachedTokens',
      'cacheWriteTokens',
      'outputTokens',
      'totalTokens',
      'costMicros',
    ]) ||
    value.outcome !== 'settled' ||
    value.requestSha256 !== requestSha256 ||
    typeof value.responseId !== 'string' ||
    /^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$/.exec(value.responseId)?.[0] !== value.responseId ||
    !isFundedFinchModel(value.model) ||
    value.serviceTier !== 'default'
  )
    return false
  return validMeter(value)
}

function validMeter(value: Record<string, unknown>) {
  const { inputTokens, cachedTokens, cacheWriteTokens, outputTokens, totalTokens, costMicros } = value
  return (
    finchCount(inputTokens) &&
    inputTokens > 0 &&
    finchCount(cachedTokens) &&
    finchCount(cacheWriteTokens) &&
    cachedTokens + cacheWriteTokens <= inputTokens &&
    finchCount(outputTokens) &&
    outputTokens > 0 &&
    totalTokens === inputTokens + outputTokens &&
    finchCount(costMicros)
  )
}

function matchesEntry(value: unknown, claimId: string, login: FinchSenderLogin): value is FinchSettledJournalEntry {
  return (
    finchRecord(value) &&
    exactFinchKeys(value, [
      'approvalRef',
      'projectId',
      'operationId',
      'claimId',
      'callId',
      'nativeReservationId',
      'requestSha256',
      'senderLogin',
      'senderRoleOid',
      'outcome',
    ]) &&
    value.claimId === claimId &&
    value.senderLogin === login.senderLogin &&
    value.senderRoleOid === login.senderRoleOid &&
    [value.approvalRef, value.projectId, value.operationId, value.nativeReservationId].every(
      (id) => typeof id === 'string' && finchUuid.test(id),
    ) &&
    typeof value.callId === 'string' &&
    value.callId.startsWith('llm-') &&
    finchUuid.test(value.callId.slice(4)) &&
    typeof value.requestSha256 === 'string' &&
    finchHash.test(value.requestSha256) &&
    validOutcome(value.outcome, value.requestSha256)
  )
}

async function readEntry(journal: FinchClosureSession['journal'], claimId: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const { promise: aborted, reject } = Promise.withResolvers<never>()
  const listener = addAbortListener(signal, () => reject(denied()))
  try {
    return await Promise.race([journal.readSettled(claimId, signal), aborted])
  } finally {
    listener[Symbol.dispose]()
  }
}

/** A restart-safe, settlement-only capability. This module has no sender, vault, or transport dependency. */
export function createPrivateFinchClosureRecorder({ originalSender, originalLogin, journal }: FinchClosureSession) {
  const login = Object.freeze({ ...originalLogin })
  const readSettled = journal.readSettled.bind(journal)
  return async (claimId: string, stop: AbortSignal): Promise<FinchClosureReplay> => {
    try {
      if (!finchUuid.test(claimId)) throw denied()
      const deadline = performance.now() + 10_000
      const signal = AbortSignal.any([stop, AbortSignal.timeout(10_000)])
      const entry = await readEntry({ readSettled }, claimId, signal)
      signal.throwIfAborted()
      if (!matchesEntry(entry, claimId, login)) throw denied()
      const proof = Object.freeze({ ...entry, outcome: Object.freeze({ ...entry.outcome }) })
      const callReceipt = await replaySettledFinchClosure(originalSender, login, proof, proof.outcome, {
        deadline,
        signal,
      })
      if (callReceipt.outcome !== 'settled') throw denied()
      return { callReceipt, runVerification: 'unverified' }
    } catch {
      throw denied()
    }
  }
}
