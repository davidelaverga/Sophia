import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  approvedOf,
  comparable,
  comparedOf,
  heldAfter,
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

test('what is held is always a version that is there: an arrival never takes its place, a name never waits', () => {
  // The first look holds what is on screen.
  assert.equal(heldAfter([b1, b2], null, b2), 'v2')
  // B3 arrives on its own: B2 stays held, so B2 stays on screen.
  assert.equal(heldAfter([b1, b2, b3], 'v2', b2), 'v2')
  // A held id that is not there (asked for and not yet read, or gone) gives way to what is shown, so its later arrival
  // cannot move the view.
  const shown = viewedOf([b1, b2], 'v3', null)
  assert.equal(shown?.id, 'v2')
  const held = heldAfter([b1, b2], 'v3', b2)
  assert.equal(held, 'v2')
  assert.equal(viewedOf([b1, b2, b3], held, null)?.id, 'v2')
})
