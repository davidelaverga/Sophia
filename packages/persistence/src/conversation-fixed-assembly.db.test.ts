// 0084 (FND-B-ASK-ALTERNATIVE-01): a reply's context through the fixed claim-bound readers, read by the worker's own login,
// which can be no assembler. The real API and worker logins and functions, the real Ask, dispatch and assembleReply;
// owner-run setup only for what no runtime path writes (a mode switch, a lapsed lease, a removed member). Each refusal is
// asserted at the worker's own connection: no role it may assume, no claim it did not begin in the same transaction, no
// actor or project of its own, no relation a temporary table of its own could stand in for. And (#487 P1) no session
// that assumed the assembler before the owner's cutover may outlive it into the fixed mode: enable waits for it to close.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { after, before, describe, it, type TestContext } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import type { MissionProposalRequest } from '@sophia/contracts'
import { readMissionContextFixed } from './mission-context.ts'
import { createTestDatabase, registerRuntime, seedProject, type TestDatabase } from '@sophia/test-support'
import {
  assembleReply,
  recordPayload,
  renderBound,
  renderFixed,
  type AssemblyLimits,
  type Binding,
} from './conversation-assembly.ts'
import {
  decideMissionChange,
  previewMissionWithdrawal,
  proposeMissionChange,
  recordMissionEntry,
  saveRoomMissionEntry,
  submitContribution,
  sendConversationMessage,
  shownReach,
  startConversation,
  withActor,
  withdrawConversationMessage,
  withdrawMissionEntry,
} from './index.ts'

const A = randomUUID() // admin
const E = randomUUID() // editor who asks
const B = randomUUID() // editor
const ROUTE = 'route-test'
const ROLE = 'sophia_conversation_assembler'
/** Local test values (checkedLimits' rules): not live configuration. */
const LIMITS: AssemblyLimits = {
  leaseMs: 6_000,
  deadlineMs: 2_000,
  connectMs: 1_000,
  statementTimeoutMs: 1_000,
  lockTimeoutMs: 500,
  idleInTransactionMs: 1_000,
  connectionCheckMs: 500,
}

interface World {
  db: TestDatabase
  owner: pg.Pool
  api: pg.Pool
  worker: pg.Pool
}

async function open(assembler: boolean, throughMigration?: string): Promise<World> {
  const db = await createTestDatabase(undefined, { assembler, ...(throughMigration && { throughMigration }) })
  return {
    db,
    owner: new pg.Pool({ connectionString: db.ownerUrl, max: 2 }),
    api: new pg.Pool({ connectionString: db.apiUrl, max: 2 }),
    worker: new pg.Pool({ connectionString: db.workerUrl, max: 2 }),
  }
}

async function close(w: World) {
  await Promise.all([w.owner.end(), w.api.end(), w.worker.end()])
  await w.db.drop()
}

/** One connection of `url`'s login, used and closed: the worker's own, or the login route's. */
async function asLogin<T>(url: string, run: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const pool = new pg.Pool({ connectionString: url, max: 1 })
  const c = await pool.connect()
  try {
    return await run(c)
  } finally {
    c.release(true)
    await pool.end()
  }
}

/** The worker's own login: everything the fixed mode lets it do, it does through this. */
const asWorker = <T>(w: World, run: (c: pg.PoolClient) => Promise<T>) => asLogin(w.db.workerUrl, run)

const check = (name: string) => readFileSync(new URL(`../../../db/candidates/${name}`, import.meta.url), 'utf8')
/** The login route's Q13 activation check (unchanged), for one login; and the fixed mode's own. */
const LOGIN_CHECK = check('con01-s3-assembler-activation-check.sql').replace(":'login'", '$1')
const FIXED_CHECK = check('con01-fixed-assembly-activation-check.sql')

/** An activation check's holds, read as the owner with search_path pg_catalog, as each check requires. */
async function holds(w: World, sql: string, args: unknown[] = []): Promise<string[]> {
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    return (await c.query<{ what: string }>(sql, args)).rows.map((r) => r.what)
  } finally {
    c.release(true)
  }
}

const enable = (w: World) => w.owner.query('SELECT sophia.conversation_enable_fixed_assembly() AS on')
const markCutover = (c: pg.Pool | pg.Client) => c.query('SELECT sophia.conversation_mark_fixed_assembly_cutover()')

/** Login sessions of this database that may be the assembler by enable's rule: no superuser's, begun by the cutover. */
async function unsettled(w: World): Promise<number[]> {
  const { rows } = await w.owner.query<{ pid: number }>(
    `SELECT s.pid FROM pg_stat_activity s, sophia.conversation_fixed_assembly_cutover c
      WHERE s.datid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND s.pid<>pg_backend_pid()
        AND s.usesysid IS NOT NULL AND NOT coalesce((SELECT rolsuper FROM pg_roles WHERE oid=s.usesysid), false)
        AND s.backend_start<=c.marked_at ORDER BY s.pid`,
  )
  return rows.map((r) => r.pid)
}

/** Until `done`, within 5 s: a closed client's backend leaves pg_stat_activity shortly after, not at once. */
async function until(done: () => Promise<boolean>) {
  for (const stop = Date.now() + 5_000; !(await done()); await delay(50))
    if (Date.now() > stop) assert.fail('not settled within 5 s')
}

/**
 * The owner's cutover, then what enable waits for: this fixture's API and worker pools, opened before it, close
 * voluntarily and open again. Nothing is terminated; a session they do not own (`keep`) is left as it is.
 */
async function cutover(w: World, keep: number[] = []) {
  await markCutover(w.owner)
  await Promise.all([w.api.end(), w.worker.end()])
  w.api = new pg.Pool({ connectionString: w.db.apiUrl, max: 2 })
  w.worker = new pg.Pool({ connectionString: w.db.workerUrl, max: 2 })
  await until(async () => JSON.stringify(await unsettled(w)) === JSON.stringify(keep))
}
const admitted = async (w: World) =>
  (await w.owner.query<{ v: boolean }>('SELECT sophia.conversation_assembler_admitted() AS v')).rows[0]?.v

/** A project with conversations on, a ready runtime offering the conversation role, and a grant naming E. */
async function project(w: World) {
  const { projectId } = await seedProject(w.db.ownerUrl, { admin: A, editors: [E, B] })
  await w.owner.query("SELECT sophia.set_conversation_settings($1,'enabled','fnd-b-ask-alternative-test')", [projectId])
  const rt = await registerRuntime(w.db.ownerUrl, { projectId, admin: A, runtimeUnitId: 'sophia-runtime-test' })
  const hash = createHash('sha256').update(rt.token).digest()
  const bridge = randomUUID()
  const call = (op: string, body: unknown) =>
    w.api.query(`SELECT sophia.runtime_${op}($1,$2,$3,$4::jsonb) AS v`, [hash, rt.runtimeUnitId, bridge, body])
  await call('hello', {
    protocolVersion: 1,
    roles: [{ id: 'sophia-conversation-v1', route: ROUTE, presetDigest: 'synthetic' }],
  })
  await call('record_ready', { state: 'ready', reason: null, unrecovered: [] })
  await w.owner.query('SELECT sophia.conversation_new_lineage($1,$2::jsonb)', [
    projectId,
    {
      unit: 'calls_tokens',
      routeId: ROUTE,
      credentialRef: 'synthetic-credential-ref',
      ownerResourceRef: 'synthetic-owner-resource-ref',
      approvalRef: `fnd-b-ask-alternative-${randomUUID()}`,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      maxCallsPerReply: 2,
      totalCallCap: 10,
      replyTokenCap: 100_000,
      totalTokenCap: 500_000,
      subjects: [E],
    },
  ])
  return projectId
}

/** A proposal by `actor`, which A accepts, rejects, or leaves waiting. */
async function propose(
  w: World,
  projectId: string,
  actor: string,
  write: MissionProposalRequest,
  decision: 'accept' | 'reject' | null = 'accept',
) {
  const r = await withActor(w.api, actor, 'write', (c) => proposeMissionChange(c, projectId, randomUUID(), write))
  assert.ok(r.decisionId)
  if (decision !== null)
    await withActor(w.api, A, 'write', (c) =>
      decideMissionChange(c, projectId, r.decisionId ?? '', randomUUID(), {
        decision,
        expectedRevision: r.decisionRevision ?? 1,
      }),
    )
}

/**
 * Records every compiler read: a mission, a constraint, a lesson, a pending and a rejected proposal (the decided list),
 * E's current note and a note E withdrew (the history).
 */
async function ledger(w: World, projectId: string) {
  await propose(w, projectId, A, { kind: 'mission', statement: 'Ship the map first', purpose: 'People find places' })
  await propose(w, projectId, A, { kind: 'constraint', statement: 'Map before list' })
  await propose(w, projectId, A, { kind: 'lesson', statement: 'Ask before building' })
  await propose(w, projectId, E, { kind: 'constraint', statement: 'Briefs stay on one page' }, null)
  await propose(w, projectId, E, { kind: 'constraint', statement: 'Drop the list view' }, 'reject')
  await withActor(w.api, E, 'write', (c) =>
    recordMissionEntry(c, projectId, randomUUID(), {
      kind: 'observation',
      epistemic: 'reported',
      text: 'Pins load slowly',
    }),
  )
  const old = await withActor(w.api, E, 'write', (c) =>
    recordMissionEntry(c, projectId, randomUUID(), { kind: 'observation', epistemic: 'reported', text: 'Old guess' }),
  )
  const entryId = old.entryId ?? assert.fail('a note')
  const preview = await withActor(w.api, E, 'read', (c) => previewMissionWithdrawal(c, projectId, entryId))
  await withActor(w.api, E, 'write', (c) =>
    withdrawMissionEntry(c, projectId, entryId, randomUUID(), shownReach(preview)),
  )
}

/** E asks Sophia, after a short exchange, through the API login's functions. */
async function ask(w: World, projectId: string) {
  const first = await withActor(w.api, E, 'write', (c) =>
    startConversation(c, projectId, randomUUID(), { title: 'Ask', text: 'Opening.', askSophia: false }, 'E'),
  )
  await withActor(w.api, B, 'write', (c) =>
    sendConversationMessage(c, first.conversationId, randomUUID(), { text: 'B adds a detail.', askSophia: false }, 'B'),
  )
  const asked = await withActor(w.api, E, 'write', (c) =>
    sendConversationMessage(c, first.conversationId, randomUUID(), { text: 'A question.', askSophia: true }, 'E'),
  )
  assert.ok(asked.replyId)
  return { projectId, conversationId: first.conversationId, askId: asked.messageId, replyId: asked.replyId }
}

const reply = async (w: World, replyId: string) =>
  (
    await w.owner.query<{ state: string; reason: string | null }>(
      'SELECT state,reason FROM sophia.conversation_replies WHERE id=$1',
      [replyId],
    )
  ).rows[0]

/** One worker dispatch of the reply's create: the outbox leased as the claim does, then the worker's function. */
async function dispatch(w: World, s: { projectId: string; replyId: string }) {
  await w.owner.query(
    "UPDATE sophia.outbox SET available_at=now() WHERE conversation_reply_id=$1 AND destination='native.create'",
    [s.replyId],
  )
  const lease = randomUUID()
  const row = (
    await w.owner.query<{ id: string }>(
      `UPDATE sophia.outbox SET state='dispatching',lease_owner='test-worker',lease_token=$3,
        lease_until=clock_timestamp()+interval '30 seconds',attempts=attempts+1
       WHERE project_id=$1 AND conversation_reply_id=$2 AND destination='native.create' AND state='pending' RETURNING id`,
      [s.projectId, s.replyId, lease],
    )
  ).rows[0]
  assert.ok(row, 'a pending create')
  return (
    await w.worker.query<{ v: { result: string; reason?: string } }>(
      'SELECT sophia.dispatch_runtime_outbox($1,$2,$3) AS v',
      [s.projectId, row.id, lease],
    )
  ).rows[0]?.v
}

interface Claim {
  replyId: string
  attempt: number
  token: string
}

/** A claim taken through the entry point, committed, as assembleReply's first transaction takes it. */
async function claimAs(c: pg.PoolClient, replyId: string, asAssembler: boolean, leaseMs = 60_000): Promise<Claim> {
  await c.query('BEGIN')
  if (asAssembler) await c.query(`SET LOCAL ROLE ${ROLE}`)
  const v = (
    await c.query<{ v: { verdict: string; attempt: number; token: string } }>(
      'SELECT sophia.conversation_assembly_claim($1, $2) AS v',
      [replyId, leaseMs],
    )
  ).rows[0]?.v
  await c.query('COMMIT')
  assert.equal(v?.verdict, 'claimed')
  return { replyId, attempt: v.attempt, token: v.token }
}

