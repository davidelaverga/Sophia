import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import type {
  FounderBuildFullEvidenceRef,
  FounderBuildFullVerificationAccess,
  FounderBuildFullVerificationReceipt,
  FounderBuildFullVerificationRequest,
  FounderBuildFullVerificationStatus,
  FounderBuildTransferReturn,
} from '@sophia/contracts'
import type { LightMyRequestResponse } from 'fastify'
import type pg from 'pg'
import { measureFinchBackend, observeFinchServing } from './full-verifier-app.ts'
import { inspectVerifierCheckout, sha, type prepareVerifierGitFixture } from './full-verifier-checkout.ts'
import type { createVerifierServing } from './full-verifier-serving.ts'

type Kind = 'source_review' | 'deployed_app'
type Serving = Awaited<ReturnType<typeof createVerifierServing>>
type ServingInstance = Awaited<ReturnType<Serving['start']>>
type BuildFixture = {
  git: Awaited<ReturnType<typeof prepareVerifierGitFixture>>
  bundle: Buffer
  serving: Serving
  active: ServingInstance
}

interface VerifierFixture {
  owner: pg.Pool
  request: (path: string, payload?: object, actor?: string, key?: string) => Promise<LightMyRequestResponse>
  freshRead: (path: string, actor?: string) => Promise<LightMyRequestResponse>
  projectId: string
  sessionId: string
  founder: string
  editor: string
  tester: string
  author: string
  checkSourceReviewer?: (path: string, reviewer: string) => Promise<void>
  otherApprovalId: string
  approval: { id: string }
  schema?: 'installed'
}

function withoutRevision<T extends { revision: number }>({ revision: _revision, ...record }: T) {
  return record
}

function retainEvidence(owner: pg.Pool | pg.PoolClient, scope: string[]) {
  return async function retain(
    kind: Kind | 'release',
    observation: object,
    reference: string,
    {
      capture = JSON.stringify(observation),
      grantId = null,
      observedAt = null,
    }: {
      capture?: string
      grantId?: string | null
      observedAt?: string | null
    } = {},
  ) {
    const result = await owner.query<FounderBuildFullEvidenceRef>(
      `INSERT INTO sophia.founder_build_full_evidence
       (project_id,session_id,approval_id,transfer_id,return_id,kind,grant_id,reference,capture,observation,observed_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,coalesce($11::timestamptz,clock_timestamp())) RETURNING id,sha256`,
      [...scope, kind, grantId, reference, capture, JSON.stringify(observation), observedAt],
    )
    const entry = result.rows[0]
    assert.ok(entry)
    return entry
  }
}

function verifier(f: VerifierFixture, path: string, returned: FounderBuildTransferReturn) {
  const { owner, request, freshRead, editor, tester, author } = f
  const { transferId, return: reported } = returned
  const summaryPath = path + '/verification'
  const reviewPath = path + '/returns/' + reported.id + '/verification'
  const scope = [f.projectId, f.sessionId, f.approval.id, transferId, reported.id]
  async function summary() {
    const reply = await freshRead(summaryPath)
    assert.equal(reply.statusCode, 200, reply.body)
    return reply.json<FounderBuildFullVerificationStatus>()
  }
  async function permit(kind: Kind) {
    const readback = await summary()
    const target = kind === 'source_review' ? readback.sourceTarget : readback.appTarget
    const actor = kind === 'source_review' ? editor : tester
    assert.ok(target)
    const result = await owner.query<{ id: string }>(
      `INSERT INTO sophia.founder_build_verification_grants
       (project_id,session_id,approval_id,return_id,export_id,reviewer_id,source_author_id,kind,target,authority_ref,enabled,expires_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'disposable A86 fixture',true,clock_timestamp()+interval '1 hour') RETURNING id`,
      [...scope.slice(0, 3), reported.id, reported.exportId, actor, author, kind, JSON.stringify(target)],
    )
    const grantId = result.rows[0]?.id
    assert.ok(grantId)
    const access = await freshRead(reviewPath, actor)
    assert.equal(access.statusCode, 200, access.body)
    assert.deepEqual(access.json<FounderBuildFullVerificationAccess>().target, target)
    return { grantId, actor, target, kind }
  }
  const retain = retainEvidence(owner, scope)
  async function submit(
    actor: string,
    entry: FounderBuildFullEvidenceRef,
    outcome: FounderBuildFullVerificationRequest['outcome'] = 'passed',
  ) {
    const { revision } = await summary()
    const body = { expectedRevision: revision, evidenceId: entry.id, evidenceSha256: entry.sha256, outcome }
    const key = randomUUID()
    const reply = await request(reviewPath, body, actor, key)
    assert.equal(reply.statusCode, 200, reply.body)
    return { body, key, receipt: reply.json<FounderBuildFullVerificationReceipt>() }
  }
  return { summary, permit, retain, submit, summaryPath, reviewPath, scope }
}

