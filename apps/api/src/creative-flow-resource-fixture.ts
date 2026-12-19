// Fictional Finch resource metadata for disposable PostgreSQL and locally signed HTTP tests.
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { SignJWT } from 'jose'
import pg from 'pg'
import { createPool } from '@sophia/persistence'
import { createTestDatabase, seedProjectWithMembers } from '@sophia/test-support'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'

export const FINCH = '00000000-0000-4000-8000-0000000000aa'
export const OWNER = '00000000-0000-4000-8000-00000000d001'
export const EDITOR = '00000000-0000-4000-8000-00000000e001'
export const VIEWER = '00000000-0000-4000-8000-00000000f001'
export const OTHER = '00000000-0000-4000-8000-00000000009a'
export const CREATIVE_FLOW_PATH = `/api/v1/projects/${FINCH}/creative-flow-resources`
const SECRET = 'synthetic-finch-resource-auth-test-only'
const ISSUER = 'http://synthetic-auth.invalid/auth/v1'
const MIGRATIONS =
  process.env.SOPHIA_CF04_TEST_MIGRATIONS ?? fileURLToPath(new URL('../../../db/migrations', import.meta.url))

export const signedFinchToken = (actor: string) =>
  new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(actor)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('30m')
    .sign(new TextEncoder().encode(SECRET))

const IDS = [
  '11000000-0000-4000-8000-000000000001',
  '11000000-0000-4000-8000-000000000002',
  '11000000-0000-4000-8000-000000000003',
  '11000000-0000-4000-8000-000000000004',
  '11000000-0000-4000-8000-000000000005',
  '11000000-0000-4000-8000-000000000006',
  '11000000-0000-4000-8000-000000000007',
] as const
const [first, second, unknown, expired, foreign, otherProject, unmarked] = IDS
export const bindings = { first, second, unknown, expired, foreign, otherProject, unmarked }

async function seedPayers(owner: pg.Pool) {
  const payer = randomUUID()
  const secondPayer = randomUUID()
  const editorPayer = randomUUID()
  await owner.query(
    `INSERT INTO sophia.api_accounts(id, owner_id, provider, label, total_cap_usd, separate_ownership_note) VALUES
      ($1,$4,'openai','Finch simulator A',9,NULL),
      ($2,$4,'openai','Finch simulator B',4,'Separate fictional simulated payer'),
      ($3,$5,'openai','Finch editor simulator',12,NULL)`,
    [payer, secondPayer, editorPayer, OWNER, EDITOR],
  )
  return { payer, secondPayer, editorPayer }
}

async function seedFinch(owner: pg.Pool) {
  await seedProjectWithMembers(owner, {
    projectId: FINCH,
    title: 'Finch',
    admin: OWNER,
    editors: [EDITOR],
    viewers: [VIEWER],
  })
  await seedProjectWithMembers(owner, { projectId: OTHER, title: 'Finch comparison', admin: OWNER })
  const { payer, secondPayer, editorPayer } = await seedPayers(owner)
  const rows = [
    [first, FINCH, OWNER, payer, 'a', '2099-12-01T10:00:00Z', 7_000_000],
    [second, FINCH, OWNER, secondPayer, 'b', '2099-12-02T10:00:00Z', 6_000_000],
    [unknown, FINCH, OWNER, payer, 'unknown', '2099-12-03', null],
    [expired, FINCH, OWNER, payer, 'expired', '2000-01-02T10:00:00Z', 7_000_000],
    [foreign, FINCH, EDITOR, editorPayer, 'editor', '2099-12-01T10:00:00Z', 7_000_000],
    [otherProject, OTHER, OWNER, payer, 'other', '2099-12-01T10:00:00Z', 7_000_000],
    [unmarked, FINCH, OWNER, payer, 'unmarked', '2099-12-01T10:00:00Z', 7_000_000],
  ] as const
  for (const [id, project, actor, account, slug, expiry, cap] of rows) {
    await owner.query(
      `INSERT INTO sophia.creative_flow_resources
       (id,project_id,owner_id,account_id,provider_org,provider_project,secret_ref,qualification_ref,
        no_cash_evidence_ref,expiry_evidence,funding_limit_micros)
       VALUES ($1,$2,$3,$4,'org_finch',$5,$6,$7,$8,$9,$10)`,
      [
        id,
        project,
        actor,
        account,
        `proj_finch_${slug}`,
        randomUUID(),
        randomUUID(),
        cap === null ? null : randomUUID(),
        expiry,
        cap,
      ],
    )
    if (id !== unmarked) {
      await owner.query('INSERT INTO sophia.creative_flow_simulated_resources(resource_id) VALUES ($1)', [id])
    }
  }
}

export async function installFinchResourceFixture(simulateAsk = false, includeKnowledge = false) {
  const db = await createTestDatabase(MIGRATIONS)
  const owner = new pg.Pool({ connectionString: db.ownerUrl, max: 2 })
  const api = createPool(db.apiUrl, { max: 4 })
  const worker = createPool(db.workerUrl, { max: 4 })
  const verifyActor = createActorVerifier({ issuer: ISSUER, audience: 'authenticated', secret: SECRET })
  const app = buildApp({
    pool: api,
    verifyActor,
    creativeFlowResourceSimulation: true,
    ...(simulateAsk ? { conversations: true, creativeFlowAskSimulation: true } : {}),
    ...(includeKnowledge
      ? { conversationInputs: true, conversationInputAddressing: true, syntheticSourceBoundWork: true }
      : {}),
  })
  const off = buildApp({ pool: api, verifyActor, conversations: simulateAsk })
  const close = async () => {
    await Promise.all([app.close(), off.close()])
    await Promise.all([api.end(), owner.end(), worker.end()])
    await db.drop()
  }
  try {
    await seedFinch(owner)
    await app.ready()
    await off.ready()
    return { app, off, owner, api, worker, ownerUrl: db.ownerUrl, assemblerUrl: db.assemblerUrl, close }
  } catch (error) {
    await close()
    throw error
  }
}

async function serveFinchResourceFixture() {
  if (!process.send) throw new Error('Finch resource fixture requires a test parent with IPC')
  const fixture = await installFinchResourceFixture()
  process.once('disconnect', () => void fixture.close())
  try {
    const api = await fixture.app.listen({ host: '127.0.0.1', port: 0 })
    const off = await fixture.off.listen({ host: '127.0.0.1', port: 0 })
    process.send({ api, off, token: await signedFinchToken(OWNER), bindings })
  } catch (error) {
    await fixture.close()
    throw error
  }
}

if (import.meta.main) await serveFinchResourceFixture()
