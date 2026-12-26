import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import type { RetainedB2Review } from '@sophia/contracts'
import { B2_ENTRY_DIGEST, currentReview, readB2, sealB2, verifiedB2Bundle, viewB2 } from './retained-b2.ts'

const scope = { projectId: randomUUID(), actorId: randomUUID(), conversationId: randomUUID() }
const work = { ...scope, token: 'fixture', current: () => true }
const review: RetainedB2Review = {
  ...scope,
  grantId: randomUUID(),
  versionId: randomUUID(),
  manifestSha256: 'a'.repeat(64),
  sourcePackageSha256: 'b'.repeat(64),
  entrySha256: B2_ENTRY_DIGEST,
  ownerStatement: 'Confirm after review.',
  feedback: 'Review the source.',
  criterion: 'Check the order.',
  repositoryId: '1',
  repository: 'example/local',
  ref: 'refs/heads/example',
  seedCommit: 'c'.repeat(40),
  expiresAt: new Date(Date.now() + 3600000).toISOString(),
  receipt: null,
}
const html = readFileSync(
  new URL('../../../api/src/fixtures/finch-explore-source/B2-precision.html.fixture', import.meta.url),
  'utf8',
)
const view = { viewId: randomUUID(), entrySha256: review.entrySha256, html }
const signal = new AbortController().signal
const sha = (text: string) => createHash('sha256').update(text).digest('hex')
const reply = (data: unknown) => Response.json(data, { headers: { 'cache-control': 'private, no-store' } })

test('a current signed Work and exact B2 fixture are required', async (t) => {
  assert.equal(sha(html), B2_ENTRY_DIGEST)
  assert.equal(currentReview(review, work), true)
  for (const field of ['actorId', 'projectId', 'conversationId', 'entrySha256', 'expiresAt']) {
    assert.equal(currentReview({ ...review, [field]: randomUUID() }, work), false)
  }
  const network = t.mock.method(globalThis, 'fetch', () => Promise.resolve(reply(view)))
  await assert.rejects(viewB2({ ...work, current: () => false }, review, signal))
  assert.equal(network.mock.callCount(), 0)
  assert.deepEqual(await viewB2(work, review, signal), view)
  network.mock.mockImplementation(() => Promise.resolve(reply({ ...view, html: html + ' ' })))
  await assert.rejects(viewB2(work, review, signal))
  network.mock.mockImplementation(() => Promise.resolve(Response.json(review)))
  await assert.rejects(readB2(work, signal))
})

test('an ambiguous seal sends once and only an authenticated read supplies the saved receipt', async (t) => {
  const receipt = {
    viewId: view.viewId,
    transferId: randomUUID(),
    approvalId: randomUUID(),
    sha256: 'c'.repeat(64),
    sealedAt: new Date().toISOString(),
  }
  const methods: string[] = []
  t.mock.method(globalThis, 'fetch', (_url: string, init: RequestInit) => {
    methods.push(init.method ?? 'GET')
    if (init.method === 'POST') {
      assert.ok(new Headers(init.headers).get('idempotency-key'))
      assert.ok(typeof init.body === 'string')
      assert.equal(JSON.parse(init.body).ownerStatement, review.ownerStatement)
      return Promise.reject(new Error('lost response'))
    }
    return Promise.resolve(reply({ ...review, receipt }))
  })
  await assert.rejects(sealB2(work, review, view, signal), /lost response/)
  const read = await readB2(work, signal)
  assert.deepEqual(read.receipt, receipt)
  await assert.rejects(sealB2(work, read, view, signal))
  assert.deepEqual(methods, ['POST', 'GET'])
})

function sealed(change: Record<string, unknown> = {}) {
  const files = [
    'source.html',
    'index.html',
    'behavior-contract.json',
    'test-vectors.json',
    'brief.txt',
    'build-brief.txt',
  ].map((path) => {
    const text = path.endsWith('.html') ? html : 'fixture · ' + path
    return { path, text, sha256: sha(text) }
  })
  const ids = {
    transferId: randomUUID(),
    approvalId: randomUUID(),
    viewId: view.viewId,
    sealedAt: new Date().toISOString(),
  }
  const { receipt: _unused, ...fields } = review
  const manifest = JSON.stringify({
    ...fields,
    ...ids,
    format: 'sophia.retained-b2-transfer.v1',
    origin: 'retained_archive',
    privateConfirmed: true,
    defaultBranch: 'main',
    versionNumber: 2,
    route: 'manual_owner_codex_subscription',
    effects: ['edit_checkout', 'run_local_tests'],
    executionAuthorized: false,
    paidFallback: false,
    files: files.map(({ path, text, sha256 }) => ({ path, sha256, bytes: Buffer.byteLength(text) })),
    ...change,
  })
  const sha256 = sha(manifest)
  return { bundle: { manifest, sha256, files }, record: { ...review, receipt: { ...ids, sha256 } } }
}

test('the entire six-file download must match the receipt, destination, input, and restrictions', async () => {
  const { bundle, record } = sealed()
  assert.deepEqual(await verifiedB2Bundle(bundle, record), bundle)
  for (const change of [
    { versionNumber: 3 },
    { viewId: randomUUID() },
    { ref: 'refs/heads/main' },
    { paidFallback: true },
    { executionAuthorized: true },
    { route: 'api' },
    { ownerStatement: 'changed' },
  ]) {
    const wrong = sealed(change)
    await assert.rejects(verifiedB2Bundle(wrong.bundle, wrong.record))
  }
  for (const file of bundle.files) {
    const altered = { ...bundle, files: bundle.files.map((f) => (f === file ? { ...f, text: f.text + '!' } : f)) }
    await assert.rejects(verifiedB2Bundle(altered, record))
  }
})
