import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import pg from 'pg'
import { createTestDatabase } from '@sophia/test-support'
import { assertLocalCreativeFlowDatabase } from './local-creative-flow.ts'
import { signedCreativeFlowFailure } from './signed-creative-flow.ts'

test('Finch startup accepts complete 0201 and holds partial sourced Explore catalogs and drift', async (t) => {
  const db = await createTestDatabase(undefined, { assembler: false, throughMigration: '0200' })
  const owner = new pg.Client(db.ownerUrl)
  const api = new pg.Pool({ connectionString: db.apiUrl })
  t.after(async () => {
    await owner.end()
    await api.end()
    await db.drop()
  })
  await owner.connect()
  await owner.query('SET search_path=pg_catalog')

  const startup = () => assertLocalCreativeFlowDatabase(api)
  async function holds(change: string, restore: string) {
    await owner.query(change)
    try {
      await assert.rejects(startup, /exact 0201 sourced Explore profile/)
    } finally {
      await owner.query(restore)
    }
    await startup()
  }

  await startup()
  await holds(
    'CREATE TABLE sophia.native_sourced_explore_inputs (id uuid)',
    'DROP TABLE sophia.native_sourced_explore_inputs',
  )
  await owner.query(
    await readFile(new URL('../../../db/migrations/0201_native_sourced_explore.sql', import.meta.url), 'utf8'),
  )
  await startup()

  for (const [change, restore] of [
    [
      'ALTER FUNCTION sophia.managed_explore_version_entry(sophia.managed_explore_versions,uuid) SET statement_timeout=1000',
      'ALTER FUNCTION sophia.managed_explore_version_entry(sophia.managed_explore_versions,uuid) RESET statement_timeout',
    ],
    [
      'GRANT SELECT (source_id) ON sophia.native_sourced_explore_inputs TO sophia_api',
      'REVOKE SELECT (source_id) ON sophia.native_sourced_explore_inputs FROM sophia_api',
    ],
    [
      'ALTER TABLE sophia.native_sourced_explore_inputs DISABLE TRIGGER ALL',
      'ALTER TABLE sophia.native_sourced_explore_inputs ENABLE TRIGGER ALL',
    ],
    [
      'CREATE INDEX extra_sourced_inputs ON sophia.native_sourced_explore_inputs(source_id)',
      'DROP INDEX sophia.extra_sourced_inputs',
    ],
  ] as const)
    await holds(change, restore)
})

test('Finch simulation accepts the exact 0202 continuation and holds an old Ask writer in the new catalog', async (t) => {
  const db = await createTestDatabase(undefined, { assembler: false, throughMigration: '0201' })
  const owner = new pg.Client(db.ownerUrl)
  const api = new pg.Pool({ connectionString: db.apiUrl })
  t.after(async () => {
    await owner.end()
    await api.end()
    await db.drop()
  })
  await owner.connect()
  await owner.query('SET search_path=pg_catalog')
  const startup = () => assertLocalCreativeFlowDatabase(api)
  await startup()

  const { rows } = await owner.query<{ body: string }>('SELECT pg_get_functiondef($1::regprocedure) AS body', [
    'sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)',
  ])
  const legacy = rows[0]?.body
  assert.ok(legacy)
  await owner.query(
    await readFile(new URL('../../../db/migrations/0202_creative_flow_live_ask_metering.sql', import.meta.url), 'utf8'),
  )
  await startup()
  await owner.query(legacy)
  await assert.rejects(startup, /exact 0202 Ask metering profile/)
})

