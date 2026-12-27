import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import type { RetainedB2DigestReview } from '@sophia/contracts'
import { approveB2, currentReview, readB2, readB2ForDownload } from './retained-b2.ts'

const scope = { projectId: randomUUID(), actorId: randomUUID(), conversationId: randomUUID() }
const work = { ...scope, token: 'fixture', current: () => true }
const packageSha256 = 'a'.repeat(64)
const review: RetainedB2DigestReview = {
  versionId: randomUUID(),
  packageSha256,
  expiresAt: new Date(Date.now() + 3600000).toISOString(),
  viewed: false,
  receipt: null,
}
const view = { viewId: randomUUID() }
const receipt = {
  ...view,
  transferId: randomUUID(),
  approvalId: randomUUID(),
  packageSha256,
  sealedAt: new Date().toISOString(),
}
const signal = new AbortController().signal
const reply = (data: unknown) => Response.json(data, { headers: { 'cache-control': 'private, no-store' } })

test('the signed read requires current exact Work, unexpired eligibility and private no-store headers', async (t) => {
  assert.equal(currentReview(review, work), true)
  assert.equal(currentReview({ ...review, expiresAt: new Date(0).toISOString() }, work), false)
  assert.equal(currentReview({ ...review, receipt }, work), false)
  assert.equal(currentReview({ ...review, viewed: true, receipt }, work), true)
  assert.equal(
    currentReview({ ...review, viewed: true, receipt: { ...receipt, packageSha256: 'b'.repeat(64) } }, work),
    false,
  )
  const network = t.mock.method(globalThis, 'fetch', () => Promise.resolve(reply(review)))
  await assert.rejects(readB2({ ...work, current: () => false }, signal))
  await assert.rejects(readB2(work, AbortSignal.abort()))
  assert.equal(network.mock.callCount(), 0)
  assert.deepEqual(await readB2(work, signal), review)
  network.mock.mockImplementation(() => Promise.resolve(Response.json(review)))
  await assert.rejects(readB2(work, signal))
})

test('an ambiguous seal sends once and only an authenticated read supplies the saved receipt', async (t) => {
  const calls: string[] = []
  const keys = new Set<string>()
  const base = `/api/v1/projects/${scope.projectId}/explore/retained-b2-digest/${scope.conversationId}`
  t.mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => {
    const suffix = new URL(url, 'http://localhost').pathname.slice(base.length)
    const headers = new Headers(init.headers)
    assert.equal(headers.get('Authorization'), 'Bearer fixture')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.redirect, 'error')
    assert.equal(init.credentials, 'omit')
    calls.push(`${init.method ?? 'GET'} ${suffix}`.trimEnd())
    if (init.method !== 'POST') return Promise.resolve(reply({ ...review, viewed: true, receipt }))
    const key = headers.get('idempotency-key')
    assert.ok(key && /^[a-f0-9]{64}$/u.test(key))
    keys.add(key)
    assert.ok(typeof init.body === 'string')
    const body: unknown = JSON.parse(init.body)
    const fields = { versionId: review.versionId, packageSha256 }
    if (suffix === '/view') {
      assert.deepEqual(body, fields)
      return Promise.resolve(reply(view))
    }
    assert.equal(suffix, '/seal')
    assert.deepEqual(body, { ...fields, ...view, consent: true })
    return Promise.reject(new Error('lost response'))
  })
  await assert.rejects(approveB2(work, review, signal), /lost response/)
  const read = await readB2(work, signal)
  assert.deepEqual(read.receipt, receipt)
  await assert.rejects(approveB2(work, read, signal))
  await assert.rejects(approveB2(work, { ...read, receipt: null }, signal))
  assert.equal(keys.size, 2)
  assert.deepEqual(calls, ['POST /view', 'POST /seal', 'GET'])
})

test('an unconfirmed view or stale identity between view and seal stops before the seal', async (t) => {
  let current = true
  const network = t.mock.method(globalThis, 'fetch', () => {
    current = false
    return Promise.resolve(reply(view))
  })
  const newWork = { ...work, current: () => current }
  await assert.rejects(approveB2(newWork, review, signal))
  assert.equal(network.mock.callCount(), 1)
  network.mock.mockImplementation(() => Promise.reject(new Error('lost view')))
  current = true
  await assert.rejects(approveB2(newWork, review, signal), /lost view/)
  assert.equal(network.mock.callCount(), 2)
})

test('each export reads the exact signed Work receipt without a body or idempotency key', async (t) => {
  const sealed = { ...review, viewed: true, receipt }
  const route = `/api/v1/projects/${scope.projectId}/explore/retained-b2-digest/${scope.conversationId}`
  const network = t.mock.method(globalThis, 'fetch', (url: string, init: RequestInit) => {
    assert.equal(new URL(url, 'http://localhost').pathname, route)
    assert.equal(init.method ?? 'GET', 'GET')
    assert.equal(init.cache, 'no-store')
    assert.equal(init.body, undefined)
    const headers = new Headers(init.headers)
    assert.equal(headers.get('Authorization'), 'Bearer fixture')
    assert.equal(headers.has('Idempotency-Key'), false)
    return Promise.resolve(reply(sealed))
  })
  assert.deepEqual(await readB2ForDownload(work, sealed, signal), sealed)
  assert.deepEqual(await readB2ForDownload(work, sealed, signal), sealed)
  assert.equal(network.mock.callCount(), 2)

  for (const status of [403, 422, 503]) {
    network.mock.mockImplementation(() => Promise.resolve(new Response(null, { status })))
    await assert.rejects(readB2ForDownload(work, sealed, signal))
  }
  network.mock.mockImplementation(() => Promise.reject(new Error('unavailable')))
  await assert.rejects(readB2ForDownload(work, sealed, signal))
  assert.equal(network.mock.callCount(), 6)
})

test('export refuses a changed seal, digest, version, expiry, consent or current Work', async (t) => {
  const sealed = { ...review, viewed: true, receipt }
  let current = true
  const exactWork = { ...work, current: () => current }
  const network = t.mock.method(globalThis, 'fetch', () => Promise.resolve(reply(sealed)))
  const changedDigest = 'b'.repeat(64)
  for (const changed of [
    { ...sealed, receipt: null },
    { ...sealed, viewed: false },
    { ...sealed, versionId: randomUUID() },
    { ...sealed, packageSha256: changedDigest, receipt: { ...receipt, packageSha256: changedDigest } },
    { ...sealed, expiresAt: new Date(0).toISOString() },
    { ...sealed, expiresAt: new Date(Date.parse(sealed.expiresAt) + 60_000).toISOString() },
    { ...sealed, receipt: { ...receipt, approvalId: randomUUID() } },
    { ...sealed, receipt: { ...receipt, transferId: randomUUID() } },
    { ...sealed, receipt: { ...receipt, viewId: randomUUID() } },
    { ...sealed, receipt: { ...receipt, sealedAt: new Date(Date.parse(receipt.sealedAt) + 1000).toISOString() } },
  ]) {
    network.mock.mockImplementation(() => Promise.resolve(reply(changed)))
    await assert.rejects(readB2ForDownload(exactWork, sealed, signal))
  }
  network.mock.mockImplementation(() => {
    current = false
    return Promise.resolve(reply(sealed))
  })
  await assert.rejects(readB2ForDownload(exactWork, sealed, signal))
  await assert.rejects(readB2ForDownload(exactWork, sealed, signal))
  assert.equal(network.mock.callCount(), 11)
})
