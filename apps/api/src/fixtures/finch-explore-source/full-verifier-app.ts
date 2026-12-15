import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { request as httpsRequest, type Server } from 'node:https'
import { fileURLToPath } from 'node:url'
import Fastify, { type FastifyInstance } from 'fastify'
import { jwtVerify, SignJWT } from 'jose'
import type pg from 'pg'

const issuer = 'finch-local-return'
const secret = new TextEncoder().encode('finch-local-test-only-signed-role-sessions')
const audience = 'finch-fixture'
const assembly = 'fixture-build-original'
const explanation =
  'In this fictional scenario the vessel ran an additional generator during a planned maintenance exercise.'
const bytesSha = (value: Buffer) => createHash('sha256').update(value).digest('hex')
const sha = (value: unknown) => bytesSha(Buffer.from(JSON.stringify(value)))

type Role = 'chiefEngineer' | 'vesselMember' | 'shoreAnalyst'
type Principals = Record<Role, string>
type State = { explanation: string | null; assignment: string | null; audit: string[] }
type ShoreState = State & { session: string; status: string }
type Scope = { incident: string }

interface ServingConfig {
  environment: string
  deploymentId: string
  storage: 'finch_fixture_v1' | 'finch_fixture_v2' | 'finch_fixture_source'
}

function object(value: unknown): object {
  assert.ok(value !== null && typeof value === 'object')
  return value
}
function stringField(record: object, key: string) {
  const value: unknown = Reflect.get(record, key)
  assert.ok(typeof value === 'string', key)
  return value
}
async function servingIdentity() {
  const configBytes = await readFile(new URL('./finch-serving.json', import.meta.url))
  const entry = object(JSON.parse(configBytes.toString('utf8')))
  const storage = stringField(entry, 'storage')
  assert.ok(storage === 'finch_fixture_v1' || storage === 'finch_fixture_v2' || storage === 'finch_fixture_source')
  const config: ServingConfig = {
    storage,
    environment: stringField(entry, 'environment'),
    deploymentId: stringField(entry, 'deploymentId'),
  }
  const cwd = fileURLToPath(new URL('.', import.meta.url))
  const deployedSha = execFileSync('git', ['-C', cwd, 'rev-parse', '--verify', 'HEAD'], { encoding: 'utf8' }).trim()
  return {
    config,
    identity: {
      environment: config.environment,
      deploymentId: config.deploymentId,
      deployedSha,
      mappingSourceSha: deployedSha,
      artifactSha256: bytesSha(await readFile(new URL(import.meta.url))),
      configurationSha256: bytesSha(configBytes),
    },
  }
}

function registerIncidents(app: FastifyInstance<Server>, owner: pg.Pool, storage: ServingConfig['storage']) {
  const actors = new Map<string, Principals>()
  app.get<{ Params: Scope }>('/incident/:incident', async (request, reply) => {
    const { incident } = request.params
    const actor = await authenticatedPrincipal(request.headers.authorization)
    if (!actor?.jti || actor.sub !== actors.get(incident)?.shoreAnalyst) return reply.code(403).send()
    const { rows } = await owner.query<State>(`SELECT explanation,assignment,audit FROM ${storage} WHERE id=$1`, [
      incident,
    ])
    const row = rows[0]
    assert.ok(row)
    return { ...row, session: actor.jti, status: row.assignment ? 'assigned' : 'awaiting_assignment' }
  })
  app.post<{ Params: Scope & { operation: string }; Body: { explanation?: string } }>(
    '/incident/:incident/:operation',
    async (request, reply) => {
      const { incident, operation } = request.params
      const actor = await authenticatedPrincipal(request.headers.authorization)
      const principals = actors.get(incident)
      if (!actor || !principals) return reply.code(401).send()
      if (operation === 'explanation') {
        if (actor.sub !== principals.chiefEngineer) return reply.code(403).send()
        const text = request.body.explanation?.trim()
        if (!text) return reply.code(422).send()
        await owner.query(`UPDATE ${storage} SET explanation=$2,audit=array_append(audit,'explanation') WHERE id=$1`, [
          incident,
          text,
        ])
      } else if (operation === 'assignment') {
        if (actor.sub !== principals.shoreAnalyst) return reply.code(403).send()
        const assigned = await owner.query(
          `UPDATE ${storage} SET assignment='review',audit=array_append(audit,'assignment') WHERE id=$1 AND explanation IS NOT NULL`,
          [incident],
        )
        if (assigned.rowCount === 0) return reply.code(409).send()
      } else {
        return reply.code(404).send()
      }
      return reply.code(204).send()
    },
  )
  return async (incident: string, principals: Principals) => {
    await owner.query(`INSERT INTO ${storage}(id) VALUES($1)`, [incident])
    actors.set(incident, principals)
  }
}

