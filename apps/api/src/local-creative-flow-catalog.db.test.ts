import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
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

test('Finch qualifies 0206 only with the exact Ask delivery resolver and complete sender grants', async (t) => {
  const db = await createTestDatabase(undefined, { assembler: false, throughMigration: '0205' })
  const owner = new pg.Client(db.ownerUrl)
  const api = new pg.Pool({ connectionString: db.apiUrl, max: 1 })
  const sender = 'sophia_creative_flow_ask_sender'
  const otherLogins = [
    [
      'sophia_creative_flow_viewer',
      ['sophia.resolve_managed_explore_preview(text)', 'sophia.mark_managed_explore_preview_served(text)'],
    ],
    [
      'sophia_creative_flow_research_sender',
      [
        'sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)',
        'sophia.record_creative_flow_research_metered_response(uuid,jsonb)',
      ],
    ],
    [
      'sophia_creative_flow_finch_sender',
      [
        'sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)',
        'sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)',
        'sophia.record_creative_flow_finch_outcome(uuid,jsonb)',
      ],
    ],
  ] as const
  const createdRoles: string[] = []
  const resolver = 'sophia.resolve_creative_flow_ask_delivery(uuid,uuid,uuid,uuid,text,uuid,text)'
  const legacy = [
    'sophia.read_creative_flow_live_ask_authorization(uuid,uuid,text)',
    'sophia.claim_creative_flow_live_ask(uuid,uuid,text)',
    'sophia.authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid)',
    'sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)',
  ].join(', ')
  const ready = () =>
    assertLocalCreativeFlowDatabase(
      api,
      { nativeInteractive: true, nativeInteractiveRevision: true },
      { sourcedExplore: true, creativeFlowLiveResearch: true },
    )
  const deny = () => assert.rejects(ready, /exact 0206 Ask delivery profile/)
  t.after(async () => {
    for (const role of createdRoles) await owner.query(`DROP OWNED BY ${role}; DROP ROLE ${role}`)
    await owner.end()
    await api.end()
    await db.drop()
  })
  await owner.connect()
  await owner.query(`SET search_path=pg_catalog; CREATE ROLE ${sender} LOGIN NOINHERIT`)
  createdRoles.push(sender)
  await ready()
  await owner.query(`GRANT USAGE ON SCHEMA sophia TO ${sender}; GRANT EXECUTE ON FUNCTION ${legacy} TO ${sender}`)
  await ready()
  await owner.query(await readFile('db/migrations/0206_creative_flow_ask_delivery.sql', 'utf8'))
  await deny()
  await owner.query(`REVOKE EXECUTE ON FUNCTION ${legacy} FROM ${sender}; REVOKE USAGE ON SCHEMA sophia FROM ${sender}`)
  await ready()
  const { rows } = await owner.query<{ name: string; allowed: boolean }>(
    `SELECT name,has_function_privilege(name,$1,'EXECUTE') AS allowed
     FROM unnest(ARRAY['sophia_api','sophia_worker','public','sophia_creative_flow_ask_sender']) name`,
    [resolver],
  )
  assert.ok(rows.every(({ allowed }) => !allowed))
  await owner.query(`GRANT USAGE ON SCHEMA sophia TO ${sender}; GRANT EXECUTE ON FUNCTION ${resolver} TO ${sender}`)
  await deny()
  await owner.query(`GRANT EXECUTE ON FUNCTION ${legacy} TO ${sender}`)
  await ready()
  for (const [login, routines] of otherLogins) {
    await owner.query(`CREATE ROLE ${login} LOGIN NOINHERIT`)
    createdRoles.push(login)
    await owner.query(`GRANT USAGE ON SCHEMA sophia TO ${login};
      GRANT EXECUTE ON FUNCTION ${routines.join(', ')} TO ${login}`)
  }
  await ready()
  await assert.rejects(() => assertLocalCreativeFlowDatabase(api), /exact 0206 Ask delivery profile/)
  const { rows: definitions } = await owner.query<{ definition: string }>(
    'SELECT pg_get_functiondef($1::regprocedure) AS definition',
    [resolver],
  )
  const original = definitions[0]?.definition
  assert.ok(original)
  const changedBody = original.replace('RETURN operation;', 'RETURN NULL;')
  assert.notEqual(changedBody, original)
  const superseded = original.replace(
    '(length(p_request_key) BETWEEN 1 AND 160)',
    () => `(p_request_key COLLATE "C" ~ '^[!-~]{1,160}$')`,
  )
  assert.equal(
    createHash('sha256').update(superseded).digest('hex'),
    '7fe9050c82c1513d89d735278e7b7b584e3964a6b40dd6d5b2fdd0a549de1722',
  )
  const alias = 'superseded_ask_delivery'
  for (const [change, restore] of [
    [changedBody, original],
    [superseded, original],
    [
      superseded.replace('resolve_creative_flow_ask_delivery', alias),
      `DROP FUNCTION sophia.${alias}(uuid,uuid,uuid,uuid,text,uuid,text)`,
    ],
    [`ALTER FUNCTION ${resolver} SECURITY INVOKER`, `ALTER FUNCTION ${resolver} SECURITY DEFINER`],
    [
      `ALTER FUNCTION ${resolver} RENAME TO unreviewed_ask_delivery`,
      'ALTER FUNCTION sophia.unreviewed_ask_delivery(uuid,uuid,uuid,uuid,text,uuid,text) RENAME TO resolve_creative_flow_ask_delivery',
    ],
    [
      'CREATE FUNCTION sophia.resolve_creative_flow_ask_delivery(uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT $1 $$',
      'DROP FUNCTION sophia.resolve_creative_flow_ask_delivery(uuid)',
    ],
    [
      `GRANT EXECUTE ON FUNCTION ${resolver} TO ${sender} WITH GRANT OPTION`,
      `REVOKE GRANT OPTION FOR EXECUTE ON FUNCTION ${resolver} FROM ${sender}`,
    ],
    ...['PUBLIC', 'sophia_api', 'sophia_worker'].map(
      (role) =>
        [
          `GRANT EXECUTE ON FUNCTION ${resolver} TO ${role}`,
          `REVOKE EXECUTE ON FUNCTION ${resolver} FROM ${role}`,
        ] as const,
    ),
  ] as const) {
    await owner.query(change)
    try {
      await deny()
    } finally {
      await owner.query(restore)
    }
    await ready()
  }
})
