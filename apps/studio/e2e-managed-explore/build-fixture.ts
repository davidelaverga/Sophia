import { createHash } from 'node:crypto'
import { expect, type Page, type Route } from '@playwright/test'
import { canonicalJson } from '@sophia/coordination'
import { PROJECT, membership } from '../fixtures/data.ts'
import type {
  BuildDestination,
  BuildEvidence,
  BuildExport,
  RepositoryBinding,
} from '../src/api/explore-build-handoff.ts'
import { approval, fixtureSessionId, mockApi, v2 } from './api-fixture.ts'
import { prototype } from './preview.ts'

export const target = {
  repositoryId: '918273645',
  repository: 'example-study/fleet-demo',
  defaultBranch: 'main',
  seedCommit: 'a'.repeat(40),
  privateConfirmed: true,
} as const
export const legacyDeploymentReference = 'fixture-release-7'
export const verificationDeploymentReference = 'https://fictional.example.test/releases/7'
export const source = Buffer.from(prototype(v2.number), 'utf8')
const bindingId = '00000000-0000-4000-8000-000000000941'
export const exportId = '00000000-0000-4000-8000-000000000942'
const fileId = '00000000-0000-4000-8000-000000000943'
export const returnId = '00000000-0000-4000-8000-000000000945'
const sourceId = '00000000-0000-4000-8000-000000000944'

function exportFor(binding: RepositoryBinding, revision: number): BuildExport {
  const manifest = {
    acceptanceCriteria: v2.acceptanceCriteria,
    approvalId: approval.id,
    bindingId: binding.id,
    defaultBranch: binding.defaultBranch,
    files: [
      {
        byteCount: source.byteLength,
        id: fileId,
        mime: 'text/html',
        path: 'index.html',
        sha256: v2.entrySha256,
        sourceId,
      },
    ],
    prototypeManifestSha256: v2.manifestSha256,
    recipient: membership.actorId,
    repository: binding.repository,
    repositoryId: binding.repositoryId,
    seedCommit: binding.seedCommit,
    transport: 'manual_owner_codex',
    versionId: v2.id,
  } as const
  const sha256 = createHash('sha256').update(JSON.stringify(manifest)).digest('hex')
  return { id: exportId, revision, sha256, manifest: { ...manifest, files: [...manifest.files] } }
}

interface Fixture {
  state: BuildDestination
  calls: { path: string; key: string; body: unknown }[]
  receipts: Map<string, unknown>
  corrupt: boolean
  corruptManifest: boolean
  holdFile: Promise<void> | null
  unavailable: boolean
  dropBindReply: boolean
  deploymentReference: string
}
const reply = (route: Route, body: unknown) => route.fulfill({ json: body })
const absent = (route: Route) => route.fulfill({ status: 404 })
async function read(route: Route, path: string, fixture: Fixture) {
  if (fixture.unavailable) return absent(route)
  if (path.endsWith('/destination')) return reply(route, fixture.state)
  if (path.endsWith(`/exports/${exportId}/manifest`)) {
    const record = fixture.state.export
    return reply(
      route,
      fixture.corruptManifest && record
        ? { ...record, manifest: { ...record.manifest, recipient: 'Different recipient' } }
        : record,
    )
  }
  if (!path.endsWith(`/exports/${exportId}/files/${fileId}`) || !fixture.state.export) return absent(route)
  if (fixture.holdFile) await fixture.holdFile
  const bytes = Buffer.from(source)
  if (fixture.corrupt) bytes[10] = (bytes[10] ?? 0) ^ 1
  return route.fulfill({ contentType: 'text/plain; charset=utf-8', body: bytes })
}

