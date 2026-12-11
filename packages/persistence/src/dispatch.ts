// Worker-side runtime dispatch (db/migrations/0012, sophia_worker login). A claim is scheduling ownership,
// not an effect; sophia.dispatch_runtime_outbox rechecks authority under the locks and either queues exactly
// one runtime command (recording the outbox result in the same transaction) or records why it may not run.
import type pg from 'pg'
import { classifyDbError, pgError } from './errors.ts'
import type { OutboxRow } from './outbox.ts'
import { onlyRow } from './rows.ts'

export type DispatchOutcome =
  | { result: 'enqueued'; runtimeId: string; seq: number; runtimeCommandId: string }
  | { result: 'denied'; reason: string }
  /** The runtime is not connected, ready and recently seen: back to pending, retried shortly, the reason shown. */
  | { result: 'deferred'; reason: string }
  | { result: 'settled'; reason?: string }
  | { result: 'outcome_unknown'; reason: string }

const wrap = async <T>(p: Promise<T>): Promise<T> => {
  try {
    return await p
  } catch (err) {
    throw classifyDbError(err)
  }
}

/** Claim pending native deliveries and empty-control settlements, cleanup (Hold/Stop) first. */
export async function claimRuntimeOutbox(
  pool: pg.Pool,
  worker: string,
  limit = 10,
  leaseSeconds = 60,
): Promise<OutboxRow[]> {
  const { rows } = await wrap(
    pool.query<OutboxRow>(`SELECT * FROM sophia.claim_runtime_outbox($1, $2, $3)`, [worker, limit, leaseSeconds]),
  )
  return rows
}

interface DispatchRow {
  outcome: DispatchOutcome
}

async function dispatchChecked(pool: pg.Pool, ids: [string, string, string]) {
  const checked = () =>
    pool.query<DispatchRow>(`SELECT sophia.dispatch_runtime_outbox_checked($1, $2, $3) AS outcome`, ids)
  try {
    return await checked()
  } catch (error) {
    if (pgError(error).code !== '42883') throw error
  }
  // Workers can roll forward before migration 0148. Only a genuinely absent wrapper permits the old call.
  const { rows } = await pool.query<{ installed: boolean }>(
    `SELECT to_regprocedure('sophia.dispatch_runtime_outbox_checked(uuid,uuid,uuid)') IS NOT NULL AS installed`,
  )
  if (onlyRow(rows, 'design dispatch migration').installed) return checked()
  try {
    return await pool.query<DispatchRow>(`SELECT sophia.dispatch_runtime_outbox($1, $2, $3) AS outcome`, ids)
  } catch (error) {
    // Migration can commit between the check and the old call. The insert guard proves this attempt rolled back.
    if (pgError(error).code !== 'P1480') throw error
    return checked()
  }
}

async function dispatchWithInteractiveFence(pool: pg.Pool, ids: [string, string, string]) {
  const checked = () =>
    pool.query<DispatchRow>(`SELECT sophia.dispatch_native_interactive_checked($1, $2, $3) AS outcome`, ids)
  try {
    return await checked()
  } catch (error) {
    if (pgError(error).code !== '42883') throw error
  }
  // An older catalog keeps its exact existing dispatch path. An undefined function inside a present
  // new wrapper is a failure, never authority to bypass its purpose-specific guard.
  const { rows } = await pool.query<{ installed: boolean }>(
    `SELECT to_regprocedure('sophia.dispatch_native_interactive_checked(uuid,uuid,uuid)') IS NOT NULL AS installed`,
  )
  return onlyRow(rows, 'native interactive dispatch migration').installed ? checked() : dispatchChecked(pool, ids)
}

/** Dispatch one claimed row under its lease. A lost lease raises invalid_state: reconcile, never resend. */
export async function dispatchRuntimeOutbox(
  pool: pg.Pool,
  projectId: string,
  outboxId: string,
  leaseToken: string,
): Promise<DispatchOutcome> {
  const args: [string, string, string] = [projectId, outboxId, leaseToken]
  try {
    const { rows } = await dispatchWithInteractiveFence(pool, args)
    return onlyRow(rows, 'dispatch_runtime_outbox').outcome
  } catch (error: unknown) {
    if (pgError(error).code !== 'P0D03') throw classifyDbError(error)
    const { rows } = await wrap(
      pool.query<DispatchRow>('SELECT sophia.reconcile_native_static_design_denial($1, $2, $3) AS outcome', args),
    )
    return onlyRow(rows, 'reconcile_native_static_design_denial').outcome
  }
}

/** Settle native rows left `outcome_unknown` by an expired lease, from what the database recorded. */
export async function reconcileRuntimeOutbox(pool: pg.Pool, limit = 50): Promise<number> {
  const { rows } = await wrap(pool.query<{ n: number }>(`SELECT sophia.reconcile_runtime_outbox($1) AS n`, [limit]))
  return onlyRow(rows, 'reconcile_runtime_outbox').n
}