test('Finch and signed startup qualify 0203 only over 0202 and refuse drift in the eligibility boundary', async (t) => {
  const db = await createTestDatabase(undefined, { assembler: false, throughMigration: '0201' })
  const owner = new pg.Client(db.ownerUrl)
  const api = new pg.Pool({ connectionString: db.apiUrl })
  t.after(async () => {
    await owner.end()
    await api.end()
    await db.drop()
  })
  await owner.connect()
  await owner.query('SET search_path=pg_catalog')
  const signature = 'sophia.read_native_sourced_explore_eligibility(uuid,uuid,uuid,uuid,text,uuid,uuid)'
  const apply = async (name: string) =>
    owner.query(await readFile(new URL(`../../../db/migrations/${name}.sql`, import.meta.url), 'utf8'))
  const signed = () => signedCreativeFlowFailure(api, { sourcedExplore: true })
  async function ready() {
    await assertLocalCreativeFlowDatabase(api)
    assert.equal(await signed(), undefined)
  }
  async function holds() {
    await assert.rejects(() => assertLocalCreativeFlowDatabase(api), /exact 0203 sourced eligibility profile/)
    assert.match((await signed()) ?? '', /SOPHIA_SOURCED_EXPLORE requires the sourced Explore catalog/)
  }

  await ready()
  await apply('0203_native_sourced_eligibility')
  await holds()
  await owner.query(`DROP FUNCTION ${signature}`)
  await apply('0202_creative_flow_live_ask_metering')
  await ready()
  await apply('0203_native_sourced_eligibility')
  await ready()

  const release = 'sophia.native_interactive_source_releases'
  const shaCheck = 'native_interactive_source_releases_source_sha256_check'
  const constraint = await owner.query<{ body: string }>(
    'SELECT pg_get_constraintdef(oid) AS body FROM pg_constraint WHERE conrelid=$1::regclass AND conname=$2',
    [release, shaCheck],
  )
  const constraintBody = constraint.rows[0]?.body
  assert.ok(constraintBody)
  const definition = await owner.query<{ body: string }>('SELECT pg_get_functiondef($1::regprocedure) AS body', [
    signature,
  ])
  const reviewed = definition.rows[0]?.body
  assert.ok(reviewed)
  for (const [change, restore] of [
    [
      reviewed.replace('read_native_sourced_explore_eligibility', 'unreviewed_report_read'),
      'DROP FUNCTION sophia.unreviewed_report_read(uuid,uuid,uuid,uuid,text,uuid,uuid)',
    ],
    [`ALTER FUNCTION ${signature} VOLATILE`, `ALTER FUNCTION ${signature} STABLE`],
    [
      `ALTER FUNCTION ${signature} RENAME TO displaced_eligibility`,
      'ALTER FUNCTION sophia.displaced_eligibility(uuid,uuid,uuid,uuid,text,uuid,uuid) RENAME TO read_native_sourced_explore_eligibility',
    ],
    [`GRANT EXECUTE ON FUNCTION ${signature} TO PUBLIC`, `REVOKE EXECUTE ON FUNCTION ${signature} FROM PUBLIC`],
    [
      `GRANT EXECUTE ON FUNCTION ${signature} TO sophia_worker`,
      `REVOKE EXECUTE ON FUNCTION ${signature} FROM sophia_worker`,
    ],
    [
      'ALTER FUNCTION sophia.read_native_interactive_preflight(uuid,boolean) STABLE',
      'ALTER FUNCTION sophia.read_native_interactive_preflight(uuid,boolean) VOLATILE',
    ],
    [
      'GRANT SELECT (source_id) ON sophia.native_interactive_source_releases TO sophia_api',
      'REVOKE SELECT (source_id) ON sophia.native_interactive_source_releases FROM sophia_api',
    ],
    [
      `CREATE TRIGGER extra_release_guard BEFORE DELETE ON ${release}
        FOR EACH ROW EXECUTE FUNCTION sophia.guard_native_interactive_authority()`,
      `DROP TRIGGER extra_release_guard ON ${release}`,
    ],
    [
      `ALTER TABLE ${release} DROP CONSTRAINT ${shaCheck}`,
      `ALTER TABLE ${release} ADD CONSTRAINT ${shaCheck} ${constraintBody}`,
    ],
  ] as const) {
    await owner.query(change)
    try {
      await holds()
    } finally {
      await owner.query(restore)
    }
    await ready()
  }
})