type ReviewedSource = Awaited<ReturnType<typeof measureFinchBackend>>

function sourceEvidence(repo: ReturnType<typeof inspectVerifierCheckout>, execution: ReviewedSource) {
  const checks = execution.observation.cases
  assert.equal(execution.observation.identity.artifactSha256, repo.artifactSha256)
  return {
    observation: {
      ...repo.observation,
      sourceChecksSha256: sha(JSON.stringify(execution)),
      authorizationChecksPassed: Object.values(checks).every(Boolean),
    },
    capture: JSON.stringify({ checkout: repo.capture, localSourceTest: execution }),
  }
}

async function exerciseSourceBuild(serving: Serving) {
  const instance = await serving.openSource()
  try {
    return await measureFinchBackend(instance.server, instance.client)
  } finally {
    await instance.server.close()
  }
}

function assertObservationTime(receipt: FounderBuildFullVerificationReceipt, observedAt: string) {
  assert.equal(new Date(receipt.evidence.observedAt).toISOString(), observedAt)
  assert.ok(Date.parse(receipt.recordedAt) >= Date.parse(observedAt))
}

async function checkWrongCheckout(
  run: ReturnType<typeof verifier>,
  build: BuildFixture,
  repo: ReturnType<typeof inspectVerifierCheckout>,
  { actor, grantId }: { actor: string; grantId: string },
  execution: ReviewedSource,
) {
  const actual = inspectVerifierCheckout(build.git.wrongCheckout, build.bundle)
  const { repository, repositoryId, ...sameObjects } = actual.observation.identity
  assert.equal(repository, 'FictionalTeam/Alternate-Repository')
  assert.equal(repositoryId, '6800840999')
  assert.deepEqual(
    {
      ...sameObjects,
      repository: repo.observation.identity.repository,
      repositoryId: repo.observation.identity.repositoryId,
    },
    repo.observation.identity,
  )
  assert.deepEqual(actual.diff, repo.diff)
  const { observation, capture } = sourceEvidence(actual, execution)
  const entry = await run.retain('source_review', observation, 'fixture/source-actual-wrong-checkout', {
    capture,
    observedAt: new Date().toISOString(),
    grantId,
  })
  const { receipt } = await run.submit(actor, entry)
  assert.equal(receipt.matchAtRecord, 'unmatched')
  assert.deepEqual(receipt.observation, observation)
  assert.equal((await run.summary()).status, 'unmatched')
  return receipt
}

async function checkSource(f: VerifierFixture, run: ReturnType<typeof verifier>, build: BuildFixture) {
  const p = await run.permit('source_review')
  const { actor, grantId, kind } = p
  const repo = inspectVerifierCheckout(build.git.checkout, build.bundle)
  const execution = await exerciseSourceBuild(build.serving)
  const wrongRepo = await checkWrongCheckout(run, build, repo, p, execution)
  const { observation: source, capture } = sourceEvidence(repo, execution)
  for (const [field, value] of [
    ['transferSha256', 'f'.repeat(64)],
    ['candidateSha', 'f'.repeat(40)],
    ['seedCommit', 'b'.repeat(40)],
    ['implementationRef', 'refs/heads/main'],
  ] as const) {
    const mismatch = { ...source, identity: { ...source.identity, [field]: value } }
    const entry = await run.retain(kind, mismatch, 'fixture/source-wrong-' + field, { capture, grantId })
    const { receipt } = await run.submit(actor, entry)
    assert.equal(receipt.matchAtRecord, 'unmatched')
    assert.deepEqual(receipt.observation, mismatch)
    assert.equal((await run.summary()).status, 'unmatched')
  }
  const missing = await run.retain(kind, { ...source, mergeMethod: null }, 'fixture/source-incomplete', {
    capture,
    grantId,
  })
  assert.equal((await run.submit(actor, missing)).receipt.matchAtRecord, 'pending')
  const retest = await exerciseSourceBuild(build.serving)
  const exactEvidence = sourceEvidence(inspectVerifierCheckout(build.git.checkout, build.bundle), retest)
  const exact = await run.retain(kind, exactEvidence.observation, 'fixture/source-exact', {
    capture: exactEvidence.capture,
    grantId,
    observedAt: retest.serving.after.observedAt,
  })
  const { body, key, receipt } = await run.submit(actor, exact)
  assertObservationTime(receipt, retest.serving.after.observedAt)
  assert.equal(receipt.matchAtRecord, 'matched')
  assert.deepEqual((await f.request(run.reviewPath, body, actor, key)).json(), receipt)
  assert.equal((await f.request(run.reviewPath, { ...body, outcome: 'failed' }, actor, key)).statusCode, 409)
  for (const other of [f.founder, f.author, f.tester]) {
    assert.equal((await f.freshRead(run.reviewPath, other)).statusCode, 404)
    assert.equal((await f.request(run.reviewPath, body, other)).statusCode, 404)
  }
  const { revision, status, checks } = await run.summary()
  assert.deepEqual(checks, { sourceReview: 'passed', deployedApp: 'pending' })
  assert.equal(status, 'awaiting_verification')
  assert.equal((await f.request(run.reviewPath, { ...body, expectedRevision: revision }, actor)).statusCode, 409)
  return { ...p, exact, body, key, receipt, repo, wrongRepo, execution: retest }
}