/** BEGIN REPEATABLE READ and the claim's begin: begin's binding, as conversation-assembly reads it. */
async function begin(c: pg.PoolClient, k: Claim, asAssembler: boolean): Promise<Binding> {
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ')
  if (asAssembler) await c.query(`SET LOCAL ROLE ${ROLE}`)
  const v = (
    await c.query<{ v: Record<string, unknown> }>('SELECT sophia.conversation_assembly_begin($1,$2,$3) AS v', [
      k.replyId,
      k.attempt,
      k.token,
    ])
  ).rows[0]?.v
  assert.equal(v?.verdict, 'begun', JSON.stringify(v))
  return {
    projectId: String(v.projectId),
    conversationId: String(v.conversationId),
    askedBy: String(v.askedBy),
    messageId: String(v.messageId),
    cutoffSeq: Number(v.cutoffSeq),
    earlierCount: Number(v.earlierCount),
    window: v.window as string[],
  }
}

const PROJECT_READ = 'SELECT * FROM sophia.conversation_assembly_read_project($1,$2,$3)'

/** The worker's reader call, its rows or its refusal's SQLSTATE and message. */
async function read(c: pg.PoolClient, sql: string, args: unknown[]) {
  try {
    return { rows: (await c.query(sql, args)).rows }
  } catch (err) {
    const e = err as pg.DatabaseError
    return { code: e.code, message: e.message }
  }
}

it('passes the fixed operator check on the prior release without an A87 policy', async () => {
  const w = await open(false, '0158')
  try {
    await cutover(w)
    await enable(w)
    assert.deepEqual(await holds(w, FIXED_CHECK), [])
  } finally {
    await close(w)
  }
})

it('A103 preserves the prior A96 catalog and both checks require the complete projection', async (t) => {
  // Start at the reviewed A96/A97 catalog. The A103 migration is independent of the later precision edit.
  const w = await open(false, '0179')
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const login = 'sophia_unadmitted_fixture_login'
  const loginBaseline = await holds(w, LOGIN_CHECK, [login])
  assert.ok(loginBaseline.length > 0 && !loginBaseline.some((hold) => hold.startsWith('semantic:')))
  assert.deepEqual(await holds(w, FIXED_CHECK), [])
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const inspect = async (gate: string, args: string[] = []) =>
      (await c.query<{ what: string }>(gate, args)).rows.map(({ what }) => what)
    const fn = 'sophia.interactive_work_packet(uuid,uuid)'
    const previous = await c.query<{ definition: string }>(
      'SELECT pg_get_functiondef($1::regprocedure) AS definition',
      [fn],
    )
    await c.query(
      readFileSync(
        new URL('../../../db/migrations/0186_interactive_work_revision_projection.sql', import.meta.url),
        'utf8',
      ),
    )
    assert.deepEqual(await inspect(FIXED_CHECK), [])
    assert.deepEqual(await inspect(LOGIN_CHECK, [login]), loginBaseline)
    for (const [sql, expected] of [
      [previous.rows[0]!.definition, 'semantic: function definition or owner changed: ' + fn],
      [
        'ALTER TABLE sophia.interactive_work_questions DROP COLUMN projection_revision',
        'semantic: scoped Work columns changed: interactive_work_questions',
      ],
      [
        'ALTER TABLE sophia.interactive_work_questions ALTER COLUMN projection_revision SET DEFAULT 1',
        'semantic: scoped Work columns changed: interactive_work_questions',
      ],
      [
        'ALTER TABLE sophia.interactive_work_questions DROP CONSTRAINT interactive_work_questions_projection_revision_check',
        'semantic: scoped Work constraints changed: interactive_work_questions',
      ],
      ['GRANT EXECUTE ON FUNCTION ' + fn + ' TO PUBLIC', 'required: function ACL changed: ' + fn + ' / PUBLIC'],
    ] as const) {
      await c.query('BEGIN')
      try {
        await c.query(sql)
        assert.ok((await inspect(FIXED_CHECK)).includes(expected), 'fixed: ' + expected)
        assert.ok((await inspect(LOGIN_CHECK, [login])).includes(expected), 'login: ' + expected)
      } finally {
        await c.query('ROLLBACK')
      }
      assert.deepEqual(await inspect(FIXED_CHECK), [])
      assert.deepEqual(await inspect(LOGIN_CHECK, [login]), loginBaseline)
    }
  } finally {
    c.release()
  }
})

const PRECISION_CATALOG_HOLD = 'semantic: mapped precision catalog incomplete or changed'
const PRECISION_READBACK = [
  'sophia.managed_explore_verified_package(sophia.managed_explore_versions,uuid)',
  'sophia.managed_explore_version_entry(sophia.managed_explore_versions,uuid)',
].map((fn) => 'semantic: function definition or owner changed: ' + fn)
const UNADMITTED_GATE_LOGIN = 'sophia_unadmitted_precision_fixture'

async function activationGateHolds(c: pg.PoolClient) {
  const fixed = await c.query<{ what: string }>(FIXED_CHECK)
  const login = await c.query<{ what: string }>(LOGIN_CHECK, [UNADMITTED_GATE_LOGIN])
  return [fixed.rows.map(({ what }) => what).toSorted(), login.rows.map(({ what }) => what).toSorted()]
}

const CREATIVE_FLOW_EXECUTION = [
  'sophia.conversation_delivery_ineligible(sophia.outbox)',
  'sophia.conversation_execution_claim(uuid,uuid,text,bigint)',
  'sophia.conversation_execution_go(uuid,uuid,text,bigint)',
  'sophia.runtime_conversation_reserve(bytea,text,text,jsonb)',
] as const
const EXECUTION_DEFINITION_HOLD = 'semantic: function definition or owner changed: '
const CREATIVE_FLOW_HELPER = 'sophia.creative_flow_check_work_command(sophia.runtime_commands,uuid)'

async function functionDefinitions(c: pg.PoolClient, signatures: readonly string[]) {
  const { rows } = await c.query<{ signature: string; definition: string }>(
    'SELECT f AS signature,pg_get_functiondef(f::regprocedure) AS definition FROM unnest($1::text[]) f ORDER BY f',
    [signatures],
  )
  return rows
}

async function assertActivationMutation(c: pg.PoolClient, baseline: string[][], sql: string, expected: string) {
  await c.query('BEGIN')
  try {
    await c.query(sql)
    for (const [index, reasons] of (await activationGateHolds(c)).entries())
      assert.ok(
        reasons.includes(expected),
        `${index === 0 ? 'fixed' : 'login'}: ${expected}. Observed ${reasons.join(', ')}`,
      )
  } finally {
    await c.query('ROLLBACK')
  }
  assert.deepEqual(await activationGateHolds(c), baseline)
}

it('keeps the historical holds and only qualifies the complete 0193 Work installation', async (t) => {
  const w = await open(false, '0186')
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const historical = await activationGateHolds(c)
    assert.deepEqual(historical[0], [])
    assert.ok(historical[1]?.length && historical[1].every((hold) => !hold.startsWith('semantic:')))
    const old = await functionDefinitions(c, CREATIVE_FLOW_EXECUTION)
    const files = [
      '0187_creative_flow_owner_ask.sql',
      '0188_creative_flow_resource_selection.sql',
      '0189_knowledge_only_source_bound_work.sql',
      '0190_creative_flow_simulated_work_ask.sql',
      '0191_creative_flow_combined_work.sql',
      '0192_creative_flow_authority_after_wait.sql',
    ]
    for (const file of files) {
      await c.query(readFileSync(new URL(`../../../db/migrations/${file}`, import.meta.url), 'utf8'))
      const actual = await activationGateHolds(c)
      for (const name of CREATIVE_FLOW_EXECUTION.slice(1, 3)) {
        const expected = EXECUTION_DEFINITION_HOLD + name
        assert.ok(
          actual.every((rows) => rows.includes(expected)),
          file + ': ' + name,
        )
      }
    }
    const beforePostWrite = await functionDefinitions(c, CREATIVE_FLOW_EXECUTION.slice(1, 3))
    await c.query(
      readFileSync(
        new URL('../../../db/migrations/0193_creative_flow_execution_postwrite_fence.sql', import.meta.url),
        'utf8',
      ),
    )
    assert.deepEqual(await activationGateHolds(c), historical)
    for (const { signature, definition } of [...old, ...beforePostWrite])
      await assertActivationMutation(c, historical, definition, EXECUTION_DEFINITION_HOLD + signature)
  } finally {
    c.release(true)
  }
})

it('both gates require the complete joined Work catalog for any later live footprint', async (t) => {
  const w = await open(false, '0194')
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const funding = await activationGateHolds(c)
    assert.deepEqual(funding[0], [])
    assert.ok(funding[1]?.includes('no such login'))
    assert.ok(funding[1]?.every((hold) => !hold.startsWith('semantic:')))
    const askDispatches =
      'semantic: Creative Flow scoped storage or authority changed: creative_flow_live_ask_dispatches'

    await assertActivationMutation(
      c,
      funding,
      'ALTER TABLE sophia.creative_flow_operations ADD COLUMN live_selection_revision text',
      askDispatches,
    )
    await assertActivationMutation(
      c,
      funding,
      'CREATE UNIQUE INDEX creative_flow_operations_project_id ON sophia.creative_flow_operations(project_id,id)',
      askDispatches,
    )

    const files = [
      '0195_creative_flow_live_work.sql',
      '0196_sourced_explore_pair.sql',
      '0197_creative_flow_live_research_preflight.sql',
      '0198_creative_flow_live_ask_completion.sql',
      '0199_sourced_explore_preview.sql',
    ]
    for (const file of files) {
      await c.query(readFileSync(new URL(`../../../db/migrations/${file}`, import.meta.url), 'utf8'))
      const actual = await activationGateHolds(c)
      if (file < '0198') {
        assert.ok(
          actual.every((rows) => rows.includes(askDispatches)),
          file,
        )
      } else {
        assert.deepEqual(actual, funding, file)
      }
    }

    const settle = 'sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)'
    const readSelection = 'sophia.read_creative_flow_live_resource_selection(uuid)'
    const research = 'sophia.start_qualified_work_research(uuid,uuid,text,text)'
    const brief = 'sophia.native_static_design_current_brief(uuid,bigint,uuid)'
    const cases = [
      [`ALTER FUNCTION ${research} OWNER TO sophia_api`, EXECUTION_DEFINITION_HOLD + research],
      [`ALTER FUNCTION ${brief} SET statement_timeout=1000`, EXECUTION_DEFINITION_HOLD + brief],
      [`ALTER FUNCTION ${settle} SET statement_timeout=1000`, EXECUTION_DEFINITION_HOLD + settle],
      [
        `GRANT EXECUTE ON FUNCTION ${settle} TO sophia_worker`,
        `required: function ACL changed: ${settle} / sophia_worker`,
      ],
      [
        `REVOKE EXECUTE ON FUNCTION ${readSelection} FROM sophia_api`,
        `required: function ACL changed: ${readSelection} / sophia_api`,
      ],
      [
        'ALTER TABLE sophia.creative_flow_live_resource_selections RENAME TO partial_live_selections',
        'semantic: Creative Flow scoped storage or authority changed: creative_flow_live_resource_selections',
      ],
      [
        'ALTER TABLE sophia.creative_flow_live_research_reviews DISABLE TRIGGER creative_flow_live_research_review_immutable',
        'semantic: Creative Flow trigger set changed: creative_flow_live_research_reviews.creative_flow_live_research_review_immutable',
      ],
      [
        'GRANT SELECT (source_sha256) ON sophia.creative_flow_live_ask_egress TO sophia_api',
        'semantic: Creative Flow scoped storage or authority changed: creative_flow_live_ask_egress',
      ],
      [
        'ALTER TABLE sophia.creative_flow_live_ask_egress DROP CONSTRAINT creative_flow_live_ask_egress_draft_sha256_check',
        'semantic: Creative Flow scoped storage or authority changed: creative_flow_live_ask_egress',
      ],
      ['ALTER TABLE sophia.creative_flow_live_ask_dispatches DISABLE ROW LEVEL SECURITY', askDispatches],
      ['ALTER TABLE sophia.creative_flow_live_ask_dispatches DISABLE TRIGGER ALL', askDispatches],
      [
        'ALTER TABLE sophia.source_objects DISABLE TRIGGER creative_flow_live_ask_source_withdrawn',
        'semantic: Creative Flow trigger set changed: source_objects.creative_flow_live_ask_source_withdrawn',
      ],
      [
        'DROP INDEX sophia.creative_flow_live_ask_egress_source',
        'semantic: Creative Flow index changed: creative_flow_live_ask_egress.creative_flow_live_ask_egress_source',
      ],
      [
        'CREATE INDEX extra_dispatch_index ON sophia.creative_flow_live_ask_dispatches(authorized_at)',
        'semantic: unexpected joined Creative Flow index: creative_flow_live_ask_dispatches.extra_dispatch_index',
      ],
      [
        'CREATE TABLE sophia.creative_flow_live_unreviewed (id uuid)',
        'semantic: unexpected Creative Flow relation: creative_flow_live_unreviewed',
      ],
    ] as const
    for (const [sql, expected] of cases) await assertActivationMutation(c, funding, sql, expected)
  } finally {
    c.release(true)
  }
})

