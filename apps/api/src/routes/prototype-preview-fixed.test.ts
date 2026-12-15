import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer, request } from 'node:http'
import { test, type TestContext } from 'node:test'
import {
  FIXED_PREVIEW_DOCUMENT,
  FIXED_PREVIEW_ENTRY,
  FIXED_PREVIEW_SHELL,
  PREVIEW_CAPABILITY_HEADER,
  prototypePreviewTransport,
} from '../prototype-preview-transport.ts'
import type { PreviewHost } from './prototype-preview-content.ts'
import { createFixedPrototypePreviewHandler } from './prototype-preview-fixed.ts'

const previewOrigin = 'https://prototype.example.test'
const studioOrigin = 'https://studio.example.test'
const host = new URL(previewOrigin).host
const permit = 'a'.repeat(64)
const now = Date.UTC(2026, 11, 14)
const bytes = Buffer.from('<!doctype html><main><button>Fictional Finch acknowledgement</button></main>\r\n')
const entry = {
  bytes,
  byteLength: bytes.length,
  entrySha256: createHash('sha256').update(bytes).digest('hex'),
  expiresAt: new Date(now + 59_000).toISOString(),
}
const frame = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe' }
const check = { origin: studioOrigin, [PREVIEW_CAPABILITY_HEADER]: permit }
const form = { ...frame, origin: studioOrigin, 'content-type': 'application/x-www-form-urlencoded' }

