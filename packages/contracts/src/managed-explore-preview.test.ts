import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Ajv } from 'ajv'
import addFormats from 'ajv-formats'
import type { Operations } from './index.ts'
import {
  ContractViolation,
  parseManagedExploreFeedbackPreviewPermit,
  parseManagedExploreFixedFeedbackPreviewPermit,
  parseManagedExploreFixedPreviewPermit,
} from './validate.ts'

const ordinaryPath =
  '/api/v1/projects/{projectId}/explore/sessions/{sessionId}/versions/{versionId}/preview-permits' satisfies Operations['issueManagedExplorePreviewPermit']['path']
const feedbackPath =
  '/api/v1/projects/{projectId}/explore/sessions/{sessionId}/versions/{versionId}/feedback/preview-permits' satisfies Operations['issueManagedExploreFeedbackPreviewPermit']['path']

const document: unknown = JSON.parse(readFileSync(new URL('../openapi/openapi.json', import.meta.url), 'utf8'))
assert.ok(typeof document === 'object' && document !== null)
const contractId = 'https://contracts.example.test/sophia'
const ajv = new Ajv({ strict: false })
addFormats.default(ajv)
ajv.addSchema(document, contractId)

function responseAt(path: typeof ordinaryPath | typeof feedbackPath) {
  const pointer = path.replaceAll('/', '~1')
  return ajv.compile({
    $ref: `${contractId}#/paths/${encodeURI(pointer)}/post/responses/200/content/application~1json/schema`,
  })
}

const origin = 'https://preview.example.test'
const entryPath = `${origin}/preview/entry`
const identity = {
  versionId: '00000000-0000-4000-8000-000000000921',
  expiresAt: '2026-12-14T12:15:00Z',
  entrySha256: 'a'.repeat(64),
  manifestSha256: 'b'.repeat(64),
}
const capability = 'c'.repeat(64)
const viewId = createHash('sha256').update(capability).digest('hex')
const legacy = { ...identity, url: `${origin}/v1/previews/fictional-Finch/index.html` }
const fixed = { ...identity, url: entryPath, capability }

test('ordinary signed mint declares closed legacy and fixed responses', () => {
  const old: Operations['issueManagedExplorePreviewPermit']['response'] = legacy
  const next: Operations['issueManagedExplorePreviewPermit']['response'] = fixed
  const valid = responseAt(ordinaryPath)
  assert.equal(valid(old), true)
  assert.equal(valid(next), true)
  assert.equal(valid({ ...legacy, url: entryPath }), false)
  assert.equal(valid({ ...legacy, capability }), false)
  assert.equal(valid({ ...fixed, viewId }), false)
  assert.equal(valid({ ...fixed, unexpected: true }), false)
  assert.equal(parseManagedExploreFixedPreviewPermit(next).capability === capability, true)
})

test('feedback signed mint requires its view ID in both transports', () => {
  const old: Operations['issueManagedExploreFeedbackPreviewPermit']['response'] = { ...legacy, viewId }
  const next: Operations['issueManagedExploreFeedbackPreviewPermit']['response'] = { ...fixed, viewId }
  const valid = responseAt(feedbackPath)
  assert.equal(valid(old), true)
  assert.equal(valid(next), true)
  assert.equal(valid(legacy), false)
  assert.equal(valid(fixed), false)
  assert.equal(valid({ ...old, url: entryPath }), false)
  assert.equal(valid({ ...next, capability: 'INVALID' }), false)
  assert.equal(valid({ ...next, viewId: 'INVALID' }), false)
  assert.equal(parseManagedExploreFeedbackPreviewPermit(old).viewId === viewId, true)
  const parsed = parseManagedExploreFixedFeedbackPreviewPermit(next)
  assert.equal(parsed.viewId === viewId && parsed.capability === capability, true)
})

test('neither fixed response accepts a credential-bearing or nonliteral entry address', () => {
  for (const [path, receipt] of [
    [ordinaryPath, fixed],
    [feedbackPath, { ...fixed, viewId }],
  ] as const) {
    const valid = responseAt(path)
    for (const url of [
      `${entryPath}?permit=${capability}`,
      `${entryPath}#${capability}`,
      `${entryPath}/${capability}`,
      `https://${capability}@preview.example.test/preview/entry`,
      `${origin}/preview/%65ntry`,
      `http://preview.example.test/preview/entry`,
    ]) {
      const bad = { ...receipt, url }
      assert.equal(valid(bad), false)
      const parse =
        path === ordinaryPath ? parseManagedExploreFixedPreviewPermit : parseManagedExploreFixedFeedbackPreviewPermit
      assert.throws(
        () => parse(bad),
        (error) => error instanceof ContractViolation && !error.message.includes(capability),
      )
    }
  }
})