it('both gates qualify the complete 0200 funded Research catalog and hold partial or mixed installations', async (t) => {
  const w = await open(false, '0199')
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const joined = await activationGateHolds(c)
    assert.deepEqual(joined[0], [])
    assert.ok(joined[1]?.includes('no such login'))
    assert.ok(joined[1]?.every((hold) => !hold.startsWith('semantic:')))
    const storageHold = 'semantic: Creative Flow scoped storage or authority changed: '
    const triggerHold = 'semantic: Creative Flow trigger set changed: '
    const commandTrigger = 'runtime_commands.creative_flow_research_command'
    const sender = 'sophia.claim_creative_flow_research_model_send(bytea,text,text,jsonb)'
    const scope = 'sophia.research_scope_of(bytea,text,text,jsonb,boolean)'

    await assertActivationMutation(
      c,
      joined,
      'CREATE TABLE sophia.creative_flow_research_executors (id uuid)',
      storageHold + 'creative_flow_research_sends',
    )
    await assertActivationMutation(
      c,
      joined,
      'CREATE TRIGGER creative_flow_research_command BEFORE INSERT ON sophia.runtime_commands ' +
        'FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_resource_immutable()',
      EXECUTION_DEFINITION_HOLD + sender,
    )

    const replaced = [
      'sophia.start_qualified_work_research(uuid,uuid,text,text)',
      'sophia.runtime_poll(bytea,text,text,bigint,integer)',
      'sophia.native_delivery_ineligible(sophia.outbox,sophia.goals,sophia.commands,sophia.execution_bindings,sophia.runtime_instances)',
      scope,
      'sophia.runtime_research_context(bytea,text,text,jsonb)',
      'sophia.reserve_research(uuid,uuid,text,text,text,numeric,text)',
      'sophia.research_task_funding(uuid,uuid)',
      'sophia.runtime_research_settle(bytea,text,text,jsonb)',
    ]
    const old = await functionDefinitions(c, replaced)
    assert.equal(old.length, replaced.length)
    const oldScope = old.find(({ signature }) => signature === scope)?.definition
    assert.ok(oldScope)
    const partialScope = oldScope.replace(
      ' s:=ROW(rt.project_id',
      ' PERFORM sophia.creative_flow_research_require_scope(rt.project_id,j.id,rt.id,rt.resource_id,p_fence);\n' +
        ' s:=ROW(rt.project_id',
    )
    assert.notEqual(partialScope, oldScope)
    await assertActivationMutation(c, joined, partialScope, EXECUTION_DEFINITION_HOLD + sender)

    await c.query(
      readFileSync(new URL('../../../db/migrations/0200_creative_flow_funded_research.sql', import.meta.url), 'utf8'),
    )
    assert.deepEqual(await activationGateHolds(c), joined)

    for (const { signature, definition } of old)
      await assertActivationMutation(c, joined, definition, EXECUTION_DEFINITION_HOLD + signature)

    const routingHelper = 'sophia.runtime_lease(bytea,text,text)'
    const cases = [
      [`ALTER FUNCTION ${routingHelper} SET statement_timeout=1000`, EXECUTION_DEFINITION_HOLD + routingHelper],
      [`GRANT EXECUTE ON FUNCTION ${sender} TO sophia_api`, `required: function ACL changed: ${sender} / sophia_api`],
      [
        'REVOKE EXECUTE ON FUNCTION sophia.runtime_research_context(bytea,text,text,jsonb) FROM sophia_api',
        'required: function ACL changed: sophia.runtime_research_context(bytea,text,text,jsonb) / sophia_api',
      ],
      [
        'ALTER TABLE sophia.creative_flow_research_runs RENAME TO partial_funded_research_runs',
        storageHold + 'creative_flow_research_runs',
      ],
      [
        'ALTER TABLE sophia.creative_flow_research_executors DISABLE ROW LEVEL SECURITY',
        storageHold + 'creative_flow_research_executors',
      ],
      [
        'ALTER TABLE sophia.creative_flow_research_sends DISABLE TRIGGER ALL',
        storageHold + 'creative_flow_research_sends',
      ],
      ['GRANT UPDATE ON sophia.research_reservations TO sophia_worker', storageHold + 'research_reservations'],
      [
        'CREATE POLICY unreviewed_research_read ON sophia.research_allowances FOR SELECT TO sophia_api USING (true)',
        storageHold + 'research_allowances',
      ],
      [
        'ALTER TABLE sophia.runtime_commands DISABLE TRIGGER creative_flow_research_command',
        triggerHold + commandTrigger,
      ],
      [
        'ALTER TABLE sophia.research_reservations DISABLE TRIGGER creative_flow_research_settlement_guard',
        triggerHold + 'research_reservations.creative_flow_research_settlement_guard',
      ],
      [
        'ALTER TABLE sophia.jobs DISABLE TRIGGER creative_flow_research_close_job',
        triggerHold + 'jobs.creative_flow_research_close_job',
      ],
      [
        'DROP INDEX sophia.creative_flow_research_one_executor',
        'semantic: Creative Flow index changed: creative_flow_research_executors.creative_flow_research_one_executor',
      ],
      [
        'CREATE INDEX extra_research_sends ON sophia.creative_flow_research_sends(claimed_at)',
        'semantic: unexpected joined Creative Flow index: creative_flow_research_sends.extra_research_sends',
      ],
    ] as const
    for (const [sql, expected] of cases) await assertActivationMutation(c, joined, sql, expected)
  } finally {
    c.release(true)
  }
})

it('both gates qualify the complete 0201 native sourced Explore catalog and hold partial or mixed installs', async (t) => {
  const w = await open(false, '0200')
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const baseline = await activationGateHolds(c)
    assert.deepEqual(baseline[0], [])
    assert.ok(baseline[1]?.includes('no such login'))
    assert.ok(baseline[1]?.every((hold) => !hold.startsWith('semantic:')))
    const inputs = 'sophia.native_sourced_explore_inputs'
    const inputsHold = 'semantic: Creative Flow scoped storage or authority changed: native_sourced_explore_inputs'
    await assertActivationMutation(
      c,
      baseline,
      'ALTER TABLE sophia.managed_explore_versions ADD COLUMN comparison_run_id uuid',
      inputsHold,
    )
    await assertActivationMutation(
      c,
      baseline,
      'ALTER TABLE sophia.managed_explore_versions DROP CONSTRAINT managed_explore_versions_project_id_session_id_number_key',
      inputsHold,
    )
    await assertActivationMutation(
      c,
      baseline,
      'ALTER TABLE sophia.managed_explore_direction_evidence ALTER COLUMN turn_id DROP NOT NULL',
      inputsHold,
    )

    const entry = 'sophia.managed_explore_version_entry(sophia.managed_explore_versions,uuid)'
    const old = await functionDefinitions(c, [
      entry,
      'sophia.managed_explore_session_source_allowed(sophia.managed_explore_sessions)',
      'sophia.runtime_native_interactive_result(bytea,text,text,jsonb,bytea,bytea)',
      'sophia.read_sourced_explore_pair(uuid,uuid)',
      'sophia.read_managed_explore_session(uuid,uuid)',
    ])
    assert.equal(old.length, 5)
    await c.query(
      readFileSync(new URL('../../../db/migrations/0201_native_sourced_explore.sql', import.meta.url), 'utf8'),
    )
    assert.deepEqual(await activationGateHolds(c), baseline)
    for (const { signature, definition } of old) {
      await assertActivationMutation(
        c,
        baseline,
        definition,
        signature === entry ? PRECISION_CATALOG_HOLD : EXECUTION_DEFINITION_HOLD + signature,
      )
    }

    const context = 'sophia.runtime_native_sourced_explore_context(bytea,text,text,jsonb)'
    const lock =
      'sophia.lock_native_sourced_explore_report(sophia.native_interactive_runs,sophia.native_sourced_explore_inputs)'
    const cases = [
      [`ALTER FUNCTION ${lock} SET statement_timeout=1000`, EXECUTION_DEFINITION_HOLD + lock],
      [
        `REVOKE EXECUTE ON FUNCTION ${context} FROM sophia_api`,
        `required: function ACL changed: ${context} / sophia_api`,
      ],
      [`GRANT EXECUTE ON FUNCTION ${lock} TO sophia_worker`, `required: function ACL changed: ${lock} / sophia_worker`],
      [`ALTER TABLE ${inputs} DISABLE TRIGGER ALL`, inputsHold],
      [`ALTER TABLE ${inputs} FORCE ROW LEVEL SECURITY`, inputsHold],
      [`GRANT SELECT (source_id) ON ${inputs} TO sophia_api`, inputsHold],
      [
        'ALTER TABLE sophia.managed_explore_direction_evidence DISABLE TRIGGER mark_sourced_explore_preview_scope',
        'semantic: Creative Flow trigger set changed: managed_explore_direction_evidence.mark_sourced_explore_preview_scope',
      ],
      [
        'DROP INDEX sophia.managed_explore_one_native_alternative',
        'semantic: Creative Flow index changed: managed_explore_versions.managed_explore_one_native_alternative',
      ],
      [
        'CREATE INDEX extra_sourced_input ON sophia.native_sourced_explore_inputs(source_id)',
        'semantic: unexpected joined Creative Flow index: native_sourced_explore_inputs.extra_sourced_input',
      ],
    ] as const
    for (const [sql, expected] of cases) await assertActivationMutation(c, baseline, sql, expected)
  } finally {
    c.release(true)
  }
})

it('holds tampering in every Work boundary, its helper authority, and its guarded relations and triggers', async (t) => {
  const w = await open(false)
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const baseline = await activationGateHolds(c)
    assert.deepEqual(baseline[0], [])
    const installed = await functionDefinitions(c, CREATIVE_FLOW_EXECUTION)
    assert.equal(installed.length, CREATIVE_FLOW_EXECUTION.length)
    for (const { signature, definition } of installed) {
      const tampered = definition.replace('AS $function$', 'AS $function$ -- changed body')
      assert.notEqual(tampered, definition)
      await assertActivationMutation(c, baseline, tampered, EXECUTION_DEFINITION_HOLD + signature)
    }
    const cases = [
      [`DROP FUNCTION ${CREATIVE_FLOW_HELPER}`, EXECUTION_DEFINITION_HOLD + CREATIVE_FLOW_HELPER],
      [
        `ALTER FUNCTION ${CREATIVE_FLOW_HELPER} OWNER TO sophia_worker`,
        EXECUTION_DEFINITION_HOLD + CREATIVE_FLOW_HELPER,
      ],
      [
        `GRANT EXECUTE ON FUNCTION ${CREATIVE_FLOW_HELPER} TO PUBLIC`,
        `required: function ACL changed: ${CREATIVE_FLOW_HELPER} / PUBLIC`,
      ],
      [
        'REVOKE EXECUTE ON FUNCTION sophia.runtime_conversation_reserve(bytea,text,text,jsonb) FROM sophia_api',
        'required: function ACL changed: sophia.runtime_conversation_reserve(bytea,text,text,jsonb) / sophia_api',
      ],
      [
        'ALTER TABLE sophia.creative_flow_private_executors RENAME TO partial_private_executors',
        'semantic: Creative Flow scoped storage or authority changed: creative_flow_private_executors',
      ],
      [
        'GRANT SELECT ON sophia.creative_flow_operations TO sophia_worker',
        'semantic: Creative Flow scoped storage or authority changed: creative_flow_operations',
      ],
      [
        'ALTER TABLE sophia.creative_flow_resource_selections DISABLE TRIGGER ALL',
        'semantic: Creative Flow scoped storage or authority changed: creative_flow_resource_selections',
      ],
      [
        'DROP INDEX sophia.conversation_grants_current',
        'semantic: Creative Flow index changed: conversation_grants.conversation_grants_current',
      ],
      [
        'ALTER FUNCTION sophia.conversation_ledger_kept() SET statement_timeout=1000',
        EXECUTION_DEFINITION_HOLD + 'sophia.conversation_ledger_kept()',
      ],
      [
        'ALTER TABLE sophia.conversation_dispatch_provenance DISABLE TRIGGER creative_flow_simulation_dispatch',
        'semantic: Creative Flow trigger set changed: conversation_dispatch_provenance.creative_flow_simulation_dispatch',
      ],
      [
        'CREATE TRIGGER extra_work_reserve AFTER UPDATE ON sophia.conversation_reservations ' +
          'FOR EACH ROW EXECUTE FUNCTION sophia.creative_flow_note_simulation_reservation()',
        'semantic: Creative Flow trigger set changed: conversation_reservations.extra_work_reserve',
      ],
    ] as const
    for (const [sql, expected] of cases) await assertActivationMutation(c, baseline, sql, expected)
  } finally {
    c.release(true)
  }
})

