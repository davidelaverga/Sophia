// Image jobs end to end on a disposable database (S1-06, 0206, A114): a member asks with a text brief, the API's
// runner sends it (Google replaced by a stand-in that answers like the Interactions API), stores the image once and
// settles; the member reads the job with a signed URL. Run with pnpm test:db.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { after, before, it } from 'node:test'
import type { FastifyInstance } from 'fastify'
import pg from 'pg'
import { createPool } from '@sophia/persistence'
import { createTestDatabase, seedProject, type TestDatabase } from '@sophia/test-support'
import { syntheticWorkAuth } from '../../scripts/synthetic-work-seed.ts'
import { buildApp, writeOnceStore } from '../app.ts'
import { memoryByteStore } from '../byte-store.ts'
import type { SendOptions, SendResult } from '../images/google-image-send.ts'
import { ImageRunner } from '../images/image-runner.ts'

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const IHDR = [0x49, 0x48, 0x44, 0x52]
const PNG = new Uint8Array([
  0x89,
  0x50,
  0x4e,
  0x47,
  0x0d,
  0x0a,
  0x1a,
  0x0a,
  ...u32(13),
  ...IHDR,
  ...u32(1344),
  ...u32(768),
  8,
  6,
  0,
  0,
  0,
])

let database: TestDatabase
let pool: pg.Pool
let owner: pg.Pool
let app: FastifyInstance
let off: FastifyInstance
let runner: ImageRunner
let projectId: string
let auth: Awaited<ReturnType<typeof syntheticWorkAuth>>
const memory = memoryByteStore()
const sent: SendOptions[] = []

const google = (options: SendOptions): Promise<SendResult> => {
  sent.push(options)
  return Promise.resolve({
    kind: 'answered',
    elapsedMs: 5,
    answer: {
      id: 'int-test',
      status: 'completed',
      steps: [
        {
          type: 'model_output',
          content: [{ type: 'image', mime_type: 'image/png', data: Buffer.from(PNG).toString('base64') }],
        },
      ],
      usage: { total_output_tokens: 1120 },
    },
  })
}

before(async () => {
  database = await createTestDatabase(undefined, { assembler: false })
  pool = createPool(database.apiUrl)
  owner = new pg.Pool({ connectionString: database.ownerUrl })
  auth = await syntheticWorkAuth()
  const { admin, editor, viewer } = auth.actors
  ;({ projectId } = await seedProject(database.ownerUrl, { admin, editors: [editor], viewers: [viewer] }))
  const store = writeOnceStore(pool, memory)
  assert.ok(store)
  runner = new ImageRunner(pool, store, { apiKey: 'test-key', log: () => undefined, send: google, everyMs: 50 })
  runner.start()
  app = buildApp({ pool, verifyActor: auth.verifyActor, byteStore: memory, imageRunner: runner })
  off = buildApp({ pool, verifyActor: auth.verifyActor, byteStore: memory })
})

after(async () => {
  runner.stop()
  await app.close()
  await off.close()
  await pool.end()
  await owner.end()
  await database.drop()
})

const tokenFor = (role: string) => {
  const identity = auth.identities.find((item) => item.role === role)
  assert.ok(identity)
  return identity.token
}

const request = () => ({
  projectId,
  prompt: 'A quiet harbour at dawn, ink and violet',
  referenceAssetIds: [],
  modelRoute: 'image-google',
  operation: 'generate',
  outputCount: 1,
  aspectRatio: '16:9',
})

const start = (target: FastifyInstance, role: string, key = randomUUID()) =>
  target.inject({
    method: 'POST',
    url: '/api/v1/assets/image-jobs',
    headers: { authorization: `Bearer ${tokenFor(role)}`, 'idempotency-key': key },
    payload: request(),
  })

const read = (role: string, jobId: string) =>
  app.inject({
    method: 'GET',
    url: `/api/v1/assets/image-jobs/${jobId}`,
    headers: { authorization: `Bearer ${tokenFor(role)}` },
  })

async function settled(jobId: string): Promise<Record<string, unknown>> {
  for (let i = 0; i < 100; i += 1) {
    const job = read('editor', jobId).then((r) => r.json<Record<string, unknown>>())
    const body = await job
    if (body.settledAt) return body
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error('the image job did not settle')
}

it('an editor asks with a text brief; the image is generated, stored once and readable by members', async () => {
  const response = await start(app, 'editor')
  assert.equal(response.statusCode, 202, response.body)
  const { jobId, state } = response.json<{ jobId: string; state: string }>()
  assert.equal(state, 'pending')
  const job = await settled(jobId)
  assert.equal(job.state, 'succeeded')
  assert.equal(job.outcome, 'images')
  assert.equal(sent.length, 1)
  assert.equal(sent[0]?.apiKey, 'test-key')
  assert.deepEqual(sent[0]?.body.input, [{ type: 'text', text: 'A quiet harbour at dawn, ink and violet' }])
  const [candidate] = job.candidates as Array<Record<string, unknown>>
  assert.ok(candidate)
  assert.equal(candidate.width, 1344)
  assert.equal(candidate.height, 768)
  assert.equal(typeof candidate.url, 'string')
  assert.ok(!('storageKey' in candidate))
  const stored = memory.objects.get(`${projectId}/${String(candidate.sourceId)}`)
  assert.ok(stored)
  assert.equal(createHash('sha256').update(stored).digest('hex'), candidate.sha256)
  const { rows } = await owner.query<{ settled_micros: string }>(
    'SELECT settled_micros FROM sophia.image_jobs WHERE job_id=$1',
    [jobId],
  )
  assert.equal(rows[0]?.settled_micros, '33600')
  assert.equal((await read('viewer', jobId)).statusCode, 200)
  const outsider = await read('outsider', jobId)
  assert.equal(outsider.statusCode, 404, outsider.body)
})

it('the same key answers the same job; a viewer cannot start one; without a runner nothing is queued', async () => {
  const key = randomUUID()
  const first = (await start(app, 'editor', key)).json<{ jobId: string }>()
  const again = (await start(app, 'editor', key)).json<{ jobId: string }>()
  assert.equal(again.jobId, first.jobId)
  await settled(first.jobId)
  assert.equal((await start(app, 'viewer')).statusCode, 403)
  assert.equal((await start(off, 'editor')).statusCode, 503)
})
