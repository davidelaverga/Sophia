import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { canonicalJson } from '@sophia/coordination'
import type { ManagedExplorePrecisionAddress } from '@sophia/contracts'
import {
  parsePrecisionSave,
  previewExplorePrecision,
  readExplorePrecisionChange,
  saveExplorePrecision,
  selectExplorePrecision,
  type ExploreVersion,
} from './managed-explore.ts'

const sha = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex')
const id = (number: number) => `10000000-0000-4000-8000-${String(number).padStart(12, '0')}`
const scope = { projectId: id(1), token: 'fixture' }
const session = id(2)
const html = '<label>Explain this handoff 🚢</label>'
const parent: ExploreVersion = {
  id: id(3),
  number: 2,
  parentVersionId: id(4),
  directionId: id(5),
  entrySha256: sha('original B2 entry'),
  manifestSha256: sha('original B2 manifest'),
  changeSummary: '',
  acceptanceCriteria: [],
  mockReplacements: [],
}
const child: ExploreVersion = {
  ...parent,
  id: id(6),
  number: 3,
  parentVersionId: parent.id,
  entrySha256: sha(html),
  manifestSha256: sha('saved B3 manifest'),
}
const base: ManagedExplorePrecisionAddress = {
  versionId: parent.id,
  entrySha256: parent.entrySha256,
  manifestSha256: parent.manifestSha256,
  packageSha256: sha('original B2 package'),
  componentId: 'explanation_label',
  mappingRevision: 'finch-explanation-label.v1',
}
const mapped = { ...base, mappingSha256: sha('published map') }
const before = { text: 'Spiegazione nave', spacingPx: 28 }
const after = { text: 'Explain this handoff 🚢', spacingPx: 16 }
const signal = () => new AbortController().signal

for (const { label, address } of [
  { label: 'mapped A100', address: mapped },
  { label: 'historical A98', address: base },
]) {
  test(`keeps the exact ${label} address across selection, preview, held save and reopen`, async (t) => {
    const selection = { base: address, before }
    const change = { ...selection, after, entrySha256: child.entrySha256 }
    const manifest = {
      format: 'sophia.prototype-source.precision.v1',
      projectId: scope.projectId,
      sessionId: session,
      versionId: child.id,
      parentVersionId: parent.id,
      directionId: child.directionId,
      previewManifestSha256: child.manifestSha256,
      edit: change,
    }
    const packageSha256 = sha(canonicalJson(manifest))
    const receipt = {
      versionId: child.id,
      parentVersionId: parent.id,
      lineageRevision: 3,
      entrySha256: child.entrySha256,
      manifestSha256: child.manifestSha256,
      packageSha256,
      operationId: id(7),
    }
    let wire: unknown = selection
    const requests: (RequestInit | undefined)[] = []
    t.mock.method(globalThis, 'fetch', (_url: string, init?: RequestInit) => {
      requests.push(init)
      return Promise.resolve(Response.json(wire))
    })
    const selected = await selectExplorePrecision(scope, session, parent, signal())
    assert.deepEqual(selected, selection)

    wire = { ...change, html }
    const draft = await previewExplorePrecision(scope, session, selected, after, signal())
    const patch = { base: address, after }
    assert.equal(requests.at(-1)?.body, JSON.stringify(patch))
    assert.deepEqual(draft.base, address)

    const held = { patch, previewEntrySha256: draft.entrySha256, confirmed: true }
    const recovered = parsePrecisionSave(JSON.parse(JSON.stringify(held)))
    assert.deepEqual(recovered, held)
    wire = receipt
    assert.deepEqual(await saveExplorePrecision(scope, session, receipt.operationId, recovered), receipt)
    assert.equal(requests.at(-1)?.body, JSON.stringify(held))

    wire = { manifest, sha256: packageSha256 }
    assert.deepEqual(await readExplorePrecisionChange(scope, session, child, parent, signal()), {
      ...change,
      packageSha256,
    })
    wire = {
      manifest: { ...manifest, edit: { ...change, base: { ...address, mappingSha256: sha('substitute') } } },
      sha256: packageSha256,
    }
    await assert.rejects(readExplorePrecisionChange(scope, session, child, parent, signal()))
  })
}

test('rejects malformed, missing or different mappings on a mapped selection and preview', async (t) => {
  const valid = { base: mapped, before }
  let wire: unknown = { ...valid, base: { ...mapped, mappingSha256: null } }
  t.mock.method(globalThis, 'fetch', () => Promise.resolve(Response.json(wire)))
  await assert.rejects(selectExplorePrecision(scope, session, parent, signal()))
  for (const address of [base, { ...mapped, mappingSha256: sha('different map') }]) {
    wire = { base: address, before, after, entrySha256: child.entrySha256, html }
    await assert.rejects(previewExplorePrecision(scope, session, valid, after, signal()))
  }
})