async function checkAppMismatches(
  run: ReturnType<typeof verifier>,
  measured: ReviewedSource['observation'],
  { kind, actor, grantId }: { kind: Kind; actor: string; grantId: string },
) {
  for (const [field, value] of [
    ['artifactSha256', sha('different artifact')],
    ['environment', 'another-environment'],
    ['mappingSourceSha', 'f'.repeat(40)],
    ['deployedSha', 'f'.repeat(40)],
    ['deploymentReference', 'https://finch-deployment.example.test/return/other'],
    ['configurationSha256', sha('different configuration')],
  ] as const) {
    const wrongIdentity = { ...measured, identity: { ...measured.identity, [field]: value } }
    const mismatch = await run.retain(kind, wrongIdentity, 'fixture/app-wrong-' + field, { grantId })
    assert.equal((await run.submit(actor, mismatch)).receipt.matchAtRecord, 'unmatched')
    assert.equal((await run.summary()).status, 'stale')
  }
}

async function checkApp(
  f: VerifierFixture,
  run: ReturnType<typeof verifier>,
  returned: FounderBuildTransferReturn,
  active: ServingInstance,
  reviewedArtifact: string,
) {
  assert.equal((await run.summary()).appTarget, null)
  const operator = await observeFinchServing(active.client)
  assert.equal(operator.identity.artifactSha256, reviewedArtifact)
  const releaseEntry = await run.retain('release', operator.identity, 'fixture/release-1', {
    observedAt: operator.observedAt,
    capture: JSON.stringify(operator),
  })
  const p = await run.permit('deployed_app')
  const { actor, grantId, kind } = p
  assert.equal(p.target.release?.id, releaseEntry.id)
  assert.equal((await f.freshRead(run.reviewPath, f.editor)).statusCode, 200)
  const measured = (await measureFinchBackend(active.server, active.client)).observation
  const erased = { ...measured, cases: { ...measured.cases, F14: null } }
  const incomplete = await run.retain(kind, erased, 'fixture/app-incomplete', { grantId })
  assert.equal((await run.submit(actor, incomplete)).receipt.matchAtRecord, 'pending')
  const bad = { ...measured, cases: { ...measured.cases, F13: false } }
  const badEntry = await run.retain(kind, bad, 'fixture/app-failed', { grantId })
  assert.equal((await run.submit(actor, badEntry)).receipt.matchAtRecord, 'failed')
  assert.equal((await run.summary()).status, 'changes_required')
  await checkAppMismatches(run, measured, p)
  const preRelease = await run.retain(kind, measured, 'fixture/app-predated', {
    grantId,
    observedAt: '2020-01-01T00:00:00Z',
  })
  assert.equal((await run.submit(actor, preRelease)).receipt.matchAtRecord, 'pending')
  // Independently rerun the role and persistence fixture after the admitted deployment evidence.
  const retest = await measureFinchBackend(active.server, active.client)
  const app = await run.retain(kind, retest.observation, 'fixture/app-exact', {
    grantId,
    observedAt: retest.serving.after.observedAt,
    capture: JSON.stringify(retest),
  })
  const saved = await run.submit(actor, app)
  assertObservationTime(saved.receipt, retest.serving.after.observedAt)
  assert.deepEqual((await f.request(run.reviewPath, saved.body, actor, saved.key)).json(), saved.receipt)
  assert.equal(saved.receipt.matchAtRecord, 'matched')
  const delayed = await run.retain(
    kind,
    { ...retest.observation, identity: { ...retest.observation.identity, deploymentId: 'earlier-fixture' } },
    'fixture/app-old-observation-arrives-late',
    { grantId, observedAt: '2021-01-01T00:00:00Z' },
  )
  assert.equal((await run.submit(actor, delayed)).receipt.matchAtRecord, 'pending')
  const verified = await run.summary()
  assert.equal(verified.status, 'verified_in_app')
  assert.deepEqual(verified.checks, { sourceReview: 'passed', deployedApp: 'passed' })
  assert.equal(verified.currentReturnId, returned.return.id)
  return { ...p, operator, saved, verified, measured: retest }
}

