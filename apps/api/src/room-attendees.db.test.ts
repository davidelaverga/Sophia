// Who is in a room, as the Work list's HTTP answers carry it (A73, issue #565), through the real app and a FAKE room
// server that speaks LiveKit's RoomService: a member and a guest with one name stay two entries, only the guest marked,
// on the active list and on the archived one.
import { randomUUID } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { FastifyInstance } from 'fastify'
import { SignJWT } from 'jose'
import type pg from 'pg'
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { parseSnapshot } from '@sophia/contracts/validate'
import { createPool } from '@sophia/persistence'
import { createTestDatabase, seedProject, type TestDatabase } from '@sophia/test-support'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'

const SECRET = 'synthetic-test-secret-at-least-32-bytes-long!!'
const ISSUER = 'https://synthetic.supabase.test/auth/v1'
const A = randomUUID() // admin of both projects, who reads the lists

let db: TestDatabase
let pool: pg.Pool
let app: FastifyInstance
let server: Server
/** Who the fake room server says is in each room, by room id. */
const rooms = new Map<string, Array<{ identity: string; name: string; metadata: string }>>()
let active: { projectId: string; roomId: string }
let archived: { projectId: string; roomId: string }

const token = (sub: string) =>
  new SignJWT({ role: 'authenticated', email: `${sub.slice(0, 8)}@sophia.test` })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(SECRET))

const read = async (url: string) => {
  const res = await app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${await token(A)}` } })
  return { status: res.statusCode, json: res.json<{ projects: Array<{ projectId: string; room: unknown }> }>() }
}

const roomIn = async (url: string, projectId: string) =>
  (await read(url)).json.projects.find((p) => p.projectId === projectId)?.room

/** A project, its room made (the snapshot opens it), its room id. */
async function project(title: string) {
  const seed = await seedProject(db.ownerUrl, { title, admin: A })
  const snap = await read(`/api/v1/projects/${seed.projectId}/snapshot`)
  return { projectId: seed.projectId, roomId: parseSnapshot(snap.json).room.id }
}

/** RoomService over Twirp JSON, as livekit-server-sdk asks it: the rooms that exist, and who is in one. */
function fakeRoomServer(): Server {
  return createServer((req, res) => {
    let body = ''
    req.on('data', (chunk: Buffer) => (body += chunk.toString()))
    req.on('end', () => {
      const asked = (body ? JSON.parse(body) : {}) as { names?: string[]; room?: string }
      res.setHeader('content-type', 'application/json')
      if (req.url?.endsWith('/ListRooms')) {
        const names = (asked.names ?? []).filter((n) => rooms.has(n))
        res.end(JSON.stringify({ rooms: names.map((name) => ({ name })) }))
      } else if (req.url?.endsWith('/ListParticipants')) {
        res.end(JSON.stringify({ participants: rooms.get(asked.room ?? '') ?? [] }))
      } else res.end('{}')
    })
  })
}

before(async () => {
  db = await createTestDatabase()
  pool = createPool(db.apiUrl, { max: 6 })
  server = fakeRoomServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  const verifyActor = createActorVerifier({ issuer: ISSUER, audience: 'authenticated', secret: SECRET })
  const livekit = {
    url: `ws://127.0.0.1:${String(port)}`,
    apiKey: 'devkey',
    apiSecret: 'livekit-test-secret-32-bytes!!!!',
  }
  app = buildApp({ pool, verifyActor, livekit })
  active = await project('Pilot')
  archived = await project('Last year')
  const res = await app.inject({
    method: 'POST',
    url: `/api/v1/projects/${archived.projectId}/archive`,
    headers: { authorization: `Bearer ${await token(A)}`, 'idempotency-key': randomUUID() },
    payload: { archived: true },
  })
  assert.equal(res.statusCode, 200)
})

after(async () => {
  await app?.close()
  await new Promise((resolve) => server?.close(resolve))
  await pool?.end()
  await db?.drop()
})

const two = [
  { identity: randomUUID(), name: 'Lucía', metadata: JSON.stringify({ role: 'editor' }) },
  { identity: 'sophia', name: 'Sophia', metadata: JSON.stringify({ sophia: true }) },
  { identity: `guest-${randomUUID()}`, name: 'Lucía', metadata: JSON.stringify({ guest: true }) },
]
const LUCIAS = {
  people: ['Lucía', 'Lucía'],
  attendees: [
    { name: 'Lucía', guest: false },
    { name: 'Lucía', guest: true },
  ],
  sophia: true,
}

describe('who is in a room, on the Work lists (A73)', () => {
  it('keeps a member and a guest with one name apart, only the guest marked, on the active list', async () => {
    rooms.set(active.roomId, two)
    assert.deepEqual(await roomIn('/api/v1/projects', active.projectId), LUCIAS)
  })

  it('says the same on the archived list', async () => {
    rooms.set(archived.roomId, two)
    assert.deepEqual(await roomIn('/api/v1/projects/archived', archived.projectId), LUCIAS)
  })

  it('answers a room nobody opened with empty lists', async () => {
    rooms.delete(active.roomId)
    assert.deepEqual(await roomIn('/api/v1/projects', active.projectId), { people: [], attendees: [], sophia: false })
  })
})