test('Finch and signed startup qualify exact 0204 Research metering and isolate the sender grants', async (t) => {
  const db = await createTestDatabase(undefined, { assembler: false, throughMigration: '0203' })
  const owner = new pg.Client(db.ownerUrl)
  const api = new pg.Pool({ connectionString: db.apiUrl })
  t.after(async () => {
    await owner.end()
    await api.end()
    await db.drop()
  })
  await owner.connect()
  await owner.query('SET search_path=pg_catalog')
  const claim = 'sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)'
  const receipt = 'sophia.record_creative_flow_research_metered_response(uuid,jsonb)'
  const ledger = 'sophia.end_research_reservation(uuid,uuid,text,numeric,jsonb,text)'
  const signed = () => signedCreativeFlowFailure(api, { sourcedExplore: true, creativeFlowLiveResearch: true })
  async function ready() {
    await assertLocalCreativeFlowDatabase(api)
    assert.equal(await signed(), undefined)
  }
  async function holds() {
    await assert.rejects(() => assertLocalCreativeFlowDatabase(api), /exact 0204 Research metering profile/)
    assert.match((await signed()) ?? '', /requires the exact metered Research catalog/)
  }

  await ready()
  await owner.query('CREATE TABLE sophia.creative_flow_research_meter_policies (policy_sha256 text)')
  await holds()
  await owner.query('DROP TABLE sophia.creative_flow_research_meter_policies')
  const definition = await owner.query<{ body: string }>('SELECT pg_get_functiondef($1::regprocedure) AS body', [
    ledger,
  ])
  const legacy = definition.rows[0]?.body
  assert.ok(legacy)
  await owner.query(await readFile('db/migrations/0204_creative_flow_research_settlement.sql', 'utf8'))
  await ready()
  const metered = await owner.query<{ body: string }>('SELECT pg_get_functiondef($1::regprocedure) AS body', [ledger])
  const meteredBody = metered.rows[0]?.body
  assert.ok(meteredBody)
  for (const [change, restore] of [
    [legacy, meteredBody],
    [
      'ALTER FUNCTION sophia.runtime_research_context(bytea,text,text,jsonb) SET statement_timeout=1000',
      'ALTER FUNCTION sophia.runtime_research_context(bytea,text,text,jsonb) RESET statement_timeout',
    ],
    [
      'ALTER FUNCTION sophia.research_scope_of(bytea,text,text,jsonb,boolean) SET statement_timeout=1000',
      'ALTER FUNCTION sophia.research_scope_of(bytea,text,text,jsonb,boolean) RESET statement_timeout',
    ],
    [`GRANT EXECUTE ON FUNCTION ${claim} TO sophia_api`, `REVOKE EXECUTE ON FUNCTION ${claim} FROM sophia_api`],
    [`GRANT EXECUTE ON FUNCTION ${receipt} TO PUBLIC`, `REVOKE EXECUTE ON FUNCTION ${receipt} FROM PUBLIC`],
    [
      'ALTER TABLE sophia.research_reservations DISABLE TRIGGER creative_flow_research_settlement_guard',
      'ALTER TABLE sophia.research_reservations ENABLE TRIGGER creative_flow_research_settlement_guard',
    ],
  ] as const) {
    await owner.query(change)
    try {
      await holds()
    } finally {
      await owner.query(restore)
    }
    await ready()
  }

  const sender = 'finch_meter_sender_' + randomBytes(6).toString('hex')
  await owner.query(`CREATE ROLE ${sender} LOGIN`)
  try {
    await owner.query(`GRANT USAGE ON SCHEMA sophia TO ${sender}`)
    await owner.query(`GRANT EXECUTE ON FUNCTION ${claim} TO ${sender}`)
    await holds()
    await owner.query(`GRANT EXECUTE ON FUNCTION ${receipt} TO ${sender}`)
    assert.equal(await signed(), undefined)
    await assert.rejects(() => assertLocalCreativeFlowDatabase(api), /exact 0204 Research metering profile/)
    await owner.query(`GRANT EXECUTE ON FUNCTION ${receipt} TO ${sender} WITH GRANT OPTION`)
    await holds()
  } finally {
    await owner.query(`DROP OWNED BY ${sender}`)
    await owner.query(`DROP ROLE ${sender}`)
  }
  await ready()
})

