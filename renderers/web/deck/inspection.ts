import assert from 'node:assert/strict'
import { digest } from './outline.ts'
import type { SlideHost } from './host.ts'

// All identities come from service receipts. The proposal and the model's
// description of what it saw are never accepted as image evidence.
type Capture = {
  operation: string
  sha: string
  revision: string
  pages: string[]
  panels: string[]
}
type Exposure = {
  inputImages: string[]
  request: string
  response: string
  latest: string
}
export function inspected(host: SlideHost, capture: Capture, exposure: Exposure, refs: string[]) {
  const retained = host.status(capture.operation)
  assert(
    retained.current &&
      retained.latest &&
      retained.state === 'ready' &&
      retained.revision === capture.revision &&
      retained.sha === capture.sha,
    'stale capture',
  )
  assert.equal(digest(host.read(capture.operation, capture.sha)), exposure.latest, 'wrong review target')
  assert.equal(capture.pages.length, 6)
  assert.equal(capture.panels.length, 3)
  assert.equal(refs.length, 3)
  const needed = [...capture.panels, ...refs]
  assert.equal(new Set(needed).size, needed.length)
  for (const hash of [...needed, ...capture.pages, exposure.request, exposure.response]) {
    assert(/^[a-f0-9]{64}$/.test(hash), 'invalid evidence digest')
  }
  assert(
    needed.every((hash) => exposure.inputImages.includes(hash)),
    'missing image',
  )
  return {
    sha: capture.sha,
    revision: capture.revision,
    request: exposure.request,
    response: exposure.response,
    proof: digest([capture, exposure, refs]),
  }
}
type Look = ReturnType<typeof inspected>
// A local design handoff only. The owner decision remains outstanding.
export function reviewedRevision(host: SlideHost, op: string, previous: Look, final: Look, issues: string[]) {
  const row = host.status(op)
  assert(row.current && row.latest && row.state === 'ready' && row.parent === previous.revision, 'stale repair')
  assert(
    row.sha === final.sha && row.revision === final.revision && previous.sha !== final.sha,
    'unchanged or wrong version',
  )
  assert(
    previous.request !== final.request && previous.response !== final.response && previous.proof !== final.proof,
    'inspection replay',
  )
  assert.equal(issues.length, 0, 'unresolved render issues')
  host.read(op, final.sha)
  return {
    candidate: final.sha,
    parent: previous.sha,
    proof: digest([previous, final]),
    decision: 'Davide',
    accepted: false,
  }
}