export async function startFinchBackend(owner: pg.Pool, tls: { key: Buffer; cert: Buffer }, port: number) {
  const { config, identity: facts } = await servingIdentity()
  await owner.query(
    `CREATE TABLE IF NOT EXISTS ${config.storage} (id uuid PRIMARY KEY, explanation text, assignment text, audit text[] NOT NULL DEFAULT ARRAY[]::text[])`,
  )
  const app = Fastify({ https: tls })
  app.get('/fixture/serving-identity', (_, reply) => reply.header('x-finch-fixture-assembly', assembly).send(facts))
  const register = registerIncidents(app, owner, config.storage)
  const origin = new URL(await app.listen({ host: '127.0.0.1', port })).origin
  return { origin, register, close: () => app.close() }
}

export type ServedFinch = Awaited<ReturnType<typeof startFinchBackend>>

async function authenticatedPrincipal(header: string | undefined) {
  if (!header?.startsWith('Bearer ')) return null
  return (await jwtVerify(header.slice(7), secret, { issuer, audience })).payload
}

async function session(actor: string, id: string) {
  const token = await new SignJWT()
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(actor)
    .setJti(id)
    .setExpirationTime('5m')
    .sign(secret)
  return 'Bearer ' + token
}

export function finchClient(origin: string, ca: Buffer) {
  const address = new URL(origin)
  assert.equal(address.hostname, '127.0.0.1')
  return {
    origin: address.origin,
    request(path: string, authorization?: string, payload?: object): Promise<Response> {
      return new Promise((resolve, reject) => {
        const headers = {
          ...(authorization ? { authorization } : {}),
          ...(payload ? { 'content-type': 'application/json' } : {}),
        }
        const req = httpsRequest(
          new URL(address.origin + path),
          {
            method: payload ? 'POST' : 'GET',
            ca,
            headers,
            agent: false,
            timeout: 5000,
          },
          (response) => {
            const chunks: Buffer[] = []
            response.on('data', (chunk: Buffer) => chunks.push(chunk))
            response.on('error', reject)
            response.on('end', () => {
              const status = response.statusCode ?? 500
              resolve(
                new Response(status === 204 ? null : Buffer.concat(chunks).toString('utf8'), {
                  status,
                  headers:
                    typeof response.headers['x-finch-fixture-assembly'] === 'string'
                      ? { 'x-finch-fixture-assembly': response.headers['x-finch-fixture-assembly'] }
                      : {},
                }),
              )
            })
          },
        )
        req.on('error', reject)
        req.on('timeout', () => req.destroy(new Error('Finch loopback request timed out')))
        req.end(payload ? JSON.stringify(payload) : undefined)
      })
    },
  }
}

type FinchClient = ReturnType<typeof finchClient>

export async function observeFinchServing(client: FinchClient) {
  const response = await client.request('/fixture/serving-identity')
  assert.equal(response.status, 200)
  const measured = object(await response.json())
  const identity = {
    environment: stringField(measured, 'environment'),
    deploymentId: stringField(measured, 'deploymentId'),
    deployedSha: stringField(measured, 'deployedSha'),
    mappingSourceSha: stringField(measured, 'mappingSourceSha'),
    artifactSha256: stringField(measured, 'artifactSha256'),
    configurationSha256: stringField(measured, 'configurationSha256'),
    deploymentReference: client.origin,
  }
  const observedAssembly = response.headers.get('x-finch-fixture-assembly')
  assert.ok(observedAssembly)
  return { identity, assembly: observedAssembly, observedAt: new Date().toISOString() }
}