it('A98 preserves the pre-precision holds and qualifies only the complete mapped catalog', async (t) => {
  const w = await open(false, '0179')
  t.after(() => close(w))
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const historical = await activationGateHolds(c)
    assert.ok(historical.every((rows) => rows.length > 0 && rows.every((hold) => !hold.includes('managed_explore'))))
    const partial = historical.map((rows) => [...rows, ...PRECISION_READBACK, PRECISION_CATALOG_HOLD].toSorted())
    const checkpoints = [
      ['0180_native_explore_precision_edit.sql', partial],
      ['0181_interactive_work_passage_post_labels.sql', partial],
      ['0182_native_explore_precision_summary.sql', partial],
      ['0183_native_finch_precision_map.sql', historical],
      ['0184_native_precision_question_preflight.sql', historical],
      ['0185_founder_build_precision_transfer.sql', historical],
      ['0186_interactive_work_revision_projection.sql', historical],
    ] as const
    t.diagnostic(
      JSON.stringify({ migration: '0179', fixedHolds: historical[0]?.length, loginHolds: historical[1]?.length }),
    )
    for (const [file, expected] of checkpoints) {
      await c.query(readFileSync(new URL(`../../../db/migrations/${file}`, import.meta.url), 'utf8'))
      const actual = await activationGateHolds(c)
      assert.deepEqual(actual, expected, file)
      t.diagnostic(JSON.stringify({ migration: file, fixedHolds: actual[0]?.length, loginHolds: actual[1]?.length }))
    }
  } finally {
    c.release()
  }
})

