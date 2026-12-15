import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fixedPreviewAddresses, previewAddress, type PreviewPermit } from './preview-address.ts'

const version = { entrySha256: 'a'.repeat(64), manifestSha256: 'b'.repeat(64) }
const content = 'https://preview.example.test'
const permit = {
  ...version,
  url: `${content}/v1/previews/token_1/index.html`,
  expiresAt: '2026-11-22T09:09:00Z',
}
const open = (value: PreviewPermit, origin = content) =>
  previewAddress(value, version, {
    contentOrigin: origin,
    studioOrigin: 'https://studio.example.test',
    apiOrigin: 'https://api.example.test',
  })

test('an exact-version grant addresses only the configured separate content origin', () => {
  assert.equal(open(permit)?.href, permit.url)
})

test('rejects malformed or mismatched grants and unexpected origins or paths', () => {
  assert.equal(open({ ...permit, url: 'https://[invalid' }), null)
  assert.equal(open(permit, 'https://[invalid'), null)
  assert.equal(open({ ...permit, expiresAt: 'unknown' }), null)
  assert.equal(open({ ...permit, entrySha256: 'c'.repeat(64) }), null)
  assert.equal(open({ ...permit, manifestSha256: 'c'.repeat(64) }), null)
  assert.equal(open({ ...permit, url: `${permit.url}?key=other` }), null)
  assert.equal(open({ ...permit, url: `${content}/v1/previews/token_1/other.html` }), null)
  assert.equal(open({ ...permit, url: permit.url.replace('preview.', 'studio.') }), null)
  for (const host of ['studio', 'api']) {
    const origin = `https://${host}.example.test:9000`
    assert.equal(open({ ...permit, url: `${origin}/v1/previews/token_1/index.html` }, origin), null)
  }
})

test('fixed preview addresses never derive a navigation URL from the capability', () => {
  const fixed = { ...permit, url: `${content}/preview/entry`, capability: 'd'.repeat(64), viewId: 'e'.repeat(64) }
  const boundary = {
    contentOrigin: content,
    studioOrigin: 'https://studio.example.test',
    apiOrigin: 'https://api.example.test',
  }
  const addresses = fixedPreviewAddresses(fixed, boundary)
  assert.equal(addresses?.entry.href, fixed.url)
  assert.equal(addresses.shell.href, `${content}/preview/shell`)
  assert.equal(addresses.document.href, `${content}/preview/document`)
  for (const url of [
    permit.url,
    `${fixed.url}?token=example`,
    `${fixed.url}#position`,
    fixed.url.replace('preview.', 'studio.'),
  ]) {
    assert.equal(fixedPreviewAddresses({ ...fixed, url }, boundary), null)
  }
  assert.equal(fixedPreviewAddresses({ ...fixed, capability: 'malformed' }, boundary), null)
  assert.equal(fixedPreviewAddresses(fixed, { ...boundary, apiOrigin: content }), null)
  assert.equal(fixedPreviewAddresses(fixed, { ...boundary, contentOrigin: `${content}/` }), null)
})