async function replaceDuringReview(
  f: VerifierFixture,
  run: ReturnType<typeof verifier>,
  release: Awaited<ReturnType<typeof observeFinchServing>>,
  app: Awaited<ReturnType<typeof checkApp>>,
) {
  const operator = await f.owner.connect()
  try {
    await operator.query('BEGIN')
    await operator.query('SELECT id FROM sophia.projects WHERE id=$1 FOR UPDATE', [f.projectId])
    const waiting = f.request(run.reviewPath, app.saved.body, app.actor, app.saved.key)
    const deadline = Date.now() + 3000
    let blocked = false
    while (!blocked && Date.now() < deadline) {
      const state = await f.owner.query<{ blocked: boolean }>(
        `SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND usename LIKE 'sophia_api_t_%'
           AND query LIKE '%write_founder_build_full_review%' AND wait_event_type='Lock') AS blocked`,
      )
      blocked = state.rows[0]?.blocked === true
      if (!blocked) await wait(25)
    }
    const replacement = await retainEvidence(operator, run.scope)('release', release.identity, 'fixture/release-2', {
      observedAt: release.observedAt,
      capture: JSON.stringify(release),
    })
    await operator.query('COMMIT')
    assert.equal((await waiting).statusCode, 404)
    assert.equal(blocked, true)
    return replacement
  } finally {
    await operator.query('ROLLBACK')
    operator.release()
  }
}

async function checkChanges(
  f: VerifierFixture,
  run: ReturnType<typeof verifier>,
  serving: Serving,
  app: Awaited<ReturnType<typeof checkApp>>,
  source: Awaited<ReturnType<typeof checkSource>>,
) {
  const active = await serving.start(2)
  const changed = await measureFinchBackend(active.server, active.client)
  const actual = changed.observation.identity
  const previous = app.measured.observation.identity
  assert.equal(actual.deploymentReference, previous.deploymentReference)
  assert.equal(actual.deployedSha, previous.deployedSha)
  assert.equal(actual.mappingSourceSha, previous.mappingSourceSha)
  assert.notEqual(actual.deploymentId, previous.deploymentId)
  assert.notEqual(actual.configurationSha256, previous.configurationSha256)
  assert.notEqual(actual.artifactSha256, previous.artifactSha256)
  assert.notEqual(changed.serving.after.assembly, app.measured.serving.after.assembly)
  assert.deepEqual(changed.observation.cases, app.measured.observation.cases)
  assert.ok(Object.values(changed.observation.cases).every(Boolean))
  const changedEvidence = await run.retain(app.kind, changed.observation, 'fixture/app-actual-same-url-change', {
    grantId: app.grantId,
    observedAt: changed.serving.after.observedAt,
    capture: JSON.stringify(changed),
  })
  const changedReceipt = (await run.submit(app.actor, changedEvidence)).receipt
  assertObservationTime(changedReceipt, changed.serving.after.observedAt)
  assert.equal(changedReceipt.matchAtRecord, 'unmatched')
  const beforeOperatorUpdate = await run.summary()
  assert.equal(beforeOperatorUpdate.status, 'stale')
  assert.deepEqual(beforeOperatorUpdate.checks, { sourceReview: 'passed', deployedApp: 'stale' })
  assert.equal(beforeOperatorUpdate.appTarget?.release?.id, app.target.release?.id)
  const newRelease = await observeFinchServing(active.client)
  assert.deepEqual(newRelease.identity, actual)
  const replacement = await replaceDuringReview(f, run, newRelease, app)
  const stale = await run.summary()
  assert.equal(stale.status, 'stale')
  assert.deepEqual(stale.checks, { sourceReview: 'passed', deployedApp: 'stale' })
  assert.equal(stale.appTarget?.release?.id, replacement.id)
  assert.ok(
    stale.receipts.some((receipt) => receipt.id === app.saved.receipt.id && receipt.matchAtRecord === 'matched'),
  )
  assert.equal((await f.freshRead(run.reviewPath, app.actor)).statusCode, 404)
  assert.equal((await f.request(run.reviewPath, app.saved.body, app.actor, app.saved.key)).statusCode, 404)
  await f.owner.query('UPDATE sophia.founder_build_full_evidence SET withdrawn_at=clock_timestamp() WHERE id=$1', [
    replacement.id,
  ])
  const withdrawn = await run.summary()
  assert.equal(withdrawn.appTarget, null)
  assert.equal(withdrawn.status, 'stale')
  await f.owner.query('UPDATE sophia.founder_build_verification_grants SET enabled=false WHERE id=$1', [source.grantId])
  assert.equal((await f.request(run.reviewPath, source.body, source.actor, source.key)).statusCode, 404)
  const revoked = await run.summary()
  assert.deepEqual(revoked.checks, { sourceReview: 'stale', deployedApp: 'stale' })
  assert.ok(revoked.receipts.some((receipt) => receipt.id === source.receipt.id && receipt.matchAtRecord === 'matched'))
  return { changed, changedReceipt, beforeOperatorUpdate, newRelease, stale, withdrawn, revoked }
}