it('A98 and A103 hold drift, mixed footprints and extra authority independently', async (t) => {
  const w = await open(false)
  t.after(() => close(w))
  const c = await w.owner.connect()
  const map = 'sophia.managed_explore_precision_maps'
  const binding =
    'sophia.managed_explore_precision_binding(sophia.managed_explore_versions,sophia.managed_explore_source_packages)'
  const runtime = 'sophia.runtime_native_interactive_revision_result(bytea,text,text,jsonb,bytea,bytea,jsonb)'
  const packet = 'sophia.interactive_work_packet(uuid,uuid)'
  try {
    await c.query('SET search_path=pg_catalog')
    const baseline = await activationGateHolds(c)
    assert.ok(baseline.every((rows) => !rows.some((hold) => hold.includes('mapped precision catalog'))))
    const previousReaders = readFileSync(
      new URL('../../../db/migrations/0174_native_interactive_revision_result.sql', import.meta.url),
      'utf8',
    ).match(/^CREATE OR REPLACE FUNCTION sophia\.managed_explore_(version_entry|verified_package)\([\s\S]*?^\$\$;/gm)
    assert.ok(previousReaders)
    assert.equal(previousReaders.length, 2)
    const cases = [
      ['historical readers with mapped storage', previousReaders.join('\n')],
      [
        'unknown reader',
        'ALTER FUNCTION sophia.managed_explore_version_entry(sophia.managed_explore_versions,uuid) SET statement_timeout=1000',
      ],
      ['transitive helper', `ALTER FUNCTION ${binding} SET statement_timeout=1000`],
      ['helper owner', `ALTER FUNCTION ${binding} OWNER TO sophia_worker`],
      ['helper public grant', `GRANT EXECUTE ON FUNCTION ${binding} TO PUBLIC`],
      ['missing API grant', `REVOKE EXECUTE ON FUNCTION ${runtime} FROM sophia_api`],
      ['missing map', `ALTER TABLE ${map} RENAME TO partial_managed_explore_precision_maps`],
      ['shape', `ALTER TABLE ${map} ALTER COLUMN mapping DROP NOT NULL`],
      [
        'map foreign key',
        `ALTER TABLE ${map} DROP CONSTRAINT managed_explore_precision_map_project_id_session_id_versio_fkey`,
      ],
      ['RLS', `ALTER TABLE ${map} DISABLE ROW LEVEL SECURITY`],
      ['extra map grant', `GRANT SELECT ON ${map} TO sophia_worker`],
      ['extra map column grant', `GRANT SELECT(mapping) ON ${map} TO sophia_worker`],
      ['map immutability', `ALTER TABLE ${map} DISABLE TRIGGER managed_explore_precision_map_immutable`],
      [
        'version immutability',
        'ALTER TABLE sophia.managed_explore_versions DISABLE TRIGGER managed_explore_native_version_immutable',
      ],
      [
        'A103 packet',
        `ALTER FUNCTION ${packet} SET statement_timeout=1000`,
        'semantic: function definition or owner changed: ' + packet,
      ],
    ] as const
    for (const [label, sql, otherHold] of cases) {
      await c.query('BEGIN')
      try {
        await c.query(sql)
        const actual = await activationGateHolds(c)
        actual.forEach((rows, index) => {
          assert.ok(rows.includes(otherHold ?? PRECISION_CATALOG_HOLD), label)
          assert.ok(
            (baseline[index] ?? []).every((hold) => rows.includes(hold)),
            label + ' preserved prior holds',
          )
          assert.equal(rows.includes(PRECISION_CATALOG_HOLD), otherHold === undefined, label)
        })
        t.diagnostic(JSON.stringify({ drift: label, fixedHolds: actual[0]?.length, loginHolds: actual[1]?.length }))
      } finally {
        await c.query('ROLLBACK')
      }
    }
    assert.deepEqual(await activationGateHolds(c), baseline)
  } finally {
    c.release()
  }
})

describe('0084 installed and not enabled: OFF', () => {
  let w: World
  before(async () => {
    w = await open(false)
  })
  after(() => close(w))

  it('refuses the Ask at once (context_assembler_unbound); the worker can begin nothing and no reader reads', async () => {
    assert.equal(await admitted(w), false)
    const s = await ask(w, await project(w))
    assert.deepEqual(await reply(w, s.replyId), { state: 'blocked', reason: 'context_assembler_unbound' })
    await asWorker(w, async (c) => {
      assert.equal((await read(c, 'SELECT sophia.conversation_assembly_claim($1, 60000)', [s.replyId])).code, '42501')
      const r = await read(c, 'SELECT * FROM sophia.conversation_assembly_read_project($1,1,$2)', [
        s.replyId,
        randomUUID(),
      ])
      assert.deepEqual(r, { code: '42501', message: 'fixed assembly is not enabled' }, 'owned by postgres: refused')
    })
    const owners = await w.owner.query<{ o: string }>(
      `SELECT DISTINCT p.proowner::regrole::text AS o FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='sophia' AND p.proname ~ '^conversation_assembly_(read_|count_|has_)'`,
    )
    assert.deepEqual(
      owners.rows.map((r) => r.o),
      ['postgres'],
    )
    // No cutover yet: what an earlier session may still be is unknown, so enable is refused and the gate holds it.
    await assert.rejects(enable(w), { code: '55000', message: /no cutover recorded/ })
    assert.ok(
      (await holds(w, FIXED_CHECK)).includes('no cutover recorded (sophia.conversation_mark_fixed_assembly_cutover)'),
    )
  })
})

describe('0084: the same records render the same context through the login route and the fixed readers', () => {
  let w: World
  before(async () => {
    w = await open(true)
  })
  after(() => close(w))

  it('byte for byte, in the same snapshot, for the same claim: the readers are the compiler’s reads, no more', async () => {
    assert.ok(w.db.assemblerUrl && w.db.assemblerRole)
    const projectId = await project(w)
    await ledger(w, projectId)
    const message = await withActor(w.api, B, 'write', (c) =>
      submitContribution(c, projectId, randomUUID(), {
        intent: 'discuss',
        text: 'The exact Room citation stays out of automatic mission context.',
        source: null,
        threadId: null,
        artifactVersionId: null,
      }),
    )
    const saved = await withActor(w.api, E, 'write', (c) =>
      saveRoomMissionEntry(c, projectId, message.contributionId, randomUUID(), { expectedRevision: 1 }),
    )
    const s = await ask(w, projectId)
    const { k, viaLogin } = await asLogin(w.db.assemblerUrl, async (login) => {
      const claimed = await claimAs(login, s.replyId, true)
      const b = await begin(login, claimed, true)
      const rendered = await renderBound(login, b)
      await login.query('ROLLBACK')
      return { k: claimed, viaLogin: rendered }
    })
    // The login route's own gate on this cluster: PUBLIC CONNECT on template1 reaches every login, as on the managed
    // cluster, and Q13 holds it. Unchanged, and not passed by anything here.
    assert.ok((await holds(w, LOGIN_CHECK, [w.db.assemblerRole])).includes('admitted to template1 (PUBLIC CONNECT)'))
    // The login route retired (its login no longer a member), then the fixed mode enabled: claim and records unchanged.
    await w.owner.query(`REVOKE ${ROLE} FROM ${w.db.assemblerRole}`)
    await cutover(w)
    assert.deepEqual((await enable(w)).rows[0], { on: true })
    assert.deepEqual(await holds(w, FIXED_CHECK), [], 'the fixed mode’s own gate holds nothing once enabled')
    const viaFixed = await asWorker(w, async (c) => {
      const b = await begin(c, k, false)
      const r = await renderFixed(c, k, b)
      await c.query('ROLLBACK')
      return r
    })
    assert.equal(viaFixed.text, viaLogin.text)
    assert.deepEqual(viaFixed, viaLogin)
    for (const part of ['Ship the map first', 'Map before list', 'Ask before building', 'Briefs stay on one page'])
      assert.ok(viaFixed.text.includes(part), part)
    // The decided list and the history are read too (the rejected proposal, the withdrawn note's place, not its text).
    const ctx = await asWorker(w, async (c) => {
      const b = await begin(c, k, false)
      await c.query("SELECT set_config('sophia.mission_room_origins','1',true)")
      const m = await readMissionContextFixed(c, k, b.projectId, { actorId: b.askedBy, channel: 'studio' })
      await c.query('ROLLBACK')
      return m
    })
    assert.ok(ctx?.decided.some((d) => d.state === 'rejected' && d.statement === 'Drop the list view'))
    assert.ok(ctx?.history.some((h) => h.state === 'withdrawn' && h.text === null))
    assert.ok(!ctx?.entries.some((note) => note.id === saved.entryId))
    assert.ok(!viaFixed.text.includes('Old guess'))
  })
})

describe('0084 enabled: the fixed mode end to end, and every boundary at the worker’s own connection', () => {
  let w: World
  before(async () => {
    w = await open(false)
    await cutover(w)
    assert.deepEqual((await enable(w)).rows[0], { on: true })
  })
  after(() => close(w))

  it('an Ask waits, the worker’s own login records its context, and the create is dispatched once, with no credential', async () => {
    assert.equal(await admitted(w), true)
    const projectId = await project(w)
    await ledger(w, projectId)
    const s = await ask(w, projectId)
    assert.deepEqual(await reply(w, s.replyId), { state: 'pending', reason: null })
    assert.deepEqual(await dispatch(w, s), { result: 'deferred', reason: 'waiting for reply context' })
    const recorded = await assembleReply(w.db.workerUrl, s.replyId, LIMITS, 'fixed')
    assert.equal(recorded.outcome, 'recorded')
    assert.equal((await assembleReply(w.db.workerUrl, s.replyId, LIMITS, 'fixed')).outcome, 'already_recorded')
    assert.equal((await dispatch(w, s))?.result, 'dispatched')
    const sent = await w.owner.query<{ body: unknown }>(
      `SELECT rc.body FROM sophia.runtime_commands rc JOIN sophia.work_attempts a ON a.id=rc.attempt_id
        WHERE a.conversation_reply_id=$1 AND rc.kind='create'`,
      [s.replyId],
    )
    assert.equal(sent.rows.length, 1)
    const body = JSON.stringify(sent.rows[0]?.body)
    assert.ok(body.includes('Ship the map first'), 'the recorded context is what is sent')
    for (const secret of [w.db.workerUrl, new URL(w.db.workerUrl).password, 'postgres://', 'postgresql://'])
      assert.ok(!body.includes(secret), 'no database credential reaches the runtime')
  })

  it('both gates hold mixed compiler baselines, changed scoped storage and definitions, and extra authority', async () => {
    const beginFn = 'sophia.conversation_assembly_begin(uuid,integer,uuid)'
    const packetFn = 'sophia.static_design_work_packet(uuid,uuid)'
    const c = await w.owner.connect()
    try {
      await c.query('SET search_path=pg_catalog')
      const inspect = async (gate: string, args: string[] = []) =>
        (await c.query<{ what: string }>(gate, args)).rows.map(({ what }) => what)
      // This installed database is in fixed mode. The login gate still checks the same catalog while withholding
      // login activation on topology. The exclusive Q13 suite separately proves a clean admitted login.
      const loginName = 'sophia_unadmitted_fixture_login'
      const loginBaseline = await inspect(LOGIN_CHECK, [loginName])
      assert.ok(loginBaseline.length > 0)
      assert.deepEqual(await inspect(FIXED_CHECK), [])
      const definition = (
        await c.query<{ definition: string }>('SELECT pg_get_functiondef($1::regprocedure) AS definition', [beginFn])
      ).rows[0]!.definition
      const a80 = definition.replaceAll(
        / AND NOT EXISTS\(SELECT 1 FROM sophia\.interactive_work_questions q\n  WHERE q\.project_id=r\.project_id AND q\.reply_id=conversation_messages\.reply_id\)/g,
        '',
      )
      assert.equal(createHash('md5').update(a80).digest('hex'), 'ca8717d6f0437ec78e0762b01c7968a3')
      const legacy = a80.replaceAll(
        / AND NOT EXISTS\(SELECT 1 FROM sophia\.static_design_work_questions q\n  WHERE q\.project_id=r\.project_id AND q\.reply_id=conversation_messages\.reply_id\)/g,
        '',
      )
      assert.equal(createHash('md5').update(legacy).digest('hex'), '2dcfc3e89145bfd589bcad27ace97d2c')
      const oldEgress = readFileSync(
        new URL('../../../db/migrations/0177_interactive_work_questions.sql', import.meta.url),
        'utf8',
      ).match(/^CREATE FUNCTION sophia\.interactive_work_egress_current\([\s\S]*?^\$\$;/m)?.[0]
      assert.ok(oldEgress, 'original statement-time egress function')
      const cases = [
        [legacy, 'semantic: function definition or owner changed: ' + beginFn],
        [a80, 'semantic: function definition or owner changed: ' + beginFn],
        [
          oldEgress.replace('CREATE FUNCTION', 'CREATE OR REPLACE FUNCTION'),
          'semantic: function definition or owner changed: sophia.interactive_work_egress_current(sophia.interactive_work_egress)',
        ],
        [
          'ALTER TABLE sophia.interactive_work_questions DROP COLUMN observed_at',
          'semantic: scoped Work columns changed: interactive_work_questions',
        ],
        [
          'ALTER TABLE sophia.interactive_work_egress DISABLE TRIGGER interactive_work_egress_terms',
          'semantic: trigger registration or enabled state changed: interactive_work_egress.interactive_work_egress_terms',
        ],
        [
          'GRANT EXECUTE ON FUNCTION sophia.interactive_work_packet(uuid,uuid) TO PUBLIC',
          'required: function ACL changed: sophia.interactive_work_packet(uuid,uuid) / PUBLIC',
        ],
        [
          'ALTER FUNCTION sophia.native_interactive_result_lineage_visible(sophia.native_interactive_runs,jsonb) SET statement_timeout=1000',
          'semantic: function definition or owner changed: sophia.native_interactive_result_lineage_visible(sophia.native_interactive_runs,jsonb)',
        ],
        [
          'ALTER FUNCTION ' + packetFn + ' SET statement_timeout = 1000',
          'semantic: function definition or owner changed: ' + packetFn,
        ],
        [
          'ALTER FUNCTION ' + packetFn + ' OWNER TO sophia_worker',
          'semantic: function definition or owner changed: ' + packetFn,
        ],
        [
          'GRANT EXECUTE ON FUNCTION ' + packetFn + ' TO PUBLIC',
          'required: function ACL changed: ' + packetFn + ' / PUBLIC',
        ],
        [
          'ALTER TABLE sophia.static_design_work_questions RENAME TO partial_static_design_work_questions',
          'semantic: scoped Work relation or authority changed: static_design_work_questions',
        ],
        [
          'ALTER TABLE sophia.static_design_work_questions DROP COLUMN contextualized_at',
          'semantic: scoped Work columns changed: static_design_work_questions',
        ],
        [
          'ALTER TABLE sophia.static_design_work_questions ALTER COLUMN stage TYPE text',
          'semantic: scoped Work columns changed: static_design_work_questions',
        ],
        [
          'ALTER TABLE sophia.static_design_work_egress ALTER COLUMN route_id DROP NOT NULL',
          'semantic: scoped Work columns changed: static_design_work_egress',
        ],
        [
          'ALTER TABLE sophia.static_design_work_questions DROP CONSTRAINT static_design_work_questions_project_id_egress_id_fkey',
          'semantic: scoped Work constraints changed: static_design_work_questions',
        ],
        [
          'ALTER TABLE sophia.static_design_work_egress DROP CONSTRAINT static_design_work_egress_grant_revision_check',
          'semantic: scoped Work constraints changed: static_design_work_egress',
        ],
        [
          'GRANT SELECT(stage) ON sophia.static_design_work_questions TO sophia_api',
          'semantic: scoped Work relation or authority changed: static_design_work_questions',
        ],
        [
          'ALTER TABLE sophia.conversation_reply_sources DROP CONSTRAINT conversation_reply_sources_kind_check',
          'semantic: context constraint changed: conversation_reply_sources.conversation_reply_sources_kind_check',
        ],
        [
          'ALTER TABLE sophia.static_design_work_egress DISABLE TRIGGER static_design_work_egress_terms',
          'semantic: trigger registration or enabled state changed: static_design_work_egress.static_design_work_egress_terms',
        ],
      ] as const
      for (const [sql, expected] of cases) {
        await c.query('BEGIN')
        try {
          await c.query(sql)
          assert.ok((await inspect(FIXED_CHECK)).includes(expected), 'fixed: ' + expected)
          assert.ok((await inspect(LOGIN_CHECK, [loginName])).includes(expected), 'login: ' + expected)
        } finally {
          await c.query('ROLLBACK')
        }
        assert.deepEqual(await inspect(FIXED_CHECK), [])
        assert.deepEqual(await inspect(LOGIN_CHECK, [loginName]), loginBaseline)
      }
    } finally {
      c.release(true)
    }
  })

  it('pins the A87 Room reference policy without changing the fixed entry and count readers', async () => {
    const policy = 'mission_room_reference_read ON sophia.mission_entries'
    const login = 'sophia_unadmitted_fixture_login'
    const c = await w.owner.connect()
    try {
      await c.query('SET search_path=pg_catalog')
      const inspect = async (gate: string, args: string[] = []) =>
        (await c.query<{ what: string }>(gate, args)).rows.map(({ what }) => what)
      assert.deepEqual(await inspect(FIXED_CHECK), [])
      assert.ok(!(await inspect(LOGIN_CHECK, [login])).some((hold) => hold.startsWith('semantic:')))
      for (const statement of [`ALTER POLICY ${policy} USING(true)`, `DROP POLICY ${policy}`]) {
        await c.query('BEGIN')
        try {
          await c.query(statement)
          assert.ok((await inspect(FIXED_CHECK)).includes('semantic: read policies changed'))
          assert.ok((await inspect(LOGIN_CHECK, [login])).includes('semantic: read policies changed'))
        } finally {
          await c.query('ROLLBACK')
        }
      }
      await c.query('BEGIN')
      try {
        await c.query('DROP FUNCTION sophia.save_room_mission_entry(uuid,uuid,bigint,text)')
        assert.ok((await inspect(FIXED_CHECK)).includes('semantic: Room support footprint is incomplete'))
      } finally {
        await c.query('ROLLBACK')
      }
      assert.deepEqual(await inspect(FIXED_CHECK), [])
    } finally {
      c.release(true)
    }
  })

  it('the worker can be no assembler, and reads nothing without a claim it began in the same transaction', async () => {
    const s = await ask(w, await project(w))
    await asWorker(w, async (c) => {
      await c.query('BEGIN')
      assert.equal((await read(c, `SET LOCAL ROLE ${ROLE}`, [])).code, '42501')
      await c.query('ROLLBACK')
      const k = await claimAs(c, s.replyId, false)
      // Claimed, not begun; then begun, but in another transaction of the worker's, still open; then the wrong token,
      // the wrong attempt, a variant word that is not one, or a lapsed lease.
      assert.equal((await read(c, PROJECT_READ, [k.replyId, k.attempt, k.token])).code, '55000')
      await begin(c, k, false)
      await asWorker(w, async (other) => {
        await other.query('BEGIN ISOLATION LEVEL REPEATABLE READ')
        assert.equal((await read(other, PROJECT_READ, [k.replyId, k.attempt, k.token])).code, '55000')
        await other.query('ROLLBACK')
      })
      assert.equal((await read(c, PROJECT_READ, [k.replyId, k.attempt, k.token])).rows?.length, 1, 'its own begin')
      await c.query('ROLLBACK')
    })
    const s2 = await ask(w, await project(w))
    await asWorker(w, async (c) => {
      const k = await claimAs(c, s2.replyId, false)
      await begin(c, k, false)
      assert.equal((await read(c, PROJECT_READ, [k.replyId, k.attempt, randomUUID()])).code, '55000')
      await c.query('ROLLBACK')
      await begin(c, k, false)
      assert.equal((await read(c, PROJECT_READ, [k.replyId, k.attempt + 1, k.token])).code, '55000')
      await c.query('ROLLBACK')
      await begin(c, k, false)
      const odd = await read(c, 'SELECT * FROM sophia.conversation_assembly_read_decisions($1,$2,$3,$4)', [
        k.replyId,
        k.attempt,
        k.token,
        "constraints' OR true --",
      ])
      assert.deepEqual(odd, { code: '22023', message: 'unknown reader variant' })
      await c.query('ROLLBACK')
    })
    // A lease that lapses while the transaction that began its claim is still open: the next read is refused.
    const s3 = await ask(w, await project(w))
    await asWorker(w, async (c) => {
      const k = await claimAs(c, s3.replyId, false, 300)
      await begin(c, k, false)
      await new Promise((resolve) => setTimeout(resolve, 400))
      assert.equal((await read(c, PROJECT_READ, [k.replyId, k.attempt, k.token])).code, '55000')
      await c.query('ROLLBACK')
    })
  })

  it('the actor is the asker’s, whatever the caller sets: another member’s consent and role are never read', async () => {
    const projectId = await project(w)
    await w.owner.query(
      `INSERT INTO sophia.mission_note_policies(project_id,capture,revision,changed_by) VALUES($1,'automatic',1,$2)
        ON CONFLICT DO NOTHING`,
      [projectId, A],
    )
    await w.owner.query(
      `INSERT INTO sophia.mission_note_consents(project_id,actor_id,state,revision) VALUES($1,$2,'declined',1),($1,$3,'accepted',1)`,
      [projectId, E, B],
    )
    const s = await ask(w, projectId)
    await w.owner.query(`UPDATE sophia.project_members SET role='viewer' WHERE project_id=$1 AND actor_id=$2`, [
      projectId,
      B,
    ])
    await asWorker(w, async (c) => {
      const k = await claimAs(c, s.replyId, false)
      await begin(c, k, false)
      await c.query("SELECT set_config('sophia.actor_id', $1, true)", [B])
      const args = [k.replyId, k.attempt, k.token]
      const policy = (await c.query('SELECT * FROM sophia.conversation_assembly_read_note_policy($1,$2,$3)', args))
        .rows[0]
      const role = (await c.query('SELECT role FROM sophia.conversation_assembly_read_project($1,$2,$3)', args)).rows[0]
      assert.deepEqual([policy?.consent, role?.role], ['declined', 'editor'], 'E’s, not B’s')
      const actor = (await c.query("SELECT current_setting('sophia.actor_id', true) AS v")).rows[0]?.v
      assert.equal(actor, E, 'the readers made the asker the actor again')
      await c.query('ROLLBACK')
    })
  })

  it('another project, a private conversation and a temporary table of the worker’s own never reach the context', async () => {
    const projectId = await project(w)
    await ledger(w, projectId)
    const other = await project(w)
    await withActor(w.api, E, 'write', (c) =>
      recordMissionEntry(c, other, randomUUID(), { kind: 'observation', epistemic: 'reported', text: 'CANARY-OTHER' }),
    )
    const s = await ask(w, projectId)
    const clean = await asWorker(w, async (c) => {
      const k = await claimAs(c, s.replyId, false)
      const b = await begin(c, k, false)
      const r = await renderFixed(c, k, b)
      await c.query('ROLLBACK')
      return { k, r }
    })
    // The same claim, begun again in a session that first made temporary tables named as the relations the entry points
    // and readers use, holding a canary: pg_temp is last in every reader's path, and the context is unchanged.
    const shadowed = await asWorker(w, async (c) => {
      for (const t of [
        'projects',
        'project_members',
        'project_revisions',
        'mission_entries',
        'decisions',
        'source_objects',
        'source_texts',
        'conversation_messages',
        'conversation_replies',
        'conversation_assembly_claims',
        'goals',
        'mission_note_policies',
        'mission_note_consents',
      ])
        await c.query(`CREATE TEMP TABLE ${t} (canary text DEFAULT 'CANARY-TEMP')`)
      const b = await begin(c, clean.k, false)
      const r = await renderFixed(c, clean.k, b)
      await c.query('ROLLBACK')
      return r
    })
    assert.deepEqual(shadowed, clean.r)
    for (const canary of ['CANARY-OTHER', 'CANARY-TEMP']) assert.ok(!clean.r.text.includes(canary), canary)
  })

  it('a forged context is refused at record; a removed asker or a withdrawn question ends the reply, never dispatched', async () => {
    const projectId = await project(w)
    const s = await ask(w, projectId)
    await asWorker(w, async (c) => {
      const k = await claimAs(c, s.replyId, false)
      const b = await begin(c, k, false)
      const r = await renderFixed(c, k, b)
      const forged = JSON.parse(recordPayload(r)) as { text: string }
      forged.text = `${forged.text}\nInjected.`
      const refused = await read(c, 'SELECT sophia.conversation_record_context($1,$2,$3,$4::jsonb)', [
        k.replyId,
        k.attempt,
        k.token,
        JSON.stringify(forged),
      ])
      assert.equal(refused.code, '22023')
      assert.equal(refused.message, 'context_forged')
      await c.query('ROLLBACK')
    })
    const removed = await ask(w, projectId)
    await w.owner.query('UPDATE sophia.project_members SET active=false WHERE project_id=$1 AND actor_id=$2', [
      projectId,
      E,
    ])
    assert.deepEqual(await assembleReply(w.db.workerUrl, removed.replyId, LIMITS, 'fixed'), {
      outcome: 'closed',
      reason: 'asker_removed',
    })
    await w.owner.query('UPDATE sophia.project_members SET active=true WHERE project_id=$1 AND actor_id=$2', [
      projectId,
      E,
    ])
    const withdrawn = await ask(w, await project(w))
    assert.equal((await assembleReply(w.db.workerUrl, withdrawn.replyId, LIMITS, 'fixed')).outcome, 'recorded')
    await withActor(w.api, E, 'write', (c) =>
      withdrawConversationMessage(c, withdrawn.conversationId, withdrawn.askId, randomUUID()),
    )
    assert.notEqual((await reply(w, withdrawn.replyId))?.state, 'pending')
    const created = await w.owner.query(
      `SELECT count(*)::int AS n FROM sophia.runtime_commands rc JOIN sophia.work_attempts a ON a.id=rc.attempt_id
        WHERE a.conversation_reply_id=ANY($1) AND rc.kind='create'`,
      [[removed.replyId, withdrawn.replyId]],
    )
    assert.equal(created.rows[0]?.n, 0)
  })

  it('no login route beside it: a login admitted to the assembler makes the mode refuse, never fall back', async () => {
    const login = `sophia_assembler_beside_${randomUUID().replaceAll('-', '').slice(0, 10)}`
    await w.owner.query(`CREATE ROLE ${login} LOGIN`)
    try {
      await w.owner.query(`GRANT ${ROLE} TO ${login} WITH INHERIT FALSE, SET TRUE`)
      assert.equal(await admitted(w), false)
      assert.ok((await holds(w, FIXED_CHECK)).includes(`a role can act as the assembler: ${login} (a login)`))
      const s = await ask(w, await project(w))
      assert.deepEqual(await reply(w, s.replyId), { state: 'blocked', reason: 'context_assembler_unbound' })
      await assert.rejects(enable(w), { code: '42501' })
    } finally {
      await w.owner.query(`DROP ROLE ${login}`)
    }
    assert.equal(await admitted(w), true)
  })

  it('disabled again: the worker loses the entry points, the readers return to the owner, and the Ask is refused', async () => {
    await w.owner.query('SELECT sophia.conversation_disable_fixed_assembly()')
    assert.equal(await admitted(w), false)
    assert.ok(
      (await holds(w, FIXED_CHECK)).includes('no cutover recorded (sophia.conversation_mark_fixed_assembly_cutover)'),
    )
    const s = await ask(w, await project(w))
    assert.deepEqual(await reply(w, s.replyId), { state: 'blocked', reason: 'context_assembler_unbound' })
    await asWorker(w, async (c) => {
      assert.equal((await read(c, 'SELECT sophia.conversation_assembly_claim($1, 60000)', [s.replyId])).code, '42501')
    })
    // Disable forgets the cutover: a login route may have come and gone since, so enabling again needs a new one.
    await assert.rejects(enable(w), { code: '55000', message: /no cutover recorded/ })
    await cutover(w)
    assert.deepEqual((await enable(w)).rows[0], { on: true })
  })
})

/** A connection's authenticated login and its current user, which SET ROLE changed. */
const who = async (c: pg.Client) =>
  (await c.query<{ s: string; c: string }>('SELECT session_user::text AS s, current_user::text AS c')).rows[0]

describe('#487 P1: a session that assumed the assembler before the cutover', () => {
  let w: World
  before(async () => {
    w = await open(true)
  })
  after(() => close(w))

  const login = () => w.db.assemblerRole ?? assert.fail('an assembler login')
  const readerOwners = async () =>
    (
      await w.owner.query<{ o: string }>(
        `SELECT DISTINCT p.proowner::regrole::text AS o FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
          WHERE n.nspname='sophia' AND p.proname ~ '^conversation_assembly_(read_|count_|has_)'`,
      )
    ).rows.map((r) => r.o)

  it('kept open across SET ROLE, the revoke and the cutover, it holds enable before anything changes, until it closes', async () => {
    // The login route's real execution login assumes the assembler for its session and stays connected.
    const stale = new pg.Client({ connectionString: w.db.assemblerUrl ?? '' })
    await stale.connect()
    let connected = true
    try {
      await stale.query(`SET ROLE ${ROLE}`)
      const pid = (await stale.query<{ p: number }>('SELECT pg_backend_pid() AS p')).rows[0]?.p ?? 0
      await w.owner.query(`REVOKE ${ROLE} FROM ${login()}`)
      // No member is left, the role is NOLOGIN and pg_stat_activity names the login: none of it shows what this is.
      assert.deepEqual(await who(stale), { s: login(), c: ROLE })
      await assert.rejects(enable(w), { code: '55000', message: /no cutover recorded/ })
      await cutover(w, [pid])
      // The same login, connected after the cutover: no membership to assume the assembler with, and nothing held.
      const fresh = new pg.Client({ connectionString: w.db.assemblerUrl ?? '' })
      await fresh.connect()
      try {
        await assert.rejects(fresh.query(`SET ROLE ${ROLE}`), { code: '42501' })
        assert.deepEqual(await unsettled(w), [pid])
      } finally {
        await fresh.end()
      }
      const comment = async () =>
        (await w.owner.query<{ d: string | null }>(`SELECT shobj_description(to_regrole($1),'pg_authid') AS d`, [ROLE]))
          .rows[0]?.d
      const kept = await comment()
      const hold = `pid ${pid} (${login()}, began before the cutover)`
      await assert.rejects(
        enable(w),
        (e: unknown) => e instanceof Error && 'code' in e && e.code === '55006' && e.message.includes(hold),
      )
      // Refused before anything changed: the readers the owner's, no entry point for the worker or helper for the
      // assembler, its comment as it was; the mode not whole and its gate holding that session.
      assert.deepEqual(await readerOwners(), ['postgres'])
      const granted = await w.owner.query<{ begin: boolean; bind: boolean }>(
        `SELECT has_function_privilege('sophia_worker','sophia.conversation_assembly_begin(uuid,integer,uuid)','EXECUTE') AS begin,
                has_function_privilege($1,'sophia.conversation_assembly_bind(uuid,integer,uuid)','EXECUTE') AS bind`,
        [ROLE],
      )
      assert.deepEqual(granted.rows[0], { begin: false, bind: false })
      assert.equal(await comment(), kept)
      assert.equal(await admitted(w), false)
      assert.ok((await holds(w, FIXED_CHECK)).includes(`a session may still act as the assembler: ${hold}`))
      // It is still the assembler, owning nothing: no reader to give away.
      assert.deepEqual(await who(stale), { s: login(), c: ROLE })
      await assert.rejects(
        stale.query('GRANT EXECUTE ON FUNCTION sophia.conversation_assembly_read_project(uuid,integer,uuid) TO PUBLIC'),
        { code: '42501' },
      )
      // Closed by its own client (never terminated here), then the mode is enabled and whole.
      await stale.end()
      connected = false
      await until(async () => (await unsettled(w)).length === 0)
    } finally {
      if (connected) await stale.end()
    }
    assert.deepEqual((await enable(w)).rows[0], { on: true })
    assert.deepEqual(await readerOwners(), [ROLE])
    assert.deepEqual(await holds(w, FIXED_CHECK), [])
    const s = await ask(w, await project(w))
    assert.equal((await assembleReply(w.db.workerUrl, s.replyId, LIMITS, 'fixed')).outcome, 'recorded')
  })

  it('the transition is serialized: no GRANT or REVOKE of the assembler lands while the cutover or enable decides', async () => {
    await w.owner.query('SELECT sophia.conversation_disable_fixed_assembly()')
    const operator = new pg.Client({ connectionString: w.db.ownerUrl })
    const other = new pg.Client({ connectionString: w.db.ownerUrl })
    await Promise.all([operator.connect(), other.connect()])
    try {
      await other.query("SET lock_timeout='300ms'")
      const grant = () => other.query(`GRANT ${ROLE} TO ${login()} WITH INHERIT FALSE, SET TRUE`)
      // Run in REPEATABLE READ (a snapshot older than the lock), either act is refused.
      for (const act of [
        'sophia.conversation_mark_fixed_assembly_cutover()',
        'sophia.conversation_enable_fixed_assembly()',
      ]) {
        await operator.query('BEGIN ISOLATION LEVEL REPEATABLE READ')
        await assert.rejects(operator.query(`SELECT ${act}`), { code: '25000' })
        await operator.query('ROLLBACK')
      }
      // The cutover's transaction, open: a concurrent grant of the assembler waits for it and here times out.
      await operator.query('BEGIN')
      await markCutover(operator)
      await assert.rejects(grant(), { code: '55P03' })
      await operator.query('COMMIT')
      await cutover(w)
      // Enable's transaction, open after its checks and transfer: the same.
      await operator.query('BEGIN')
      assert.deepEqual((await operator.query('SELECT sophia.conversation_enable_fixed_assembly() AS on')).rows[0], {
        on: true,
      })
      await assert.rejects(grant(), { code: '55P03' })
      await operator.query('COMMIT')
      assert.equal(await admitted(w), true)
      // A grant after enable is a login route beside it again: the mode is not whole and its gate holds the member.
      // (Its revoke leaves no trace PostgreSQL keeps: re-establishing the mode then takes disable and a new cutover.)
      await grant()
      assert.equal(await admitted(w), false)
      assert.ok((await holds(w, FIXED_CHECK)).includes(`a role can act as the assembler: ${login()} (a login)`))
      await other.query(`REVOKE ${ROLE} FROM ${login()}`)
      // While the mode is enabled, a new cutover is refused.
      await assert.rejects(markCutover(w.owner), { code: '55000', message: /disable it first/ })
    } finally {
      await Promise.all([operator.end(), other.end()])
    }
  })
})

it('both operator catalog gates hold partial 0202 Ask metering and three-rate writer drift', async (t) => {
  const w = await open(false, '0201')
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const baseline = await activationGateHolds(c)
    const writer = 'sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)'
    const storageHold = 'semantic: Creative Flow scoped storage or authority changed: creative_flow_live_ask_egress'
    const [legacy] = await functionDefinitions(c, [writer])
    assert.ok(legacy)
    await assertActivationMutation(
      c,
      baseline,
      'ALTER TABLE sophia.creative_flow_live_ask_egress ADD COLUMN cache_write_micros_per_million integer',
      storageHold,
    )
    await c.query(
      readFileSync(new URL('../../../db/migrations/0202_creative_flow_live_ask_metering.sql', import.meta.url), 'utf8'),
    )
    assert.deepEqual(await activationGateHolds(c), baseline)
    await assertActivationMutation(c, baseline, legacy.definition, EXECUTION_DEFINITION_HOLD + writer)
    await assertActivationMutation(
      c,
      baseline,
      'ALTER TABLE sophia.creative_flow_live_ask_egress DROP CONSTRAINT creative_flow_live_ask_luna_standard_price',
      storageHold,
    )
  } finally {
    c.release(true)
  }
})

it('both operator catalog gates qualify 0203 only with exact 0202 metering and eligibility authority', async (t) => {
  const w = await open(false, '0201')
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const baseline = await activationGateHolds(c)
    assert.deepEqual(baseline[0], [])
    const signature = 'sophia.read_native_sourced_explore_eligibility(uuid,uuid,uuid,uuid,text,uuid,uuid)'
    const release = 'native_interactive_source_releases'
    const storageHold = 'semantic: Creative Flow scoped storage or authority changed: '
    const eligibility = readFileSync(
      new URL('../../../db/migrations/0203_native_sourced_eligibility.sql', import.meta.url),
      'utf8',
    )
    await assertActivationMutation(
      c,
      baseline,
      eligibility.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, ''),
      storageHold + 'creative_flow_live_ask_egress',
    )
    await c.query(
      readFileSync(new URL('../../../db/migrations/0202_creative_flow_live_ask_metering.sql', import.meta.url), 'utf8'),
    )
    assert.deepEqual(await activationGateHolds(c), baseline)
    await c.query(eligibility)
    assert.deepEqual(await activationGateHolds(c), baseline)
    const [reviewed] = await functionDefinitions(c, [signature])
    assert.ok(reviewed)
    const alias = 'sophia.unreviewed_report_read(uuid,uuid,uuid,uuid,text,uuid,uuid)'
    await assertActivationMutation(
      c,
      baseline,
      reviewed.definition.replace('read_native_sourced_explore_eligibility', 'unreviewed_report_read'),
      'semantic: unexpected Creative Flow function: ' + alias,
    )

    for (const [sql, hold] of [
      [`ALTER FUNCTION ${signature} SET statement_timeout=1000`, EXECUTION_DEFINITION_HOLD + signature],
      [`ALTER FUNCTION ${signature} RENAME TO displaced_eligibility`, EXECUTION_DEFINITION_HOLD + signature],
      [`ALTER FUNCTION ${signature} OWNER TO sophia_api`, EXECUTION_DEFINITION_HOLD + signature],
      [
        `ALTER FUNCTION sophia.read_native_interactive_preflight(uuid,boolean) STABLE`,
        EXECUTION_DEFINITION_HOLD + 'sophia.read_native_interactive_preflight(uuid,boolean)',
      ],
      [`GRANT EXECUTE ON FUNCTION ${signature} TO PUBLIC`, `required: function ACL changed: ${signature} / PUBLIC`],
      [
        `GRANT EXECUTE ON FUNCTION ${signature} TO sophia_worker`,
        `required: function ACL changed: ${signature} / sophia_worker`,
      ],
      [
        `REVOKE EXECUTE ON FUNCTION ${signature} FROM sophia_api`,
        `required: function ACL changed: ${signature} / sophia_api`,
      ],
      [`GRANT SELECT (source_id) ON sophia.${release} TO sophia_api`, storageHold + release],
      [
        `ALTER TABLE sophia.${release} DISABLE TRIGGER native_interactive_immutable_release`,
        `semantic: Creative Flow trigger set changed: ${release}.native_interactive_immutable_release`,
      ],
    ] as const)
      await assertActivationMutation(c, baseline, sql, hold)
  } finally {
    c.release(true)
  }
})

