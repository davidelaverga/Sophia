import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import pg from 'pg'
import { createTestDatabase } from '@sophia/test-support'

const sql = (path: string) => readFile(new URL(`../../../db/${path}`, import.meta.url), 'utf8')
const queue = 'sophia.queue_creative_flow(uuid,text,jsonb)'
const storage = 'semantic: Creative Flow scoped storage or authority changed: '
const trigger = 'semantic: Creative Flow trigger set changed: '

test('both Work activation checks qualify the exact 0194 funding profile and hold drift', async () => {
  const db = await createTestDatabase(undefined, { assembler: false, throughMigration: '0193' })
  const client = new pg.Client(db.ownerUrl)
  await client.connect()
  try {
    await client.query('SET search_path=pg_catalog')
    await client.query('SELECT sophia.conversation_mark_fixed_assembly_cutover()')
    await client.query('SELECT sophia.conversation_enable_fixed_assembly()')
    const fixed = await sql('candidates/con01-fixed-assembly-activation-check.sql')
    const login = (await sql('candidates/con01-s3-assembler-activation-check.sql')).replace(":'login'", '$1')
    const holds = async () => {
      const current = await client.query<{ what: string }>(fixed)
      const unadmitted = await client.query<{ what: string }>(login, ['sophia_unadmitted_funding_fixture'])
      return [current, unadmitted].map(({ rows }) => rows.map(({ what }) => what).toSorted())
    }
    const baseline = await holds()
    assert.deepEqual(baseline[0], [])
    assert.ok(baseline[1]?.length && baseline[1].every((hold) => !hold.startsWith('semantic:')))
    const oldQueue = await client.query<{ definition: string }>(
      'SELECT pg_get_functiondef($1::regprocedure) AS definition',
      [queue],
    )
    const oldDefinition = oldQueue.rows[0]?.definition
    assert.ok(oldDefinition)

    const expectHold = async (mutation: string, reason: string) => {
      await client.query('BEGIN')
      try {
        await client.query(mutation)
        for (const [index, review] of (await holds()).entries())
          assert.ok(review.includes(reason), `${index}: expected ${reason}, received ${review.join(' | ')}`)
      } finally {
        await client.query('ROLLBACK')
      }
      assert.deepEqual(await holds(), baseline)
    }

    await expectHold(
      'ALTER TABLE sophia.creative_flow_operations ADD COLUMN live_work_id uuid',
      storage + 'creative_flow_live_payer',
    )
    await client.query(await sql('migrations/0194_creative_flow_live_funding.sql'))
    assert.deepEqual(await holds(), baseline)

    for (const [mutation, reason] of [
      [oldDefinition, 'semantic: function definition or owner changed: ' + queue],
      [
        'GRANT EXECUTE ON FUNCTION sophia.creative_flow_claim_core(uuid,uuid,text,boolean) TO sophia_api',
        'required: function ACL changed: sophia.creative_flow_claim_core(uuid,uuid,text,boolean) / sophia_api',
      ],
      [
        'ALTER FUNCTION sophia.queue_creative_flow_live(uuid,text,jsonb) OWNER TO sophia_api',
        'semantic: function definition or owner changed: sophia.queue_creative_flow_live(uuid,text,jsonb)',
      ],
      ['ALTER TABLE sophia.creative_flow_live_payer DISABLE ROW LEVEL SECURITY', storage + 'creative_flow_live_payer'],
      [
        'GRANT SELECT ON sophia.creative_flow_live_stage_grants TO sophia_worker',
        storage + 'creative_flow_live_stage_grants',
      ],
      [
        'ALTER TABLE sophia.creative_flow_live_stage_grants DROP CONSTRAINT creative_flow_live_stage_grants_check',
        storage + 'creative_flow_live_stage_grants',
      ],
      [
        'ALTER TABLE sophia.creative_flow_live_payer DISABLE TRIGGER creative_flow_live_payer_enrollment',
        trigger + 'creative_flow_live_payer.creative_flow_live_payer_enrollment',
      ],
      [
        'ALTER TABLE sophia.api_connections DISABLE TRIGGER creative_flow_live_payer_connection',
        trigger + 'api_connections.creative_flow_live_payer_connection',
      ],
      [
        'DROP INDEX sophia.creative_flow_live_work_once',
        'semantic: Creative Flow index changed: creative_flow_operations.creative_flow_live_work_once',
      ],
      [
        'CREATE INDEX extra_funding ON sophia.creative_flow_live_payer(revoked_at)',
        'semantic: unexpected Creative Flow funding index: creative_flow_live_payer.extra_funding',
      ],
    ] as const)
      await expectHold(mutation, reason)
  } finally {
    await client.end()
    await db.drop()
  }
})
