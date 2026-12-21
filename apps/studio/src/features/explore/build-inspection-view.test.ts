import assert from 'node:assert/strict'
import { test } from 'node:test'
import type {
  BuildDestination,
  FullVerificationStatus,
  FullVerificationTarget,
} from '../../api/explore-build-handoff.ts'
import { reportedBuildLinks, reportedDeploymentHref } from './build-inspection-view.ts'

const repository = 'fictional/finch'
const sha = 'a'.repeat(40)
const identity = { exportId: 'export', exportSha256: 'b'.repeat(64), repositoryId: '21' }
const record = (deploymentReference?: string): BuildDestination['returns'][number] => ({
  ...identity,
  status: 'reported',
  id: 'return',
  candidateSha: sha,
  pullRequestNumber: 24,
  mergeSha: sha,
  deploymentReference,
  deployedSha: sha,
})
const target: FullVerificationTarget = {
  ...identity,
  format: 'full_transfer_v1',
  returnId: 'return',
  transferId: 'transfer',
  transferSha256: 'c'.repeat(64),
  approvalId: 'approval',
  versionId: 'version',
  repository,
  baseRef: 'refs/heads/main',
  seedCommit: sha,
  implementationRef: 'refs/heads/finch/build',
  candidateSha: sha,
  mergeSha: sha,
  pullRequestNumber: 24,
}
function projection(deploymentReference: string, environment = 'preview'): FullVerificationStatus {
  return {
    revision: 1,
    currentReturnId: 'return',
    sourceTarget: target,
    appTarget: {
      ...target,
      release: {
        id: 'release',
        sha256: 'd'.repeat(64),
        reference: 'record',
        observedAt: '2026-12-01T10:00:00Z',
        identity: {
          environment,
          deploymentId: 'deployment',
          deploymentReference,
          deployedSha: sha,
          mappingSourceSha: sha,
          artifactSha256: 'e'.repeat(64),
          configurationSha256: 'f'.repeat(64),
        },
      },
    },
    status: 'awaiting_verification',
    checks: { sourceReview: 'pending', deployedApp: 'pending' },
    receipts: [],
  }
}

test('constructs only bound GitHub repository, exact commit and integer pull request addresses', () => {
  const base = 'https://github.com/fictional/finch'
  assert.deepEqual(reportedBuildLinks(repository, record()), {
    repository: base,
    candidate: `${base}/commit/${sha}`,
    pullRequest: `${base}/pull/24`,
  })
  for (const invalid of ['foreign.test/repo', 'https://foreign.test/finch', 'fictional/..', 'fictional/.']) {
    assert.deepEqual(reportedBuildLinks(invalid, record()), {})
  }
  const bad = reportedBuildLinks(repository, { ...record(), candidateSha: 'main', pullRequestNumber: 2.5 })
  assert.equal(bad.candidate, undefined)
  assert.equal(bad.pullRequest, undefined)
})

test('links a canonical HTTPS app only while the matching current release is available', () => {
  const https = 'https://finch.example.test/release/42'
  const state = projection(https)
  const report = record(https)
  assert.equal(reportedDeploymentHref(report, state, 'studio.example.test'), https)
  for (const invalid of [
    undefined,
    { ...state, appTarget: null },
    { ...state, currentReturnId: 'superseded' as const },
    { ...state, status: 'stale' as const },
    { ...state, status: 'changes_required' as const },
    { ...state, checks: { ...state.checks, deployedApp: 'failed' as const } },
  ]) {
    assert.equal(reportedDeploymentHref(report, invalid, 'studio.example.test'), undefined)
  }
  assert.equal(reportedDeploymentHref(record(https + '/other'), state, 'studio.example.test'), undefined)
  assert.equal(reportedDeploymentHref({ ...report, deployedSha: undefined }, state, 'studio.example.test'), undefined)
})

test('keeps untrusted references inert and limits a measured loopback release to local Studio', () => {
  for (const reference of [
    'deployment-42',
    'http://finch.example.test',
    'https://user@finch.example.test',
    'https://finch.example.test/?opaque=value',
    'https://finch.example.test/#unsafe',
    'https://finch.example.test/deployment/%2e%2e',
    'https://finch.example.test:443',
    'https://finch.internal',
    'https://127.0.0.1:30421',
  ]) {
    assert.equal(reportedDeploymentHref(record(reference), projection(reference), 'localhost'), undefined, reference)
  }
  const origin = 'https://127.0.0.1:30421'
  const state = projection(origin, 'local')
  assert.equal(reportedDeploymentHref(record(origin), state, '127.0.0.1'), origin)
  assert.equal(reportedDeploymentHref(record(origin), state, 'studio.example.test'), undefined)
})