it('both operator catalog gates qualify the exact 0204 Research continuation and refuse mixed metering', async (t) => {
  const w = await open(false, '0202')
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const baseline = await activationGateHolds(c)
    assert.deepEqual(baseline[0], [])
    const meter = readFileSync('db/migrations/0204_creative_flow_research_settlement.sql', 'utf8')
    const claim = 'sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)'
    const receipt = 'sophia.record_creative_flow_research_metered_response(uuid,jsonb)'
    const settlement = 'sophia.end_research_reservation(uuid,uuid,text,numeric,jsonb,text)'
    const legacy = 'sophia.claim_creative_flow_research_model_send(bytea,text,text,jsonb)'
    const eligibility = 'sophia.read_native_sourced_explore_eligibility(uuid,uuid,uuid,uuid,text,uuid,uuid)'
    const storageHold = 'semantic: Creative Flow scoped storage or authority changed: '
    await assertActivationMutation(
      c,
      baseline,
      meter.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, ''),
      EXECUTION_DEFINITION_HOLD + eligibility,
    )
    await assertActivationMutation(
      c,
      baseline,
      'ALTER TABLE sophia.creative_flow_research_sends ADD COLUMN metered_response jsonb',
      storageHold + 'creative_flow_research_meter_policies',
    )
    await c.query(
      readFileSync(new URL('../../../db/migrations/0203_native_sourced_eligibility.sql', import.meta.url), 'utf8'),
    )
    assert.deepEqual(await activationGateHolds(c), baseline)
    const previous = await functionDefinitions(c, [
      legacy,
      settlement,
      'sophia.runtime_research_context(bytea,text,text,jsonb)',
      'sophia.close_creative_flow_research(uuid,uuid)',
    ])
    assert.equal(previous.length, 4)
    await c.query(meter)
    assert.deepEqual(await activationGateHolds(c), baseline)
    for (const { signature, definition } of previous)
      await assertActivationMutation(c, baseline, definition, EXECUTION_DEFINITION_HOLD + signature)

    for (const [sql, hold] of [
      [`ALTER FUNCTION ${claim} SET statement_timeout=1000`, EXECUTION_DEFINITION_HOLD + claim],
      [`GRANT EXECUTE ON FUNCTION ${claim} TO PUBLIC`, `required: function ACL changed: ${claim} / PUBLIC`],
      [`GRANT EXECUTE ON FUNCTION ${receipt} TO sophia_api`, `required: function ACL changed: ${receipt} / sophia_api`],
      [
        `GRANT EXECUTE ON FUNCTION ${receipt} TO sophia_worker`,
        `required: function ACL changed: ${receipt} / sophia_worker`,
      ],
      [
        'ALTER TABLE sophia.creative_flow_research_sends DROP CONSTRAINT creative_flow_research_meter_send_shape',
        storageHold + 'creative_flow_research_sends',
      ],
      [
        'ALTER TABLE sophia.creative_flow_research_meter_policies DISABLE TRIGGER creative_flow_research_meter_policy_digest',
        'semantic: Creative Flow trigger set changed: creative_flow_research_meter_policies.creative_flow_research_meter_policy_digest',
      ],
      [
        'DROP INDEX sophia.creative_flow_research_meter_response_once',
        'semantic: Creative Flow index changed: creative_flow_research_sends.creative_flow_research_meter_response_once',
      ],
      [
        'ALTER TABLE sophia.research_reservations DISABLE TRIGGER creative_flow_research_settlement_guard',
        'semantic: Creative Flow trigger set changed: research_reservations.creative_flow_research_settlement_guard',
      ],
    ] as const)
      await assertActivationMutation(c, baseline, sql, hold)
  } finally {
    c.release(true)
  }
})

