import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ManagedExplorePrecisionAddress, ManagedExplorePrecisionQuestionPreflight } from '@sophia/contracts'
import { readExplorePrecisionQuestion } from './managed-explore.ts'

const id = (number: number) => `10000000-0000-4000-8000-${String(number).padStart(12, '0')}`
const actorId = id(1)
const scope = { projectId: id(2), token: 'fixture' }
const session = id(3)
const address: ManagedExplorePrecisionAddress = {
  versionId: id(4),
  entrySha256: 'a'.repeat(64),
  manifestSha256: 'b'.repeat(64),
  packageSha256: 'c'.repeat(64),
  componentId: 'explanation_label',
  mappingRevision: 'finch-explanation-label.v1',
}
const viewId = 'd'.repeat(64)
const selectionRevision = id(5)

function expectedReceipt(base: ManagedExplorePrecisionAddress): ManagedExplorePrecisionQuestionPreflight {
  return {
    state: 'held',
    reason: 'viewer_private_runtime_unqualified',
    observedAt: '2026-12-11T00:01:00Z',
    resource: { id: id(6), revision: '1', harness: 'dsh', state: 'active', selection: 'prototype_producer' },
    context: {
      purpose: 'precision_question',
      audience: 'viewer_private',
      viewerId: actorId,
      recipientId: actorId,
      projectId: scope.projectId,
      sessionId: session,
      memberRevision: '3',
      base,
      selectionRevision,
      stage: 'retained',
      lineageRevision: 2,
      view: { id: viewId, servedAt: '2026-12-11T00:00:00Z', expiresAt: '2026-12-11T00:10:00Z' },
      behavior: {
        sourceId: id(7),
        sha256: 'e'.repeat(64),
        rules: ['Chief role', 'Nonblank explanation', 'Shore waits'],
      },
    },
  }
}

for (const base of [address, { ...address, mappingSha256: 'f'.repeat(64) }]) {
  const shape = base.mappingSha256 === undefined ? 'historical' : 'mapped'
  test(`reads a private held decision for the exact ${shape} B2 with no admission key or question`, async (t) => {
    const body = { base, viewId, selectionRevision }
    const receipt = expectedReceipt(base)
    t.mock.method(globalThis, 'fetch', (url: string, init?: RequestInit) => {
      assert.match(url, /\/precision-edit\/explanation_label\/question-preflight$/u)
      assert.equal(init?.method, 'POST')
      assert.equal(new Headers(init?.headers).get('idempotency-key'), null)
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer fixture')
      assert.equal(init?.body, JSON.stringify(body))
      return Promise.resolve(Response.json(receipt))
    })
    assert.deepEqual(
      await readExplorePrecisionQuestion(scope, session, actorId, body, new AbortController().signal),
      receipt,
    )
  })
}

test('withholds mismatched viewer, served view and selected scope, including a different local revision', async (t) => {
  const base = { ...address, mappingSha256: 'f'.repeat(64) }
  const body = { base, viewId, selectionRevision }
  const held = expectedReceipt(base)
  const { context } = held
  let response = held
  t.mock.method(globalThis, 'fetch', () => Promise.resolve(Response.json(response)))
  const read = () => readExplorePrecisionQuestion(scope, session, actorId, body, new AbortController().signal)
  for (const change of [
    { viewerId: id(11) },
    { recipientId: id(11) },
    { projectId: id(11) },
    { sessionId: id(11) },
    { selectionRevision: id(11) },
    { view: { ...context.view, id: '1'.repeat(64) } },
    { base: { ...base, versionId: id(11) } },
    { base: address },
  ]) {
    response = { ...held, context: { ...context, ...change } }
    await assert.rejects(read())
  }
  response = { ...held, reason: 'resource_not_found' }
  await assert.rejects(read())
  response = { ...held, observedAt: held.context.view.expiresAt }
  await assert.rejects(read())
})