async function listener(t: TestContext, config: Pick<PreviewHost, 'readPermit' | 'recordServed'>) {
  const handle = createFixedPrototypePreviewHandler({ previewOrigin, studioOrigin, now: () => now, ...config })
  const server = createServer((req, res) => {
    void handle(req).then(
      async (response) => {
        res.writeHead(response.status, Object.fromEntries(response.headers))
        res.end(Buffer.from(await response.arrayBuffer()))
      },
      () => res.destroy(),
    )
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const { port } = address
  return (method: string, path: string, headers: Record<string, string | string[]> = {}, body?: string) =>
    new Promise<{ status: number | undefined; headers: Record<string, string | string[] | undefined>; body: Buffer }>(
      (resolve, reject) => {
        const req = request(
          {
            hostname: '127.0.0.1',
            port,
            path,
            method,
            headers: { host, ...headers },
            signal: AbortSignal.timeout(3000),
          },
          (res) => {
            const chunks: Buffer[] = []
            res.on('data', (chunk: Buffer) => chunks.push(chunk))
            res.on('error', reject)
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
          },
        )
        req.on('error', reject)
        req.end(body)
      },
    )
}

test('fixed preview is explicit and refuses an ambiguous transport setting', () => {
  for (const value of [undefined, 'off', 'legacy']) assert.equal(prototypePreviewTransport(value), 'legacy')
  assert.equal(prototypePreviewTransport('fixed-v1'), 'fixed-v1')
  assert.throws(() => prototypePreviewTransport('on'), /fixed-v1/)
})

test('fixed paths verify the entry, serve the opaque presentation, and recheck after reload or revocation', async (t) => {
  let expiresAt = entry.expiresAt
  let authorizedToServe = true
  let resolved = 0
  let served = 0
  const send = await listener(t, {
    readPermit(candidate) {
      assert.equal(candidate, permit)
      resolved++
      return Promise.resolve({ ...entry, expiresAt })
    },
    recordServed(candidate) {
      assert.equal(candidate, permit)
      if (authorizedToServe) served++
      return Promise.resolve(authorizedToServe)
    },
  })

  const preflight = await send('OPTIONS', FIXED_PREVIEW_ENTRY, {
    origin: studioOrigin,
    'access-control-request-method': 'HEAD',
    'access-control-request-headers': PREVIEW_CAPABILITY_HEADER,
  })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers['access-control-allow-origin'], studioOrigin)
  assert.equal(preflight.headers['access-control-allow-headers'], PREVIEW_CAPABILITY_HEADER)
  assert.equal(preflight.headers['access-control-allow-credentials'], undefined)
  const shell = await send('GET', FIXED_PREVIEW_SHELL, frame)
  assert.equal(shell.status, 200)
  assert.match(shell.body.toString(), /preview-target/)
  assert.match(
    String(shell.headers['content-security-policy']),
    /frame-src https:\/\/prototype\.example\.test\/preview\/document/,
  )
  assert.ok(!shell.body.includes(permit))
  assert.equal(resolved, 0)

  const checked = await send('HEAD', FIXED_PREVIEW_ENTRY, check)
  assert.equal(checked.status, 200)
  assert.equal(checked.headers['x-sophia-preview-entry-sha256'], entry.entrySha256)
  assert.equal(checked.body.length, 0)
  const download = await send('GET', FIXED_PREVIEW_ENTRY, check)
  assert.equal(download.status, 200)
  assert.deepEqual(download.body, bytes)
  assert.match(String(download.headers['content-disposition']), /^attachment/)
  assert.equal(served, 0)

  const document = () => send('POST', FIXED_PREVIEW_DOCUMENT, form, 'permit=' + permit)
  const opened = await document()
  assert.equal(opened.status, 200)
  assert.match(opened.body.toString(), /Fictional Finch acknowledgement/)
  assert.match(opened.body.toString(), /preview-channel/)
  assert.ok(!opened.body.includes(permit))
  assert.match(
    String(opened.headers['content-security-policy']),
    /connect-src 'none'.*form-action 'none'.*sandbox allow-scripts$/,
  )
  assert.equal(opened.headers['referrer-policy'], 'no-referrer')
  assert.equal(opened.headers['cache-control'], 'no-store, private')
  assert.equal(opened.headers['set-cookie'], undefined)
  assert.equal(served, 1)

  authorizedToServe = false
  assert.equal((await document()).status, 404)
  assert.equal(resolved, 4)
  assert.equal(served, 1)

  expiresAt = new Date(now).toISOString()
  const expired = await send('HEAD', FIXED_PREVIEW_ENTRY, check)
  assert.equal(expired.status, 404)
  assert.equal(expired.headers['access-control-allow-origin'], studioOrigin)
  assert.equal(expired.headers['x-sophia-preview-entry-sha256'], undefined)
  assert.equal((await document()).status, 404)
  assert.equal(served, 1)
})

test('fixed mode denies legacy targets, ambient credentials, other origins and noncanonical document forms before resolving', async (t) => {
  let resolved = 0
  const send = await listener(t, {
    readPermit() {
      resolved++
      return Promise.resolve(null)
    },
    recordServed: () => Promise.resolve(false),
  })
  for (const target of [
    '/v1/previews/' + permit + '/index.html',
    FIXED_PREVIEW_ENTRY + '?permit=' + permit,
    '/preview/./entry',
    '/preview/%65ntry',
    '/preview/entry/',
  ]) {
    assert.equal((await send('HEAD', target, check)).status, 404)
  }
  for (const extra of [
    { host: 'alias.example.test', 'x-forwarded-host': host },
    { origin: 'null' },
    { cookie: 'fixture=1' },
    { authorization: 'Bearer fixture' },
    { [PREVIEW_CAPABILITY_HEADER]: [permit, permit] },
  ]) {
    assert.equal((await send('HEAD', FIXED_PREVIEW_ENTRY, { ...check, ...extra })).status, 404)
  }
  assert.equal((await send('GET', '/health', { host: 'alias.example.test' })).status, 404)
  assert.equal((await send('GET', FIXED_PREVIEW_SHELL)).status, 404)
  assert.equal((await send('GET', FIXED_PREVIEW_DOCUMENT, form)).status, 404)
  for (const body of [
    'permit=' + permit + '&permit=' + permit,
    'permit=' + 'b'.repeat(65),
    'permit=%61' + permit.slice(1),
  ]) {
    assert.equal((await send('POST', FIXED_PREVIEW_DOCUMENT, form, body)).status, 404)
  }
  assert.equal(
    (await send('POST', FIXED_PREVIEW_DOCUMENT, { ...form, origin: previewOrigin }, 'permit=' + permit)).status,
    404,
  )
  assert.equal(
    (await send('POST', FIXED_PREVIEW_DOCUMENT, { ...form, 'sec-fetch-dest': 'document' }, 'permit=' + permit)).status,
    404,
  )
  assert.equal(resolved, 0)
})