test('Finch qualifies the exact owner-only 0205 delta and holds partial install or related catalog drift', async (t) => {
  const db = await createTestDatabase(undefined, { assembler: false, throughMigration: '0204' })
  const owner = new pg.Client(db.ownerUrl)
  const api = new pg.Pool({ connectionString: db.apiUrl, max: 1 })
  t.after(async () => {
    await owner.end()
    await api.end()
    await db.drop()
  })
  await owner.connect()
  await owner.query('SET search_path=pg_catalog')
  const ready = () => assertLocalCreativeFlowDatabase(api)
  const denied = /exact 0205 Finch metering profile/

  await ready()
  await owner.query('CREATE TABLE sophia.creative_flow_finch_policies (id uuid)')
  await assert.rejects(ready, denied)
  await owner.query('DROP TABLE sophia.creative_flow_finch_policies')
  await ready()
  await owner.query(await readFile('db/migrations/0205_creative_flow_finch_metering.sql', 'utf8'))
  await ready()

  const cutoff = 'ALTER TABLE sophia.creative_flow_finch_policies'
  const constraint = 'creative_flow_finch_policies_expires_at_check'
  const setCutoff = (hour: string) =>
    `${cutoff} DROP CONSTRAINT ${constraint}, ADD CONSTRAINT ${constraint} ` +
    `CHECK (isfinite(expires_at) AND expires_at <= TIMESTAMPTZ '2027-01-10 ${hour}:00:00+00')`
  for (const [timezone, dateStyle] of [
    ['Europe/Rome', 'ISO, DMY'],
    ['UTC', 'SQL, DMY'],
  ]) {
    await api.query("SELECT set_config('TimeZone',$1,false),set_config('DateStyle',$2,false)", [timezone, dateStyle])
    await ready()
    await owner.query(setCutoff('01'))
    try {
      await assert.rejects(ready, denied)
    } finally {
      await owner.query(setCutoff('00'))
    }
    await ready()
    const { rows } = await api.query(
      "SELECT current_setting('TimeZone') AS timezone, current_setting('DateStyle') AS date_style",
    )
    assert.deepEqual(rows, [{ timezone, date_style: dateStyle }])
  }

  for (const [change, restore] of [
    [
      'ALTER FUNCTION sophia.creative_flow_finch_scope(bytea,text,text,jsonb) SET statement_timeout=1000',
      'ALTER FUNCTION sophia.creative_flow_finch_scope(bytea,text,text,jsonb) RESET statement_timeout',
    ],
    [
      'ALTER FUNCTION sophia.native_interactive_revision_tool_digest() VOLATILE',
      'ALTER FUNCTION sophia.native_interactive_revision_tool_digest() IMMUTABLE',
    ],
    [
      'ALTER TABLE sophia.jobs DISABLE TRIGGER creative_flow_finch_close_job',
      'ALTER TABLE sophia.jobs ENABLE TRIGGER creative_flow_finch_close_job',
    ],
    [
      'GRANT SELECT (run_id) ON sophia.creative_flow_finch_sends TO sophia_api',
      'REVOKE SELECT (run_id) ON sophia.creative_flow_finch_sends FROM sophia_api',
    ],
  ] as const) {
    await owner.query(change)
    try {
      await assert.rejects(ready, denied)
    } finally {
      await owner.query(restore)
    }
    await ready()
  }
})