async function checkSupersession(
  f: VerifierFixture,
  path: string,
  run: ReturnType<typeof verifier>,
  old: FounderBuildTransferReturn,
) {
  const { id, status: _status, ...evidence } = old.return
  const { revision, receipts } = await run.summary()
  const next = await f.request(path + '/returns', {
    transferSha256: old.transferSha256,
    evidence: { ...evidence, expectedRevision: revision },
  })
  assert.equal(next.statusCode, 200, next.body)
  const summary = await run.summary()
  assert.notEqual(summary.currentReturnId, id)
  assert.equal(summary.currentReturnId, next.json<FounderBuildTransferReturn>().return.id)
  assert.equal(summary.status, 'awaiting_verification')
  assert.deepEqual(summary.checks, { sourceReview: 'pending', deployedApp: 'pending' })
  assert.deepEqual(summary.receipts, receipts)
  return summary
}

export async function exerciseFullVerifier(
  f: VerifierFixture,
  root: string,
  path: string,
  returned: FounderBuildTransferReturn,
  build: BuildFixture,
) {
  const run = verifier(f, path, returned)
  if (f.schema !== 'installed') assert.equal((await f.freshRead(run.summaryPath)).statusCode, 503)
  const oldPaths = [path, root + '/transfers', root + '/destination'] as const
  const compatibilityRead = async () =>
    Promise.all(
      oldPaths.map(async (url) => {
        const response = await f.freshRead(url)
        assert.equal(response.statusCode, 200, response.body)
        return withoutRevision(response.json<{ revision: number }>())
      }),
    )
  const baseline = await compatibilityRead()
  if (f.schema !== 'installed')
    await f.owner.query(await readFile('db/migrations/0166_founder_build_full_transfer_verification.sql', 'utf8'))
  const pending = await run.summary()
  assert.equal(pending.currentReturnId, returned.return.id)
  assert.equal(pending.status, 'awaiting_verification')
  assert.deepEqual(pending.receipts, [])
  assert.equal((await f.freshRead(run.summaryPath.replace(f.approval.id, f.otherApprovalId))).statusCode, 404)
  const source = await checkSource(f, run, build)
  await f.checkSourceReviewer?.(run.reviewPath, source.actor)
  const app = await checkApp(f, run, returned, build.active, source.repo.artifactSha256)
  const oldReviewerPath = root + '/verifications/source-evidence?returnId=' + returned.return.id
  assert.equal((await f.freshRead(oldReviewerPath, source.actor)).statusCode, 404)
  assert.deepEqual(await compatibilityRead(), baseline)
  const changes = await checkChanges(f, run, build.serving, app, source)
  const superseded = await checkSupersession(f, path, run, returned)
  const out = process.env.SOPHIA_TEST_FOUNDER_TRANSFER_EVIDENCE
  if (out) {
    await writeFile(join(out, 'source-diff.patch'), source.repo.diff)
    await writeFile(
      join(out, 'a86-signed-readback.json'),
      JSON.stringify(
        {
          pending,
          source: source.receipt,
          app: app.saved.receipt,
          verified: app.verified,
          ...changes,
          superseded,
          actualGit: source.repo.capture,
          sourceExecution: source.execution,
          wrongCheckout: source.wrongRepo,
          servingOperator: app.operator,
          servingTester: app.measured.serving,
          compatibility: { ...(f.schema !== 'installed' ? { unmigrated: 503 } : {}), unchangedLegacyPaths: oldPaths },
        },
        null,
        2,
      ) + '\n',
    )
  }
}