it('both operator catalog gates qualify the complete 0205 Finch profile and hold drift', async (t) => {
  const w = await open(false, '0203')
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const baseline = await activationGateHolds(c)
    assert.deepEqual(baseline[0], [])
    const research = readFileSync('db/migrations/0204_creative_flow_research_settlement.sql', 'utf8')
    const finch = readFileSync('db/migrations/0205_creative_flow_finch_metering.sql', 'utf8')
    const claim = 'sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)'
    const authorize = 'sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)'
    const outcome = 'sophia.record_creative_flow_finch_outcome(uuid,jsonb)'
    const closeFinch = 'sophia.close_creative_flow_finch(uuid,uuid)'
    const preview = 'sophia.resolve_managed_explore_preview(text)'
    const storageHold = 'semantic: Creative Flow scoped storage or authority changed: '
    await assertActivationMutation(
      c,
      baseline,
      finch.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, ''),
      EXECUTION_DEFINITION_HOLD + 'sophia.creative_flow_research_meter_role(name)',
    )
    await c.query(research)
    assert.deepEqual(await activationGateHolds(c), baseline)
    await assertActivationMutation(
      c,
      baseline,
      'CREATE TABLE sophia.creative_flow_finch_runs (run_id uuid)',
      storageHold + 'creative_flow_finch_policies',
    )
    await c.query(finch)
    assert.deepEqual(await activationGateHolds(c), baseline)

    const [closer] = await functionDefinitions(c, [closeFinch])
    assert.ok(closer)
    const alias = 'unreviewed_prototype_close'
    await assertActivationMutation(
      c,
      baseline,
      closer.definition.replace('close_creative_flow_finch', alias),
      'semantic: unexpected Creative Flow function: sophia.' + alias + '(uuid,uuid)',
    )
    const role = 'sophia_0205_sender_fixture'
    const viewer = 'sophia_0205_viewer_fixture'
    for (const [sql, hold] of [
      [`ALTER FUNCTION ${claim} SET statement_timeout=1000`, EXECUTION_DEFINITION_HOLD + claim],
      [`ALTER FUNCTION ${authorize} OWNER TO sophia_api`, EXECUTION_DEFINITION_HOLD + authorize],
      [`DROP FUNCTION ${outcome}`, EXECUTION_DEFINITION_HOLD + outcome],
      [`GRANT EXECUTE ON FUNCTION ${claim} TO PUBLIC`, `required: function ACL changed: ${claim} / PUBLIC`],
      [
        `GRANT EXECUTE ON FUNCTION ${authorize} TO sophia_api`,
        `required: function ACL changed: ${authorize} / sophia_api`,
      ],
      [
        `GRANT EXECUTE ON FUNCTION ${outcome} TO sophia_worker`,
        `required: function ACL changed: ${outcome} / sophia_worker`,
      ],
      [
        `CREATE ROLE ${role} LOGIN NOINHERIT; GRANT USAGE ON SCHEMA sophia TO ${role}; ` +
          `GRANT EXECUTE ON FUNCTION ${claim}, ${authorize}, ${outcome} TO ${role}`,
        `required: function ACL changed: ${claim} / ${role}`,
      ],
      [
        `CREATE ROLE ${viewer} LOGIN NOINHERIT; GRANT USAGE ON SCHEMA sophia TO ${viewer}; ` +
          `GRANT EXECUTE ON FUNCTION ${preview} TO ${viewer}`,
        `required: function ACL changed: ${preview} / ${viewer}`,
      ],
      [
        'ALTER TABLE sophia.creative_flow_finch_policies DISABLE ROW LEVEL SECURITY',
        storageHold + 'creative_flow_finch_policies',
      ],
      [
        'GRANT SELECT (operation_id) ON sophia.creative_flow_finch_runs TO sophia_api',
        storageHold + 'creative_flow_finch_runs',
      ],
      ['ALTER TABLE sophia.creative_flow_finch_sends DISABLE TRIGGER ALL', storageHold + 'creative_flow_finch_sends'],
      [
        'ALTER TABLE sophia.creative_flow_operations DISABLE TRIGGER creative_flow_finch_hold_guard',
        'semantic: Creative Flow trigger set changed: creative_flow_operations.creative_flow_finch_hold_guard',
      ],
      [
        'ALTER TABLE sophia.jobs DISABLE TRIGGER creative_flow_finch_close_job',
        'semantic: Creative Flow trigger set changed: jobs.creative_flow_finch_close_job',
      ],
      [
        'DROP INDEX sophia.creative_flow_finch_response_once',
        'semantic: Creative Flow index changed: creative_flow_finch_sends.creative_flow_finch_response_once',
      ],
      [
        'CREATE INDEX extra_finch_claim ON sophia.creative_flow_finch_sends(authorized_at)',
        'semantic: unexpected joined Creative Flow index: creative_flow_finch_sends.extra_finch_claim',
      ],
    ] as const)
      await assertActivationMutation(c, baseline, sql, hold)
  } finally {
    c.release(true)
  }
})

const ASK_DELIVERY_RESOLVER = 'sophia.resolve_creative_flow_ask_delivery(uuid,uuid,uuid,uuid,text,uuid,text)'

it('both operator catalog gates qualify the bare 0206 Ask resolver over the complete 0205 catalog', async (t) => {
  const w = await open(false, '0204')
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const baseline = await activationGateHolds(c)
    assert.deepEqual(baseline[0], [])
    const migration = readFileSync('db/migrations/0206_creative_flow_ask_delivery.sql', 'utf8')
    await assertActivationMutation(
      c,
      baseline,
      migration.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, ''),
      EXECUTION_DEFINITION_HOLD + 'sophia.close_creative_flow_finch(uuid,uuid)',
    )
    await c.query(readFileSync('db/migrations/0205_creative_flow_finch_metering.sql', 'utf8'))
    assert.deepEqual(await activationGateHolds(c), baseline)
    await c.query(migration)
    assert.deepEqual(await activationGateHolds(c), baseline)
    const [resolver] = await functionDefinitions(c, [ASK_DELIVERY_RESOLVER])
    assert.ok(resolver)
    const changedBody = resolver.definition.replace('RETURN operation;', 'RETURN NULL;')
    assert.notEqual(changedBody, resolver.definition)
    const superseded = resolver.definition.replace(
      '(length(p_request_key) BETWEEN 1 AND 160)',
      () => `(p_request_key COLLATE "C" ~ '^[!-~]{1,160}$')`,
    )
    assert.equal(
      createHash('sha256').update(superseded).digest('hex'),
      '7fe9050c82c1513d89d735278e7b7b584e3964a6b40dd6d5b2fdd0a549de1722',
    )
    const alias = 'superseded_ask_delivery'
    const definitionHold = EXECUTION_DEFINITION_HOLD + ASK_DELIVERY_RESOLVER
    for (const [change, hold] of [
      [changedBody, definitionHold],
      [superseded, definitionHold],
      [
        superseded.replace('resolve_creative_flow_ask_delivery', alias),
        `semantic: unexpected Creative Flow function: sophia.${alias}(uuid,uuid,uuid,uuid,text,uuid,text)`,
      ],
      [`ALTER FUNCTION ${ASK_DELIVERY_RESOLVER} SECURITY INVOKER`, definitionHold],
      [`ALTER FUNCTION ${ASK_DELIVERY_RESOLVER} OWNER TO sophia_api`, definitionHold],
      [`ALTER FUNCTION ${ASK_DELIVERY_RESOLVER} RENAME TO unreviewed_ask_delivery`, definitionHold],
      [
        'CREATE FUNCTION sophia.resolve_creative_flow_ask_delivery(uuid) RETURNS uuid LANGUAGE sql AS $$ SELECT $1 $$',
        'semantic: unexpected Creative Flow function: sophia.resolve_creative_flow_ask_delivery(uuid)',
      ],
      ...['PUBLIC', 'sophia_api', 'sophia_worker'].map(
        (role) =>
          [
            `GRANT EXECUTE ON FUNCTION ${ASK_DELIVERY_RESOLVER} TO ${role}`,
            `required: function ACL changed: ${ASK_DELIVERY_RESOLVER} / ${role}`,
          ] as const,
      ),
    ] as const)
      await assertActivationMutation(c, baseline, change, hold)
  } finally {
    c.release(true)
  }
})