function writeEvidence(body: unknown, fixture: Fixture) {
  const record = fixture.state.export
  if (!record) throw new Error('A prepared export is required')
  expect(body).toMatchObject({
    expectedRevision: fixture.state.revision,
    exportId: record.id,
    exportSha256: record.sha256,
    repositoryId: target.repositoryId,
  })
  const fields = {
    candidateSha: 'b'.repeat(40),
    pullRequestNumber: 7,
    mergeSha: 'c'.repeat(40),
    deploymentReference: fixture.deploymentReference,
    deployedSha: 'c'.repeat(40),
  }
  expect(body).toMatchObject(fields)
  const item = {
    id: returnId,
    exportId: record.id,
    exportSha256: record.sha256,
    repositoryId: target.repositoryId,
    status: 'reported' as const,
    ...fields,
  }
  fixture.state.returns.push(item)
  fixture.state.revision++
  return item
}

function apply(path: string, body: unknown, fixture: Fixture) {
  const { state } = fixture
  if (path.endsWith('/repository-binding')) {
    expect(body).toEqual({ ...target, expectedRevision: state.revision })
    const saved: RepositoryBinding = { ...target, id: bindingId, revision: ++state.revision, provenance: 'reported' }
    state.binding = saved
    return saved
  }
  if (path.endsWith('/exports')) {
    if (!state.binding) throw new Error('An authorized binding is required')
    expect(body).toEqual({ expectedRevision: state.revision, bindingId })
    state.export = exportFor(state.binding, ++state.revision)
    return state.export
  }
  return writeEvidence(body, fixture)
}

function write(route: Route, path: string, fixture: Fixture) {
  const key = route.request().headers()['idempotency-key'] ?? ''
  expect(key).toBeTruthy()
  const request: unknown = route.request().postDataJSON()
  fixture.calls.push({ path, key, body: request })
  if (fixture.receipts.has(key)) return reply(route, fixture.receipts.get(key))
  const receipt = apply(path, request, fixture)
  fixture.receipts.set(key, receipt)
  if (fixture.dropBindReply && path.endsWith('/repository-binding')) {
    fixture.dropBindReply = false
    return route.abort()
  }
  return reply(route, receipt)
}

export async function mockBuild(page: Page, unavailable = false, deploymentReference = legacyDeploymentReference) {
  await mockApi(page, { existingVersions: true, approvedVersion: true })
  const fixture: Fixture = {
    state: { revision: 1, binding: null, export: null, returns: [], verification: undefined },
    calls: [],
    receipts: new Map(),
    corrupt: false,
    corruptManifest: false,
    holdFile: null,
    unavailable,
    dropBindReply: true,
    deploymentReference,
  }
  await page.route(
    (url) => url.pathname.includes(`/handoff/${approval.id}/`),
    (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      expect(request.headers()['authorization']).toBe('Bearer synthetic-founder')
      return request.method() === 'GET' ? read(route, path, fixture) : write(route, path, fixture)
    },
  )
  return fixture
}

const transferId = '00000000-0000-4000-8000-000000000946'
const fullReturnId = '00000000-0000-4000-8000-000000000947'
const instructions = 'Use the authorized implementation branch Finch/Local-Review.\n'
const hash = (bytes: string) => createHash('sha256').update(bytes).digest('hex')

function sealFixture(exported: BuildExport, revision: number) {
  const { manifest: prior } = exported
  const entry = source.toString('utf8')
  const manifest = {
    format: 'sophia.founder-build-transfer.v1',
    transferId,
    projectId: PROJECT,
    sessionId: fixtureSessionId,
    approvalId: approval.id,
    versionId: prior.versionId,
    versionNumber: v2.number,
    approvedPrototypeManifestSha256: prior.prototypeManifestSha256,
    sourcePackageSha256: 'a'.repeat(64),
    bindingId: prior.bindingId,
    ...target,
    recipient: prior.recipient,
    transport: prior.transport,
    exportId: exported.id,
    exportSha256: exported.sha256,
    authority: { writeScope: 'local_implementation_branch', implementationBranch: 'Finch/Local-Review' },
    files: {
      export: { path: 'index.html', mime: 'text/html', sha256: hash(entry), bytes: source.byteLength },
      instructions: {
        path: 'build-brief.txt',
        mime: 'text/plain; charset=utf-8',
        sha256: hash(instructions),
        bytes: Buffer.byteLength(instructions),
      },
    },
  }
  const bundle = canonicalJson({ manifest, files: { export: entry, instructions } })
  return {
    bundle,
    receipt: {
      id: transferId,
      revision,
      sha256: hash(bundle),
      manifestSha256: hash(canonicalJson(manifest)),
      byteCount: Buffer.byteLength(bundle),
      manifest,
    },
  }
}

