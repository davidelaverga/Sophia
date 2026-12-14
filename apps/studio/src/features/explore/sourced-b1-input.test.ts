import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ArtifactVersion, ReportSource } from '@sophia/contracts'
import { checkB1Research, type SourcedB1Research } from './sourced-b1-input.ts'

const id = (n: number) => `f1f10000-0000-4000-8000-${String(n).padStart(12, '0')}`
const scope = { account: 'fictional-owner', projectId: id(1), token: 'fictional' }
const grant = id(2)
const choice: SourcedB1Research = {
  account: scope.account,
  projectId: scope.projectId,
  artifactId: id(3),
  title: 'Saved Finch Research',
  versionNumber: 2,
  citations: ['Shore assignment', 'Vessel acknowledgement'],
  input: { versionId: id(4), sourceId: id(5), sha256: 'a'.repeat(64), citationA: id(6), citationB: id(7) },
}
const version: ArtifactVersion = {
  id: choice.input.versionId,
  artifactId: choice.artifactId,
  projectId: choice.projectId,
  parentId: null,
  sourceId: choice.input.sourceId,
  sourceHash: choice.input.sha256,
  state: 'stable',
  previewId: null,
  format: 'markdown',
  exportEditability: 'source_editable',
  trigger: { kind: 'research', taskId: id(8) },
}
const sources: ReportSource[] = [choice.input.citationA, choice.input.citationB].map((sourceId) => ({
  sourceId,
  title: null,
  kind: 'input',
  provider: null,
  url: null,
  coverage: null,
  originHttpStatus: null,
  limitations: [],
  mime: 'text/markdown',
  retrievedAt: null,
}))

test('only the exact readable report, citations and grant reach the advisory eligibility check', async (t) => {
  let visibleVersion = version
  let visibleSources = sources
  const checks: (BodyInit | null | undefined)[] = []
  const path = `/api/v1/artifacts/${choice.artifactId}/versions`
  const fetcher = t.mock.method(globalThis, 'fetch', (url: string, init?: RequestInit) => {
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer fictional')
    if (url === path) return Promise.resolve(Response.json([visibleVersion]))
    if (url === `${path}/${version.id}/sources`) return Promise.resolve(Response.json({ sources: visibleSources }))
    assert.equal(url, `/api/v1/projects/${scope.projectId}/native-interactive-runs/sourced-eligibility`)
    assert.equal(init?.method, 'POST')
    checks.push(init?.body)
    return Promise.resolve(Response.json({ eligible: true }))
  })
  const signal = new AbortController().signal
  assert.equal(await checkB1Research({ ...scope, account: 'different-account' }, grant, choice, signal), false)
  assert.equal(fetcher.mock.callCount(), 0)
  assert.equal(await checkB1Research(scope, grant, choice, signal), true)
  assert.deepEqual(checks, [JSON.stringify({ grantId: grant, sourcedInput: choice.input })])
  visibleVersion = { ...version, sourceHash: 'b'.repeat(64) }
  assert.equal(await checkB1Research(scope, grant, choice, signal), false)
  visibleVersion = version
  visibleSources = sources.slice(0, 1)
  assert.equal(await checkB1Research(scope, grant, choice, signal), false)
  assert.equal(checks.length, 1)
})
