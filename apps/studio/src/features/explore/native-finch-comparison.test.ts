import assert from 'node:assert/strict'
import { it } from 'node:test'
import type { MissionFrame } from '@sophia/contracts'
import { finchComparisonKey, readFinchComparisonBinding, SHORE_FIRST, VESSEL_FIRST } from './native-finch-comparison.ts'

const projectId = '93e8c127-58c5-4121-a159-4c0f82ae70b0'
const actorId = '122dcfff-64e5-4db4-b781-5cdc682c996a'
const decisionId = '9bcbc899-ff83-46ab-b5d7-17dadfd4eb00'
const sourceId = '41e808ea-4118-4477-a060-160cb80ea288'
const directionId = 'c3b805e4-e397-4d3d-9223-2b2772bf9546'
const sha256 = 'a'.repeat(64)
const binding = { projectId, actorId, decisionId, sourceId, sha256, directionId }
const statement = [
  'Compare the fictional workflows.',
  `Finch B1 direction B ${directionId}`,
  'Finch B1 behavior SHA-256 1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506',
  'Finch B1 vectors SHA-256 2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86',
  SHORE_FIRST,
  VESSEL_FIRST,
].join('\n')
const brief = {
  revision: 3,
  statement,
  purpose: null,
  destination: null,
  origin: null,
  decisionId,
  sourceId,
  sha256,
  acceptedBy: actorId,
  acceptedAt: '2026-12-13T00:00:00Z',
} satisfies MissionFrame
const scope = {
  dev: true,
  hostname: '127.0.0.1',
  fixtureIdentity: true,
  account: actorId,
  actorId,
  projectId,
  current: true,
  brief,
}

it('reads an explicit local binding and defaults to off for missing or malformed input', () => {
  assert.deepEqual(readFinchComparisonBinding(JSON.stringify(binding)), binding)
  for (const invalid of [undefined, '', 'not json', '{}', JSON.stringify({ ...binding, sha256: 'wrong' })])
    assert.equal(readFinchComparisonBinding(invalid), null)
  assert.equal(finchComparisonKey(null, scope), null)
})

it('requires local development, the exact active authenticated fixture identity and current editor access', () => {
  assert.ok(finchComparisonKey(binding, scope))
  for (const denied of [
    { dev: false },
    { hostname: 'studio.example.test' },
    { fixtureIdentity: false },
    { current: false },
    { account: 'different-account' },
    { actorId: sourceId },
    { projectId: sourceId },
    { brief: null },
  ])
    assert.equal(finchComparisonKey(binding, { ...scope, ...denied }), null)
})

it('recognizes the accepted synthetic source and both exact directions', () => {
  for (const changed of [
    { decisionId: actorId },
    { sourceId: actorId },
    { sha256: 'b'.repeat(64) },
    { statement: statement.replace(SHORE_FIRST, 'Different A') },
    { statement: statement.replace(VESSEL_FIRST, 'Different B') },
    { statement: statement.replace(directionId, sourceId) },
  ])
    assert.equal(finchComparisonKey(binding, { ...scope, brief: { ...brief, ...changed } }), null)
  assert.notEqual(
    finchComparisonKey(binding, scope),
    finchComparisonKey(binding, {
      ...scope,
      brief: { ...brief, revision: 4 },
    }),
  )
})

it('recognizes a startup-bound digest only after acceptance by the pinned founder at the expected revision', () => {
  const startup = { projectId, actorId, directionId, sha256, acceptedBy: brief.acceptedBy, revision: brief.revision }
  assert.deepEqual(readFinchComparisonBinding(JSON.stringify(startup)), startup)
  assert.equal(readFinchComparisonBinding(JSON.stringify({ ...startup, decisionId })), null)
  assert.ok(finchComparisonKey(startup, scope))
  assert.equal(finchComparisonKey(startup, { ...scope, brief: null }), null)
  for (const changed of [{ revision: 2 }, { acceptedBy: sourceId }, { sha256: 'b'.repeat(64) }])
    assert.equal(finchComparisonKey(startup, { ...scope, brief: { ...brief, ...changed } }), null)
})