function fullTransferReturn(
  legacy: Fixture,
  exported: BuildExport,
  body: unknown,
  transferSha256: string,
  evidence: Partial<BuildEvidence>,
) {
  const observed = {
    exportId: exported.id,
    exportSha256: exported.sha256,
    repositoryId: target.repositoryId,
    candidateSha: 'b'.repeat(40),
    ...evidence,
  }
  expect(body).toEqual({
    transferSha256,
    evidence: { ...observed, expectedRevision: legacy.state.revision },
  })
  const reported = { ...observed, id: fullReturnId, status: 'reported' as const }
  legacy.state.returns.push({
    pullRequestNumber: undefined,
    mergeSha: undefined,
    deployedSha: undefined,
    deploymentReference: undefined,
    ...reported,
  })
  legacy.state.revision++
  return { transferId, transferSha256, return: reported }
}

export async function mockFullTransfer(page: Page, legacy: Fixture, evidence: Partial<BuildEvidence> = {}) {
  const exported = legacy.state.export
  if (!exported) throw new Error('A prepared export is required')
  const sealed = sealFixture(exported, legacy.state.revision + 1)
  const fixture = { ...sealed, instructions, dropSealReply: true, corruptBundle: false, writes: [] as Fixture['calls'] }
  const replies = new Map<string, unknown>()
  const root = `/handoff/${approval.id}/transfers`
  const path = `${root}/${transferId}`
  let sealedOnce = false
  const writeTransfer = async (route: Route, pathname: string) => {
    const key = route.request().headers()['idempotency-key'] ?? ''
    const body: unknown = route.request().postDataJSON()
    fixture.writes.push({ path: pathname, key, body })
    if (replies.has(key)) return reply(route, replies.get(key))
    if (pathname.endsWith(root)) {
      expect(body).toEqual({
        expectedRevision: legacy.state.revision,
        exportId: exported.id,
        exportSha256: exported.sha256,
      })
      sealedOnce = true
      legacy.state.revision++
      replies.set(key, fixture.receipt)
      return fixture.dropSealReply ? route.abort() : reply(route, fixture.receipt)
    }
    expect(pathname.endsWith(path + '/returns')).toBe(true)
    const result = fullTransferReturn(legacy, exported, body, fixture.receipt.sha256, evidence)
    replies.set(key, result)
    return reply(route, result)
  }
  await page.route(
    (url) => url.pathname.includes(root),
    (route) => {
      const pathname = new URL(route.request().url()).pathname
      expect(route.request().headers()['authorization']).toBe('Bearer synthetic-founder')
      if (route.request().method() === 'POST') return writeTransfer(route, pathname)
      if (!sealedOnce) return pathname.endsWith(root) ? reply(route, { transfer: null }) : absent(route)
      if (pathname.endsWith(path + '/bundle')) {
        const body = fixture.corruptBundle ? fixture.bundle.replace('Finch', 'Xinch') : fixture.bundle
        return route.fulfill({ contentType: 'text/plain; charset=utf-8', body })
      }
      if (pathname.endsWith(path + '/files/instructions'))
        return route.fulfill({ contentType: 'text/plain; charset=utf-8', body: instructions })
      const currentReturn = legacy.state.returns.at(-1) ?? null
      const full = currentReturn?.id === fullReturnId
      return reply(route, {
        transfer: fixture.receipt,
        revision: legacy.state.revision,
        currentReturn,
        currentReturnScope: full ? 'full_transfer' : currentReturn ? 'render_only' : 'none',
        sourceCheck: full ? 'awaiting_full_transfer_source_review' : 'awaiting_full_transfer_return',
      })
    },
  )
  await page.route((url) => url.pathname.endsWith(path + '/verification'), absent)
  return fixture
}
