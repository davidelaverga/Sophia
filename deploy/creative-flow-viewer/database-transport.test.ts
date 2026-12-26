import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { viewerPool, viewerTransport } from './authority.ts'

const direct = 'postgresql://sophia_creative_flow_viewer:fictional-fixture@db.example.invalid/postgres'
const mode = 'supavisor-session-v1'
const session =
  'postgresql://sophia_creative_flow_viewer.ikigawvpaxnvdjzzzhws:fictional-fixture@aws-0-us-west-1.pooler.supabase.com:5432/postgres'
const ca = await readFile(new URL('../supabase/prod-ca-2021.crt', import.meta.url), 'utf8')

test('direct is the default and the exact session binding requires explicit opt-in and its pinned CA', async () => {
  assert.equal(viewerTransport(undefined), 'direct')
  assert.equal(viewerTransport('direct'), 'direct')
  assert.equal(viewerTransport(mode), mode)
  assert.throws(() => viewerTransport('transaction'), /transport unavailable/u)
  assert.throws(() => viewerTransport(''), /transport unavailable/u)
  assert.throws(() => viewerPool(session), /binding unavailable/u)
  assert.throws(() => viewerPool(session, mode), /root unavailable/u)
  assert.throws(() => viewerPool(session, mode, 'untrusted fixture root'))
  const directPool = viewerPool(direct)
  const sessionPool = viewerPool(session, mode, ca + ca)
  try {
    assert.deepEqual(directPool.options.ssl, { rejectUnauthorized: true })
    assert.deepEqual(sessionPool.options.ssl, { rejectUnauthorized: true, ca })
    assert.equal(directPool.options.max, 1)
    assert.equal(sessionPool.options.max, 1)
    assert.equal(sessionPool.options.query_timeout, 2500)
    assert.equal(sessionPool.totalCount, 0)
  } finally {
    await directPool.end()
    await sessionPool.end()
  }
})

test('the session opt-in rejects another tenant, host, port, role, database and TLS overrides', () => {
  for (const binding of [
    direct,
    session.replace('ikigawvpaxnvdjzzzhws', 'other-project'),
    session.replace('aws-0-', 'aws-1-'),
    session.replace('supabase.com', 'supabase.com.example.invalid'),
    session.replace(':5432', ':6543'),
    session.replace(':5432', ''),
    session.replace('_viewer.', '_api.'),
    session.replace('/postgres', '/other'),
    session.replace('fictional-fixture', ''),
    `${session}?sslmode=disable`,
    `${session}#fragment`,
  ]) {
    assert.throws(() => viewerPool(binding, mode, ca), /binding unavailable/u)
  }
})
