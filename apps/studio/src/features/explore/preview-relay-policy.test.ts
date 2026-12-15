import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { PREVIEW_RELAY_PATH, PREVIEW_RELAY_POLICY } from './preview-address.ts'

test('only the fixed relay path gets the Studio framing exception', () => {
  const config = JSON.parse(readFileSync(new URL('../../../public/vercel.json', import.meta.url), 'utf8')) as {
    headers: { source: string; headers: { key: string; value: string }[] }[]
    rewrites: { source: string; destination: string }[]
  }
  const [studio, relay] = config.headers
  const [rewrite] = config.rewrites
  assert.ok(studio && relay && rewrite)
  assert.equal(relay.source, PREVIEW_RELAY_PATH)
  const policy = Object.fromEntries(relay.headers.map(({ key, value }) => [key, value]))
  assert.equal(policy['Referrer-Policy'], 'strict-origin')
  assert.equal(policy['Cache-Control'], 'no-store')
  assert.equal(policy['X-Frame-Options'], 'SAMEORIGIN')
  assert.equal(policy['Content-Security-Policy'], PREVIEW_RELAY_POLICY)
  assert.ok(studio.headers.some(({ key, value }) => key === 'X-Frame-Options' && value === 'DENY'))

  for (const { source } of [studio, rewrite]) {
    const matches = new RegExp(`^${source}$`, 'u')
    assert.equal(matches.test(PREVIEW_RELAY_PATH), false)
    for (const path of ['/', '/p/fixture/studio', '/preview-form-relay-other.html', '/other/preview-form-relay.html']) {
      assert.equal(matches.test(path), true)
    }
  }
})