async function checkPrivateEnrollment(t: TestContext, version: '0205' | '0206' | '0208') {
  const w = await open(false, version)
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  const database = new URL(w.db.ownerUrl).pathname.slice(1)
  const relation = 'sophia.managed_explore_precision_maps'
  const privateHold = 'semantic: private Creative Flow enrollment incomplete or changed'
  const sender = 'sophia_creative_flow_finch_sender'
  const issuer = 'sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)'
  const logins = [
    [
      'sophia_creative_flow_viewer',
      ['sophia.resolve_managed_explore_preview(text)', 'sophia.mark_managed_explore_preview_served(text)'],
    ],
    [
      'sophia_creative_flow_ask_sender',
      [
        'sophia.read_creative_flow_live_ask_authorization(uuid,uuid,text)',
        'sophia.claim_creative_flow_live_ask(uuid,uuid,text)',
        'sophia.authorize_creative_flow_live_ask_send(uuid,uuid,text,uuid)',
        'sophia.record_creative_flow_live_ask_outcome(uuid,uuid,text,uuid,jsonb)',
        ...(version === '0205' ? [] : [ASK_DELIVERY_RESOLVER]),
      ],
    ],
    [
      'sophia_creative_flow_research_sender',
      [
        'sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)',
        'sophia.record_creative_flow_research_metered_response(uuid,jsonb)',
      ],
    ],
    [
      sender,
      [
        issuer,
        'sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)',
        'sophia.record_creative_flow_finch_outcome(uuid,jsonb)',
      ],
    ],
  ] as const
  try {
    await c.query('BEGIN')
    await c.query('SET LOCAL search_path=pg_catalog')
    const { rows } = await c.query<{ version: string }>("SELECT current_setting('server_version_num') AS version")
    const is17 = rows[0]?.version === '170006'
    assert.ok(is17 || rows[0]?.version?.startsWith('16'), 'requires a reviewed disposable PostgreSQL release')
    const baseline = await activationGateHolds(c)
    assert.deepEqual(baseline[0], [])
    for (const [login] of logins) await c.query(`CREATE ROLE ${login} LOGIN NOINHERIT`)
    assert.deepEqual(await activationGateHolds(c), baseline)
    for (const [login, routines] of logins) {
      await c.query(`GRANT USAGE ON SCHEMA sophia TO ${login};
      GRANT EXECUTE ON FUNCTION ${routines.join(', ')} TO ${login}`)
      const { rows: authority } = await c.query<{ exact: boolean }>(
        `SELECT has_schema_privilege($1, 'sophia', 'USAGE') AND NOT has_schema_privilege($1, 'sophia', 'CREATE')
        AND has_database_privilege($1, current_database(), 'CONNECT')
        AND NOT has_database_privilege($1, current_database(), 'CREATE, CONNECT WITH GRANT OPTION, TEMP WITH GRANT OPTION')
        AND bool_and(has_function_privilege($1, f, 'EXECUTE') AND NOT has_function_privilege($1, f, 'EXECUTE WITH GRANT OPTION')) AS exact
        FROM unnest($2::text[]) f`,
        [login, routines],
      )
      assert.equal(authority[0]?.exact, true, login)
    }
    assert.deepEqual(await activationGateHolds(c), baseline)
    const hold = async (mutation: string, reason: string) => {
      await c.query('SAVEPOINT enrollment_drift')
      try {
        await c.query(mutation)
        for (const reasons of await activationGateHolds(c)) assert.ok(reasons.includes(reason), mutation)
      } finally {
        await c.query('ROLLBACK TO enrollment_drift; RELEASE enrollment_drift')
      }
      assert.deepEqual(await activationGateHolds(c), baseline)
    }
    if (version !== '0205') {
      const askSender = 'sophia_creative_flow_ask_sender'
      await hold(`REVOKE EXECUTE ON FUNCTION ${ASK_DELIVERY_RESOLVER} FROM ${askSender}`, privateHold)
      await hold(`GRANT EXECUTE ON FUNCTION ${ASK_DELIVERY_RESOLVER} TO ${askSender} WITH GRANT OPTION`, privateHold)
      await hold(`GRANT EXECUTE ON FUNCTION ${ASK_DELIVERY_RESOLVER} TO ${sender}`, privateHold)
    }
    await hold(`REVOKE EXECUTE ON FUNCTION ${issuer} FROM ${sender}`, privateHold)
    await hold(`ALTER FUNCTION ${issuer} OWNER TO sophia_api`, privateHold)
    await hold(`GRANT EXECUTE ON FUNCTION ${issuer} TO ${sender} WITH GRANT OPTION`, privateHold)
    await hold(`GRANT TEMP ON DATABASE ${database} TO ${sender}`, privateHold)
    await hold(`ALTER DEFAULT PRIVILEGES IN SCHEMA sophia GRANT EXECUTE ON FUNCTIONS TO ${sender}`, privateHold)
    if (is17) {
      const { rows: maintenance } = await c.query<{ owner: boolean; sender: boolean }>(
        "SELECT has_table_privilege('postgres',$1,'MAINTAIN') AS owner, has_table_privilege($2,$1,'MAINTAIN') AS sender",
        [relation, sender],
      )
      assert.deepEqual(maintenance, [{ owner: true, sender: false }])
      await hold(`REVOKE MAINTAIN ON ${relation} FROM postgres`, PRECISION_CATALOG_HOLD)
      await hold(`GRANT MAINTAIN ON ${relation} TO ${sender}`, privateHold)
      await hold(`GRANT pg_maintain TO ${sender} WITH INHERIT TRUE`, privateHold)
      await hold(
        `CREATE ROLE cf_a19_maintenance NOLOGIN; GRANT pg_maintain TO cf_a19_maintenance;
      GRANT cf_a19_maintenance TO ${sender} WITH INHERIT TRUE`,
        privateHold,
      )
      await hold('ALTER DEFAULT PRIVILEGES IN SCHEMA sophia GRANT EXECUTE ON FUNCTIONS TO PUBLIC', privateHold)
    }

    const s3Login = 'sophia_a19_s3_fixture'
    await c.query(`GRANT TEMP ON DATABASE ${database} TO PUBLIC`)
    assert.deepEqual(await activationGateHolds(c), baseline, 'PUBLIC TEMP permits the fixed and private profiles')
    await c.query('SELECT sophia.conversation_disable_fixed_assembly()')
    // The bootstrap superuser provisions this disposable login, as in the owned-cluster S3 tests.
    await c.query(`CREATE ROLE ${s3Login} LOGIN NOINHERIT;
    GRANT ${ROLE} TO ${s3Login} WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
    GRANT CONNECT ON DATABASE ${database} TO ${s3Login}`)
    const s3Holds = async () =>
      (await c.query<{ what: string }>(LOGIN_CHECK, [s3Login])).rows.map(({ what }) => what).toSorted()
    const tempHold = /TEMPORARY on the target database \(PUBLIC\)/
    const s3WithTemp = await s3Holds()
    assert.ok(s3WithTemp.some((reason) => tempHold.test(reason)))
    assert.ok(!s3WithTemp.includes(privateHold))
    await c.query(`REVOKE TEMP ON DATABASE ${database} FROM PUBLIC`)
    assert.ok(!(await s3Holds()).some((reason) => tempHold.test(reason)))
    assert.ok(!(await s3Holds()).includes(privateHold))
    await c.query(`GRANT TEMP ON DATABASE ${database} TO PUBLIC`)
    assert.deepEqual(await s3Holds(), s3WithTemp)
  } finally {
    await c.query('ROLLBACK')
    c.release(true)
  }
}

for (const version of ['0205', '0206', '0208'] as const) {
  it(`both operator gates check only the exact ${version} private enrollment and preserve S3 TEMP hold`, (t) =>
    checkPrivateEnrollment(t, version))
}

it('both operator catalog gates hold partial 0207 and 0208 and qualify the complete Research successor', async (t) => {
  const w = await open(false, '0206')
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const baseline = await activationGateHolds(c)
    assert.deepEqual(baseline[0], [])
    const poll = 'sophia.runtime_poll(bytea,text,text,bigint,integer)'
    const recover = 'sophia.creative_flow_research_authorized(sophia.creative_flow_research_runs,boolean)'
    const writer = 'sophia.start_qualified_work_research(uuid,uuid,text,text)'
    const previous = await functionDefinitions(c, [poll, writer])
    const recovery = readFileSync('db/migrations/0207_creative_flow_research_receipt_recovery.sql', 'utf8')
    const ordering = readFileSync('db/migrations/0208_runtime_poll_lock_order.sql', 'utf8')
    await assertActivationMutation(
      c,
      baseline,
      recovery.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, ''),
      EXECUTION_DEFINITION_HOLD + poll,
    )
    await assertActivationMutation(
      c,
      baseline,
      ordering.replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, ''),
      EXECUTION_DEFINITION_HOLD + recover,
    )
    await c.query(recovery)
    await c.query(ordering)
    assert.deepEqual(await activationGateHolds(c), baseline)
    for (const { signature, definition } of previous)
      await assertActivationMutation(c, baseline, definition, EXECUTION_DEFINITION_HOLD + signature)
    await assertActivationMutation(
      c,
      baseline,
      `ALTER FUNCTION ${recover} OWNER TO sophia_api`,
      EXECUTION_DEFINITION_HOLD + recover,
    )
    await assertActivationMutation(
      c,
      baseline,
      `GRANT EXECUTE ON FUNCTION ${recover} TO PUBLIC`,
      `required: function ACL changed: ${recover} / PUBLIC`,
    )
    await assertActivationMutation(
      c,
      baseline,
      `REVOKE EXECUTE ON FUNCTION ${poll} FROM sophia_api`,
      `required: function ACL changed: ${poll} / sophia_api`,
    )
  } finally {
    c.release(true)
  }
})

it('both operator catalog gates qualify the complete 0211 Research delivery profile over 0210', async (t) => {
  const w = await open(false, '0210')
  t.after(() => close(w))
  await cutover(w)
  await enable(w)
  const c = await w.owner.connect()
  try {
    await c.query('SET search_path=pg_catalog')
    const baseline = await activationGateHolds(c)
    assert.deepEqual(baseline[0], [])
    const mailbox = 'sophia.creative_flow_research_delivery_mailbox'
    const relationHold =
      'semantic: Creative Flow scoped storage or authority changed: creative_flow_research_delivery_mailbox'
    const reader = 'sophia.read_work_research_delivery(uuid,uuid,uuid,text)'
    await assertActivationMutation(c, baseline, `CREATE TABLE ${mailbox}(body bytea)`, relationHold)
    await assertActivationMutation(
      c,
      baseline,
      "CREATE FUNCTION sophia.prune_work_research_delivery() RETURNS void LANGUAGE sql AS 'SELECT NULL::void'",
      EXECUTION_DEFINITION_HOLD + reader,
    )
    await c.query(readFileSync('db/migrations/0211_creative_flow_research_delivery.sql', 'utf8'))
    assert.deepEqual(await activationGateHolds(c), baseline)
    const cases = [
      [`DROP FUNCTION ${reader}`, EXECUTION_DEFINITION_HOLD + reader],
      [`ALTER FUNCTION ${reader} SET statement_timeout=1000`, EXECUTION_DEFINITION_HOLD + reader],
      [
        `GRANT EXECUTE ON FUNCTION ${reader} TO sophia_worker`,
        'required: function ACL changed: ' + reader + ' / sophia_worker',
      ],
      [
        `REVOKE EXECUTE ON FUNCTION ${reader} FROM sophia_api`,
        'required: function ACL changed: ' + reader + ' / sophia_api',
      ],
      [`GRANT SELECT(body) ON ${mailbox} TO sophia_api`, relationHold],
      [`ALTER TABLE ${mailbox} DISABLE ROW LEVEL SECURITY`, relationHold],
      [`ALTER TABLE ${mailbox} ADD COLUMN unexpected text`, relationHold],
      [
        `CREATE INDEX extra_research_delivery ON ${mailbox}(expires_at)`,
        'semantic: unexpected joined Creative Flow index: creative_flow_research_delivery_mailbox.extra_research_delivery',
      ],
      [
        "CREATE FUNCTION sophia.prune_work_research_delivery(integer) RETURNS integer LANGUAGE sql AS 'SELECT 1'",
        'semantic: unexpected Creative Flow function: sophia.prune_work_research_delivery(integer)',
      ],
    ] as const
    for (const [sql, expected] of cases) await assertActivationMutation(c, baseline, sql, expected)
  } finally {
    c.release(true)
  }
})
