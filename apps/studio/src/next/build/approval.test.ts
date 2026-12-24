import assert from 'node:assert/strict'
import { test } from 'node:test'
import { approvalBody, approveRefused, heldFrom, nameOf, recordsNamed } from './approval.ts'

const version = (number: number, sum: string) => ({
  id: `v${String(number)}`,
  number,
  entrySha256: sum.repeat(64),
  manifestSha256: `${sum}m`.repeat(32),
  acceptanceCriteria: ['It sends'],
})
const b2 = nameOf(version(2, 'a'))
const onScreen = (number: number, sum: string, drawn = true) => ({
  id: `v${String(number)}`,
  label: `B${String(number)}`,
  entrySha256: sum.repeat(64),
  drawn,
})

test('the approval names the version by its label and both checksums', () => {
  assert.equal(b2.label, 'B2')
  assert.equal(b2.entrySha256, 'a'.repeat(64))
  assert.deepEqual(approvalBody(b2, 7), {
    prototypeVersionId: 'v2',
    expectedManifestDigest: b2.manifestSha256,
    expectedSessionRevision: 7,
    acceptanceCriteria: ['It sends'],
  })
})

test('it can be approved only while the frame draws exactly the version named', () => {
  assert.equal(heldFrom(b2, onScreen(2, 'a')), null)
  assert.match(heldFrom(b2, onScreen(1, 'b')) ?? '', /showing B1, not B2/u)
  // The same version, rendered again with another checksum, is not the one named.
  assert.match(heldFrom(b2, onScreen(2, 'c')) ?? '', /checksum cccccccccccc, not the aaaaaaaaaaaa named/u)
  assert.match(heldFrom(b2, onScreen(2, 'a', false)) ?? '', /not drawn/u)
})

test('a receipt records the named version and nothing else', () => {
  assert.ok(recordsNamed({ versionId: 'v2', manifestSha256: b2.manifestSha256 }, b2))
  assert.ok(!recordsNamed({ versionId: 'v3', manifestSha256: b2.manifestSha256 }, b2))
  assert.ok(!recordsNamed({ versionId: 'v2', manifestSha256: 'f'.repeat(64) }, b2))
})

test('a refusal names a cause only where the reply gave it', () => {
  assert.match(approveRefused(true), /the design changed meanwhile/u)
  assert.doesNotMatch(approveRefused(false), /changed meanwhile/u)
  assert.match(approveRefused(false), /was not recorded/u)
})
