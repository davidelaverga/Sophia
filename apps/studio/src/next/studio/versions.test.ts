import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  approvedOf,
  comparable,
  comparedOf,
  labelOf,
  shortSum,
  viewedLine,
  viewedOf,
  type StudioVersion,
} from './versions.ts'

const v = (number: number): StudioVersion => ({
  id: `v${String(number)}`,
  number,
  parentVersionId: number === 1 ? null : `v${String(number - 1)}`,
  entrySha256: String(number).repeat(64),
  manifestSha256: 'm'.repeat(64),
  changeSummary: '',
})
const [b1, b2, b3] = [v(1), v(2), v(3)]

test('a version is called B and its number, and the line names the viewed and the approved', () => {
  assert.equal(labelOf(b2), 'B2')
  assert.equal(viewedLine(b2, null), 'You are viewing B2 · approved: none')
  assert.equal(viewedLine(b2, b1), 'You are viewing B2 · approved: B1')
  assert.equal(shortSum(b2.entrySha256), '222222222222')
})

test('the approved version is the one the most recent approval names', () => {
  const approvals = [
    { versionId: 'v2', approvedAt: '2026-12-17T10:00:00Z' },
    { versionId: 'v1', approvedAt: '2026-12-18T10:00:00Z' },
  ]
  assert.equal(approvedOf([b1, b2], approvals)?.id, 'v1')
  assert.equal(approvedOf([b1, b2], []), null)
  assert.equal(approvedOf([b2], [{ versionId: 'v9', approvedAt: '2026-12-18T10:00:00Z' }]), null)
})

test('B3 arriving changes neither the version on screen nor the approved one', () => {
  const approvals = [{ versionId: 'v1', approvedAt: '2026-12-17T10:00:00Z' }]
  const before = viewedOf([b1, b2], 'v2', approvedOf([b1, b2], approvals))
  const after = viewedOf([b1, b2, b3], 'v2', approvedOf([b1, b2, b3], approvals))
  assert.equal(before?.id, 'v2')
  assert.equal(after?.id, 'v2')
  assert.equal(approvedOf([b1, b2, b3], approvals)?.id, 'v1')
})

test('the first look is the approved version, else the newest there is then; a held one that is gone gives way', () => {
  assert.equal(viewedOf([b1, b2], null, b1)?.id, 'v1')
  assert.equal(viewedOf([b2, b1], null, null)?.id, 'v2')
  assert.equal(viewedOf([b1, b2], 'gone', null)?.id, 'v2')
  assert.equal(viewedOf([], null, null), null)
})

test('a version is compared with another one, never with itself', () => {
  assert.deepEqual(
    comparable([b3, b1, b2], b2).map((x) => x.id),
    ['v1', 'v3'],
  )
  assert.equal(comparedOf([b1, b2], b2, 'v1')?.id, 'v1')
  assert.equal(comparedOf([b1, b2], b2, 'v2'), null)
  assert.equal(comparedOf([b1, b2], b2, null), null)
})
