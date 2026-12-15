import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type pg from 'pg'
import { createPool } from '@sophia/persistence'
import { createTestDatabase } from '@sophia/test-support'
import { privateFinchLedger } from './creative-flow-finch-ledger.ts'
import { finchModel, finchPhase, finchProvider, type FundedFinchCallBinding } from './creative-flow-finch-wire.ts'

const signatures = [
  'sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)',
  'sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)',
  'sophia.record_creative_flow_finch_outcome(uuid,jsonb)',
]

function unboundFixture(): FundedFinchCallBinding {
  const attemptId = randomUUID()
  return {
    tokenSha256: 'a'.repeat(64),
    runtimeUnitId: 'fictional-no-runtime',
    bridgeInstanceId: randomUUID(),
    executorDigest: 'b'.repeat(64),
    projectId: randomUUID(),
    nativeResourceId: randomUUID(),
    payerResourceId: randomUUID(),
    attemptId,
    nativeSessionId: 'sophia-' + attemptId,
    commandId: randomUUID(),
    authorityEpoch: 1,
    stage: 'prototype',
    phase: 'b1',
    routeId: finchPhase.b1.routeId,
    revisionBindingSha256: null,
    provider: finchProvider,
    model: finchModel,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    callId: 'llm-' + randomUUID(),
    ordinal: 1,
    maxCalls: 1,
    nativeReservationId: randomUUID(),
    requestSha256: 'c'.repeat(64),
    inputBound: 16_896,
    maxOutputTokens: 64,
    boundMicros: 42_880,
  }
}

function observedPool(actual: pg.Pool, actorSetting: string) {
  let claims = 0
  // Only install the requested session setting and count calls. All gate and claim SQL reaches PostgreSQL unchanged.
  const pool = {
    connect: async () => {
      const client = await actual.connect()
      try {
        await client.query("SELECT set_config('sophia.actor_id',$1,false)", [actorSetting])
      } catch (error) {
        client.release(true)
        throw error
      }
      return {
        release: (error?: Error | boolean) => client.release(error),
        query: (sql: string, values?: unknown[]) => {
          if (sql.startsWith('SELECT sophia.claim_creative_flow_finch_send(')) claims++
          return client.query(sql, values)
        },
      }
    },
  } as unknown as pg.Pool
  return { pool, claims: () => claims }
}

test(
  'Finch preflight works with three grants and refuses any nonempty actor context',
  { timeout: 45_000 },
  async (t) => {
    const local = new URL(process.env['SOPHIA_DISPOSABLE_DATABASE_URL'] ?? '')
    assert.equal(local.hostname, '127.0.0.1')
    const db = await createTestDatabase(undefined, { throughMigration: '0205', assembler: false })
    const owner = createPool(db.ownerUrl)
    const disposable = createPool(local.toString())
    const senderLogin = 'fixture_finch_' + randomBytes(8).toString('hex')
    const password = randomBytes(24).toString('hex')
    const senderUrl = new URL(db.ownerUrl)
    senderUrl.username = senderLogin
    senderUrl.password = password
    const sender = createPool(senderUrl.toString())
    t.after(async () => {
      await Promise.all([sender.end(), owner.end()])
      await db.drop()
      await disposable.query(`DROP ROLE IF EXISTS ${senderLogin}`)
      await disposable.end()
    })
    await owner.query(
      `CREATE ROLE ${senderLogin} LOGIN PASSWORD '${password}' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOINHERIT`,
    )
    await owner.query(`GRANT USAGE ON SCHEMA sophia TO ${senderLogin}`)
    await owner.query(`GRANT EXECUTE ON FUNCTION ${signatures.join(', ')} TO ${senderLogin}`)
    const {
      rows: [acl],
    } = await sender.query<{ actor: boolean; sender_role_oid: string }>(
      "SELECT has_function_privilege(current_user,'sophia.actor_id()','EXECUTE') AS actor,oid::text AS sender_role_oid FROM pg_catalog.pg_roles WHERE rolname=current_user",
    )
    assert.ok(acl)
    assert.equal(acl.actor, false)
    const payer = {
      approvalRef: randomUUID(),
      payerAccountId: randomUUID(),
      ownerId: randomUUID(),
      vaultRef: randomUUID(),
      providerOrg: 'org_finch',
      providerProject: 'proj_finch',
    }
    const login = { senderLogin, senderRoleOid: Number(acl.sender_role_oid) }
    for (const setting of ['', randomUUID(), 'malformed-actor']) {
      const observed = observedPool(sender, setting)
      const ledger = privateFinchLedger(observed.pool, login, payer)
      const control = { deadline: performance.now() + 3000, signal: AbortSignal.timeout(3000) }
      // With no admitted native attempt there is deliberately never a claim. Only the empty actor case may try the routine.
      await assert.rejects(ledger.claim(unboundFixture(), 100, control))
      assert.equal(observed.claims(), setting === '' ? 1 : 0)
    }
    const {
      rows: [state],
    } = await owner.query<{ claims: string }>('SELECT count(*)::text AS claims FROM sophia.creative_flow_finch_sends')
    assert.equal(state?.claims, '0')
  },
)