async function readShore(client: FinchClient, path: string, authorization: string): Promise<ShoreState> {
  const response = await client.request(path, authorization)
  assert.equal(response.status, 200)
  const value = object(await response.json())
  const savedExplanation: unknown = Reflect.get(value, 'explanation')
  const assignment: unknown = Reflect.get(value, 'assignment')
  const audit: unknown = Reflect.get(value, 'audit')
  assert.ok(savedExplanation === null || typeof savedExplanation === 'string')
  assert.ok(assignment === null || typeof assignment === 'string')
  assert.ok(Array.isArray(audit) && audit.every((entry: unknown): entry is string => typeof entry === 'string'))
  return {
    explanation: savedExplanation,
    assignment,
    audit,
    session: stringField(value, 'session'),
    status: stringField(value, 'status'),
  }
}

async function exerciseRoleSequence(client: FinchClient, path: string, principals: Principals) {
  const shoreId = randomUUID()
  const shore = await session(principals.shoreAnalyst, shoreId)
  const chief = await session(principals.chiefEngineer, randomUUID())
  const vessel = await session(principals.vesselMember, randomUUID())
  const explain = async (authorization: string, text: string) =>
    (await client.request(path + '/explanation', authorization, { explanation: text })).status
  const assign = async (authorization: string) => (await client.request(path + '/assignment', authorization, {})).status
  const F03 = (await explain(chief, '')) === 422 && (await assign(shore)) === 409
  let whitespaceRejections = 0
  for (const blank of ['   ', '\t', '\n', ' \t\n ']) {
    if ((await explain(chief, blank)) === 422 && (await assign(shore)) === 409) whitespaceRejections++
  }
  const F05 = (await explain(vessel, explanation)) === 403
  const shoreDenied = (await explain(shore, explanation)) === 403
  const earlyDenied = (await assign(shore)) === 409
  const chiefAssignmentDenied = (await assign(chief)) === 403
  const before = await readShore(client, path, shore)
  assert.deepEqual([before.explanation, before.assignment, before.audit], [null, null, []])
  const F07 = (await explain(chief, explanation)) === 204 && chiefAssignmentDenied
  const afterExplanation = await readShore(client, path, shore)
  const F08 = afterExplanation.explanation === explanation && (await assign(shore)) === 204
  const final = await readShore(client, path, shore)
  const directDeniedRequests = [F05, shoreDenied, earlyDenied, chiefAssignmentDenied].filter(Boolean).length
  return {
    final,
    directDeniedRequests,
    whitespaceRejections,
    cases: {
      F03,
      F04: whitespaceRejections === 4,
      F05,
      F06: shoreDenied && earlyDenied,
      F07,
      F08,
      F13: directDeniedRequests === 4,
    },
  }
}

export async function measureFinchBackend(served: ServedFinch, client: FinchClient) {
  const before = await observeFinchServing(client)
  const incident = randomUUID()
  const path = '/incident/' + incident
  const principals = { chiefEngineer: randomUUID(), vesselMember: randomUUID(), shoreAnalyst: randomUUID() }
  await served.register(incident, principals)
  const observed = await exerciseRoleSequence(client, path, principals)
  const headers = await session(principals.shoreAnalyst, randomUUID())
  const fresh = await readShore(client, path, headers)
  const after = await observeFinchServing(client)
  assert.deepEqual(after.identity, before.identity)
  const value = (row: ShoreState) => [incident, row.explanation, row.assignment, row.status]
  const beforeSha256 = sha(value(observed.final))
  const readbackSha256 = sha(value(fresh))
  const F14 =
    beforeSha256 === readbackSha256 &&
    fresh.session !== observed.final.session &&
    fresh.explanation === explanation &&
    fresh.assignment === 'review' &&
    fresh.status === 'assigned'
  assert.deepEqual(fresh.audit, ['explanation', 'assignment'])
  return {
    serving: { before, after },
    observation: {
      identity: after.identity,
      principals,
      directDeniedRequests: observed.directDeniedRequests,
      whitespaceRejections: observed.whitespaceRejections,
      cases: { ...observed.cases, F14 },
      persistence: {
        beforeSha256,
        readbackSha256,
        priorShoreSession: observed.final.session,
        freshShoreSession: fresh.session,
        auditSha256: sha(fresh.audit),
      },
    },
  }
}
