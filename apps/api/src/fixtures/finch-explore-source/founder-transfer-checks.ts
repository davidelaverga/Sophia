import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type {
  FounderBuildDestination,
  FounderBuildExport,
  FounderBuildReturn,
  FounderBuildSourceDestination,
  FounderBuildTransferFileRole,
  FounderBuildTransferReceipt,
  FounderBuildTransferReturn,
  FounderBuildTransferStatus,
  FounderBuildVerificationTarget,
  ManagedExploreApproval,
  ManagedExplorePreviewPermit,
  ManagedExploreSession,
  ManagedExploreSourcePackage,
} from '@sophia/contracts'
import { markManagedExplorePreviewServed } from '@sophia/persistence'
import type { LightMyRequestResponse } from 'fastify'
import type pg from 'pg'
import { managedExplorePreviewReader } from '../../routes/managed-explore.ts'
import { createPrototypePreviewContentHandler } from '../../routes/prototype-preview-content.ts'
import { exerciseFullVerifier } from './founder-full-verifier-checks.ts'
import { createVerifierCheckout, prepareVerifierGitFixture, type VerifierCheckout } from './full-verifier-checkout.ts'
import { createVerifierServing } from './full-verifier-serving.ts'

type SignedRequest = (
  path: string,
  payload?: object,
  actor?: string,
  key?: string,
  extraHeaders?: Record<string, string>,
) => Promise<LightMyRequestResponse>

type Version = ManagedExploreSession['versions'][number]
const sha = (bytes: string | Buffer) => createHash('sha256').update(bytes).digest('hex')

function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']'
  if (value !== null && typeof value === 'object') {
    return (
      '{' +
      Object.entries(value)
        .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => JSON.stringify(key) + ':' + canonical(item))
        .join(',') +
      '}'
    )
  }
  return JSON.stringify(value)
}

export async function approveTransferPrototype(
  {
    request,
    pool,
    sessionPath,
    previewOrigin,
  }: {
    request: SignedRequest
    pool: pg.Pool
    sessionPath: string
    previewOrigin: string
  },
  version: Version,
  revision: number,
) {
  const permit = await request(sessionPath + '/versions/' + version.id + '/preview-permits', {
    manifestSha256: version.manifestSha256,
    entrySha256: version.entrySha256,
  })
  assert.equal(permit.statusCode, 200, permit.body)
  const documentUrl = new URL(permit.json<ManagedExplorePreviewPermit>().url)
  documentUrl.pathname = documentUrl.pathname.replace('index.html', 'document.html')
  const content = createPrototypePreviewContentHandler({
    previewOrigin,
    studioOrigin: 'https://finch-studio.example.test',
    readPermit: managedExplorePreviewReader(pool, null),
    recordServed: (token) => markManagedExplorePreviewServed(pool, token),
  })
  const rendered = await content(
    new Request(documentUrl, {
      headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
    }),
  )
  assert.equal(rendered.status, 200)
  const approved = await request(sessionPath + '/approvals', {
    prototypeVersionId: version.id,
    expectedManifestDigest: version.manifestSha256,
    expectedSessionRevision: revision,
    acceptanceCriteria: version.acceptanceCriteria,
  })
  assert.equal(approved.statusCode, 200, approved.body)
  return approved.json<ManagedExploreApproval>()
}

const repository = {
  repositoryId: '6800840164',
  repository: 'FictionalTeam/Finch-Transfer',
  defaultBranch: 'main',
  privateConfirmed: true,
}
const implementationBranch = 'Finch/Local-Review'
const reported = {
  candidateSha: 'b'.repeat(40),
  pullRequestNumber: 15,
  mergeSha: 'b'.repeat(40),
  deploymentReference: 'https://finch-deployment.example.test/return/one',
  deployedSha: 'c'.repeat(40),
}

interface TransferFixture {
  owner: pg.Pool
  request: SignedRequest
  freshRead: (path: string, actor?: string) => Promise<LightMyRequestResponse>
  projectId: string
  sessionId: string
  sessionPath: string
  founder: string
  editor: string
  tester: string
  author: string
  approval: ManagedExploreApproval
  checkSourceReviewer?: (path: string, reviewer: string) => Promise<void>
  otherApprovalId: string
  source: ManagedExploreSourcePackage
  b3: Version
  b3PackageSha256: string
  original: Record<Exclude<FounderBuildTransferFileRole, 'instructions'>, string>
}

async function clearPersonalCarry({ request, projectId, editor }: TransferFixture) {
  const canary = 'FINCH-A84-REVOKED-PERSONAL-CARRY'
  const projectList = await request('/api/v1/projects')
  assert.equal(projectList.statusCode, 200)
  const headers = { 'x-sophia-personal-epoch': String(projectList.json<{ personalEpoch: number }>().personalEpoch) }
  const personal = (path: string, payload: object) =>
    request('/api/v1/personal/' + path, payload, undefined, undefined, headers)
  const keep = await personal('notes', { text: canary })
  assert.equal(keep.statusCode, 202, keep.body)
  const carry = await personal('notes/' + keep.json<{ noteId: string }>().noteId + '/carry', { projectId })
  assert.equal(carry.statusCode, 202, carry.body)
  assert((await request('/api/v1/projects', undefined, editor)).body.includes(canary))
  const releaseId = carry.json<{ releaseId: string }>().releaseId
  assert.equal((await personal('releases/' + releaseId + '/take-back', {})).statusCode, 202)
  assert(!(await request('/api/v1/projects', undefined, editor)).body.includes(canary))
  return { canary, releaseId }
}

function installReviewer(f: TransferFixture, pin: FounderBuildVerificationTarget, actor: string, kind: string) {
  return f.owner.query<{ id: string }>(
    `INSERT INTO sophia.founder_build_verification_grants
      (project_id,session_id,approval_id,return_id,export_id,reviewer_id,source_author_id,kind,target,enabled,authority_ref,expires_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,true,'local transfer review fixture',now()+interval '1 hour') RETURNING id`,
    [f.projectId, f.sessionId, f.approval.id, pin.returnId, pin.exportId, actor, f.author, kind, pin],
  )
}

async function seedOldReview(f: TransferFixture, path: string, legacy: FounderBuildExport) {
  const { request } = f
  const report = await request(path + '/returns', {
    expectedRevision: 3,
    exportId: legacy.id,
    exportSha256: legacy.sha256,
    repositoryId: repository.repositoryId,
    ...reported,
  })
  assert.equal(report.statusCode, 200, report.body)
  const old = report.json<FounderBuildReturn>()
  const target = {
    ...reported,
    returnId: old.id,
    exportId: legacy.id,
    exportSha256: legacy.sha256,
    repositoryId: repository.repositoryId,
    repository: repository.repository,
  }
  await verifyLegacyTarget(f, path, target)
  return target
}

async function verifyLegacyTarget(f: TransferFixture, path: string, target: FounderBuildVerificationTarget) {
  const { request, editor, tester, owner } = f
  const grant = (await installReviewer(f, target, editor, 'source_review')).rows[0]
  assert.ok(grant)
  await installReviewer(f, target, tester, 'deployed_app')
  const observation = { observedExportManifestSha256: target.exportSha256, reviewedCandidateSha: reported.candidateSha }
  const retained = (
    await owner.query<{ id: string; sha256: string }>(
      'INSERT INTO sophia.founder_build_source_evidence(grant_id,observation,inspection_output) VALUES($1,$2,$3) RETURNING id,sha256',
      [grant.id, observation, 'Synthetic retained inspection measures the A68 manifest and candidate only.'],
    )
  ).rows[0]
  assert.ok(retained)
  const review = {
    returnId: target.returnId,
    outcome: 'passed',
    scenario: 'Render-only comparison',
    expected: 'A68 manifest matches',
    observed: 'Fixture has exact A68 values',
  }
  const sourceReview = await request(
    path + '/verifications/source-evidence',
    {
      verification: { ...review, kind: 'source_review', expectedRevision: 4 },
      sourceObservation: { ...observation, retainedEvidence: retained },
    },
    editor,
  )
  assert.equal(sourceReview.statusCode, 200, sourceReview.body)
  const appReview = await request(
    path + '/verifications',
    {
      ...review,
      kind: 'deployed_app',
      expectedRevision: 5,
      mappingSourceSha: reported.mergeSha,
      observedDeployedSha: reported.deployedSha,
      observedDeploymentReference: reported.deploymentReference,
    },
    tester,
  )
  assert.equal(appReview.statusCode, 200, appReview.body)
  const after = await request(path + '/destination')
  assert.equal(after.json<FounderBuildDestination>().verification?.status, 'verified_in_app')
}

function checkTransferIdentity(f: TransferFixture, receipt: FounderBuildTransferReceipt, seedCommit: string) {
  const { original, source, approval } = f
  const { manifest } = receipt
  assert.equal(manifest.approvalId, approval.id)
  assert.equal(manifest.versionId, approval.versionId)
  assert.equal(manifest.approvedPrototypeManifestSha256, approval.manifestSha256)
  assert.equal(manifest.sourcePackageSha256, source.sha256)
  assert.equal(manifest.sourceProfile, source.manifest.profile)
  assert.deepEqual(manifest.componentIds, source.manifest.componentIds)
  assert.equal(manifest.selectedDirectionId, source.manifest.directionId)
  assert.deepEqual(
    manifest.directions.map((d) => d.label),
    ['Shore queue first', 'Vessel response first'],
  )
  assert.notEqual(manifest.versionId, f.b3.id)
  assert.equal(manifest.brief.sha256, sha(original.brief))
  assert.equal(manifest.authority.implementationBranch, implementationBranch)
  assert.deepEqual(manifest.authority.effects, ['edit_checkout', 'run_local_tests'])
  assert.equal(manifest.authority.allowance, 'unknown')
  assert.equal(manifest.transport, 'manual_owner_codex')
  assert.equal(manifest.seedCommit, seedCommit)
  assert.equal(manifest.assetProfile, 'a83_self_contained')
  assert.equal(receipt.manifestSha256, sha(canonical(manifest)))

  assert.equal(manifest.parentVersionId, source.manifest.parentVersionId)
  for (const role of ['source', 'export', 'behavior', 'vectors'] as const) {
    assert.deepEqual(manifest.files[role], source.manifest.files[role])
  }
}

async function checkTransferBytes(
  f: TransferFixture,
  path: string,
  receipt: FounderBuildTransferReceipt,
  canary: string,
  seedCommit: string,
) {
  const { request, original, editor } = f
  const { manifest } = receipt
  checkTransferIdentity(f, receipt, seedCommit)

  const bundle = await request(path + '/bundle')
  assert.equal(bundle.statusCode, 200, bundle.body)
  assert.equal(bundle.headers['cache-control'], 'private, no-store')
  assert.equal(bundle.headers['content-type'], 'text/plain; charset=utf-8')
  assert.equal(bundle.headers['content-disposition'], 'attachment; filename="sophia-build-transfer.json"')
  assert.equal(bundle.rawPayload.length, receipt.byteCount)
  assert.equal(sha(bundle.rawPayload), receipt.sha256)
  const decoded = bundle.json<{ manifest: typeof manifest; files: Record<FounderBuildTransferFileRole, string> }>()
  assert.equal(canonical(decoded), bundle.body)
  assert.deepEqual(decoded.manifest, manifest)
  assert(!bundle.body.includes(canary))
  assert(!bundle.body.includes('UNRELATED-NEW-FINCH-BRIEF'))
  assert(!bundle.body.includes('local-fixture-session'))
  assert(!bundle.body.includes('fixture-project'))
  const roles = [
    'source',
    'export',
    'behavior',
    'vectors',
    'brief',
    'instructions',
  ] as const satisfies readonly FounderBuildTransferFileRole[]
  assert.deepEqual(Object.keys(manifest.files).toSorted(), roles.toSorted())
  for (const role of roles) {
    const file = await request(path + '/files/' + role)
    const descriptor = manifest.files[role]
    assert.equal(file.statusCode, 200, file.body)
    assert.equal(file.headers['content-disposition'], 'attachment; filename="' + descriptor.path + '"')
    assert.deepEqual(file.rawPayload, Buffer.from(decoded.files[role], 'utf8'))
    assert.equal(file.rawPayload.length, descriptor.bytes)
    assert.equal(sha(file.rawPayload), descriptor.sha256)
    if (role !== 'instructions') assert.equal(file.body, original[role])
  }
  assert(decoded.files.instructions.includes(original.brief))
  checkBranchInstructions(decoded.files.instructions, seedCommit)
  assert(!(await request(path + '/files/instructions')).body.includes(canary))
  assert.equal((await request(path + '/bundle', undefined, editor)).statusCode, 404)
  assert.equal((await request(path + '/files/brief', undefined, editor)).statusCode, 404)
  return { bundle: bundle.rawPayload, instructions: decoded.files.instructions }
}

function checkBranchInstructions(instructions: string, seedCommit: string) {
  for (const required of [
    'Implementation branch ' + implementationBranch,
    "git for-each-ref --format='%(refname)' refs/heads/",
    'using ASCII case-insensitive comparison',
    'if a differently spelled ref has the same folded name',
    'require refs/heads/' + implementationBranch + ' to appear with exactly that spelling',
    'Before the first edit, confirm this is the authorised repository.',
    'git symbolic-ref --quiet HEAD returns exactly refs/heads/' + implementationBranch,
    'git rev-parse --verify HEAD returns exactly ' + seedCommit,
    'If either check fails, stop before editing.',
  ]) {
    assert(instructions.includes(required), required)
  }
}

async function bindLegacyExport(f: TransferFixture, root: string, seedCommit: string) {
  const { owner, request, projectId, sessionId, founder, approval } = f
  const grant = (
    await owner.query<{ id: string }>(
      `INSERT INTO sophia.founder_build_grants
      (project_id,session_id,approval_id,founder_id,recipient_id,repository_id,repository,default_branch,seed_commit,
       private_confirmed,provenance,authority_ref,enabled,expires_at)
     VALUES($1,$2,$3,$4,$4,$5,$6,$7,$8,true,'reported','synthetic private transfer fixture',true,now()+interval '1 hour') RETURNING id`,
      [
        projectId,
        sessionId,
        approval.id,
        founder,
        repository.repositoryId,
        repository.repository,
        repository.defaultBranch,
        seedCommit,
      ],
    )
  ).rows[0]
  assert.ok(grant)
  const bound = await request(root + '/repository-binding', { ...repository, seedCommit, expectedRevision: 1 })
  assert.equal(bound.statusCode, 200, bound.body)
  const legacyRequest = { bindingId: bound.json<{ id: string }>().id, expectedRevision: 2 }
  const exportKey = randomUUID()
  const renderedOnly = await request(root + '/exports', legacyRequest, founder, exportKey)
  assert.equal(renderedOnly.statusCode, 200, renderedOnly.body)
  const legacy = renderedOnly.json<FounderBuildExport>()
  assert.equal(legacy.manifest.files.length, 1)
  return { grant, legacy, legacyRequest, exportKey, renderedOnly }
}

async function checkExplicitEvidenceFence(f: TransferFixture, path: string, payload: object) {
  const { owner, request, projectId, source, original } = f
  const producer = source.manifest.producer.runId
  const originalTurn = (
    await owner.query<{ instruction: string }>(
      'SELECT instruction FROM sophia.managed_explore_turns WHERE (project_id,id)=($1,$2)',
      [projectId, producer],
    )
  ).rows[0]
  assert.ok(originalTurn)
  // Simulate a retained package that disagrees with each independently supplied field.
  const explicitChanges = [{ behaviorContract: original.behavior + '\n' }, { testVectors: original.vectors + '\n' }]
  const replaceInstruction = 'UPDATE sophia.managed_explore_turns SET instruction=$3 WHERE (project_id,id)=($1,$2)'
  try {
    for (const sourcePackageEvidence of explicitChanges) {
      const changedRequest = JSON.stringify({
        request: 'Use this explicit evidence on the revision.',
        sourcePackageEvidence,
      })
      await owner.query(replaceInstruction, [projectId, producer, changedRequest])
      const refused = await request(path, payload)
      assert.equal(refused.statusCode, 409, refused.body)
      assert.match(refused.body, /explicit version request/)
    }
  } finally {
    await owner.query(replaceInstruction, [projectId, producer, originalTurn.instruction])
  }
}

const setImplementationBranch =
  'UPDATE sophia.founder_build_transfer_grants SET implementation_branch=$2 WHERE grant_id=$1'
const namedBranchConstraint = 'founder_build_transfer_named_branch'
const isolatedBranchTrigger = 'founder_build_transfer_branch_isolation'
const preexistingBranchConflicts = ['HEAD', 'Main', 'MaIn/Review']

async function checkPreexistingBranchGrants(owner: pg.Pool, grantId: string, check: () => Promise<void>) {
  for (const branch of preexistingBranchConflicts) {
    await withPreexistingBranchGrant(owner, grantId, branch, check)
  }
}

async function withPreexistingBranchGrant(owner: pg.Pool, grantId: string, branch: string, check: () => Promise<void>) {
  const connection = await owner.connect()
  try {
    // Install a pre-upgrade row in this disposable database, then restore enforcement for new writes.
    await connection.query('BEGIN')
    await connection.query('ALTER TABLE sophia.founder_build_transfer_grants DISABLE TRIGGER ' + isolatedBranchTrigger)
    await connection.query('ALTER TABLE sophia.founder_build_transfer_grants DROP CONSTRAINT ' + namedBranchConstraint)
    await connection.query(setImplementationBranch, [grantId, branch])
    await connection.query(
      'ALTER TABLE sophia.founder_build_transfer_grants ADD CONSTRAINT ' +
        namedBranchConstraint +
        ' CHECK(sophia.founder_build_named_branch(implementation_branch)) NOT VALID',
    )
    await connection.query('ALTER TABLE sophia.founder_build_transfer_grants ENABLE TRIGGER ' + isolatedBranchTrigger)
    await connection.query('COMMIT')
  } catch (error) {
    await connection.query('ROLLBACK')
    throw error
  } finally {
    connection.release()
  }
  try {
    await check()
  } finally {
    await owner.query(setImplementationBranch, [grantId, implementationBranch])
    await owner.query('ALTER TABLE sophia.founder_build_transfer_grants VALIDATE CONSTRAINT ' + namedBranchConstraint)
  }
}

async function checkBranchSeal(owner: pg.Pool, grantId: string, seal: () => Promise<LightMyRequestResponse>) {
  const invalidNames = ['HEAD', '@', '@{-1}', '-invalid', 'finch/.hidden', 'finch/ref.lock', 'finch//duplicate']
  for (const invalid of invalidNames) {
    await assert.rejects(owner.query(setImplementationBranch, [grantId, invalid]), {
      code: '23514',
      constraint: namedBranchConstraint,
    })
  }
  const baseRefConflicts = ['main', 'Main', 'MAIN', 'main/review', 'MaIn/Review']
  const isolationError = { code: '23514', constraint: isolatedBranchTrigger }
  for (const branch of baseRefConflicts) {
    await assert.rejects(owner.query(setImplementationBranch, [grantId, branch]), isolationError)
  }
  await assert.rejects(
    owner.query(
      `INSERT INTO sophia.founder_build_transfer_grants
       SELECT project_id,session_id,approval_id,grant_id,source_package_sha256,behavior_sha256,test_vectors_sha256,
        'Main',run_local_tests,enabled,expires_at
       FROM sophia.founder_build_transfer_grants WHERE grant_id=$1`,
      [grantId],
    ),
    isolationError,
  )
  const ancestorCollision = await owner.query<{ isolated: boolean }>(
    'SELECT sophia.founder_build_isolated_branch($1,$2) AS isolated',
    ['Release', 'release/Main'],
  )
  assert.equal(ancestorCollision.rows[0]?.isolated, false)
  await checkPreexistingBranchGrants(owner, grantId, async () => {
    assert.equal((await seal()).statusCode, 404)
  })
  return { invalidNames, baseRefConflicts }
}

async function checkSealedBranch(
  f: TransferFixture,
  grantId: string,
  transferPath: string,
  receipt: FounderBuildTransferReceipt,
  replay: () => Promise<LightMyRequestResponse>,
) {
  await checkPreexistingBranchGrants(f.owner, grantId, async () => {
    for (const suffix of ['', '/bundle', '/files/instructions']) {
      assert.equal((await f.request(transferPath + suffix)).statusCode, 404)
    }
    assert.equal((await f.freshRead(f.sessionPath + '/handoff/' + f.approval.id + '/transfers')).statusCode, 404)
    assert.equal((await replay()).statusCode, 404)
    const stored = await f.owner.query<{ manifest: object; sha256: string; manifest_sha256: string }>(
      'SELECT manifest,sha256,manifest_sha256 FROM sophia.founder_build_transfers WHERE id=$1',
      [receipt.id],
    )
    assert.deepEqual(stored.rows, [
      { manifest: receipt.manifest, sha256: receipt.sha256, manifest_sha256: receipt.manifestSha256 },
    ])
  })
}

async function prepareTransfer(
  f: TransferFixture,
  root: string,
  legacy: FounderBuildExport,
  grantId: string,
  releaseId: string,
) {
  const { owner, request, founder, editor } = f
  const begin = { expectedRevision: 6, exportId: legacy.id, exportSha256: legacy.sha256 }
  const transfers = root + '/transfers'
  assert.equal((await request(transfers, begin)).statusCode, 404)
  await installTransferGrant(f, grantId)
  assert.equal((await request(transfers, begin)).statusCode, 404)
  await owner.query('UPDATE sophia.founder_build_transfer_grants SET source_package_sha256=$2 WHERE grant_id=$1', [
    grantId,
    f.source.sha256,
  ])
  assert.equal((await request(transfers, begin)).statusCode, 409)
  await owner.query('UPDATE sophia.founder_build_transfer_grants SET test_vectors_sha256=$2 WHERE grant_id=$1', [
    grantId,
    sha(f.original.vectors),
  ])
  assert.equal((await request(transfers, { ...begin, additionalSourceIds: [releaseId] })).statusCode, 422)
  assert.equal((await request(transfers, { ...begin, exportId: randomUUID() })).statusCode, 404)
  assert.equal((await request(transfers, begin, editor)).statusCode, 404)
  await checkExplicitEvidenceFence(f, transfers, begin)
  const branchNames = await checkBranchSeal(owner, grantId, () => request(transfers, begin))
  const prepareKey = randomUUID()
  const replay = () => request(transfers, begin, founder, prepareKey)
  const done = await replay()
  assert.equal(done.statusCode, 200, done.body)
  const receipt = done.json<FounderBuildTransferReceipt>()
  assert.equal(receipt.revision, 7)
  const transferPath = transfers + '/' + receipt.id
  assert.equal((await replay()).body, done.body)
  assert.equal((await request(transfers, { ...begin, expectedRevision: 7 }, founder, prepareKey)).statusCode, 409)
  const historical = (await request(transferPath)).json<FounderBuildTransferStatus>()
  assert.equal(historical.currentReturnScope, 'render_only')
  assert.equal(historical.sourceCheck, 'awaiting_full_transfer_return')
  const foundBeforeReturn = await f.freshRead(transfers)
  assert.equal(foundBeforeReturn.statusCode, 200, foundBeforeReturn.body)
  assert.deepEqual(foundBeforeReturn.json(), historical)
  await checkSealedBranch(f, grantId, transferPath, receipt, replay)
  assert.equal((await replay()).body, done.body)
  const branchBoundary = {
    ...branchNames,
    preexistingBranchConflicts,
    blockedStatus: { seal: 404, status: 404, bundle: 404, instructions: 404, prepareReplay: 404 },
    restoredPrepareReplay: 200,
  }
  return { historical, receipt, transferPath, branchBoundary }
}

function installTransferGrant(f: TransferFixture, grantId: string) {
  return f.owner.query(
    `INSERT INTO sophia.founder_build_transfer_grants
      (project_id,session_id,approval_id,grant_id,source_package_sha256,behavior_sha256,test_vectors_sha256,
       implementation_branch,run_local_tests,enabled,expires_at)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,true,true,now()+interval '1 hour')`,
    [
      f.projectId,
      f.sessionId,
      f.approval.id,
      grantId,
      f.b3PackageSha256,
      sha(f.original.behavior),
      'a'.repeat(64),
      implementationBranch,
    ],
  )
}

async function recordTransfer(
  f: TransferFixture,
  transferPath: string,
  receipt: FounderBuildTransferReceipt,
  legacy: FounderBuildExport,
  {
    grantId,
    git,
    origin,
  }: { grantId: string; git: Awaited<ReturnType<typeof prepareVerifierGitFixture>>; origin: string },
) {
  const { request, founder, editor, owner } = f
  const transfers = f.sessionPath + '/handoff/' + f.approval.id + '/transfers'
  const report = {
    transferSha256: receipt.sha256,
    evidence: {
      expectedRevision: 7,
      exportId: legacy.id,
      exportSha256: legacy.sha256,
      repositoryId: repository.repositoryId,
      candidateSha: git.candidateSha,
      mergeSha: git.mergeSha,
      deployedSha: git.mergeSha,
      deploymentReference: origin,
    },
  }
  const returnPath = transferPath + '/returns'
  assert.equal((await request(returnPath, { ...report, transferSha256: f.b3PackageSha256 })).statusCode, 409)
  assert.equal((await request(returnPath, report, editor)).statusCode, 404)
  assert.equal((await request(transfers + '/' + randomUUID() + '/returns', report)).statusCode, 404)
  const returnKey = randomUUID()
  const returnRequest = () => request(returnPath, report, founder, returnKey)
  await checkPreexistingBranchGrants(owner, grantId, async () => {
    assert.equal((await returnRequest()).statusCode, 404)
  })
  const saved = await returnRequest()
  assert.equal(saved.statusCode, 200, saved.body)
  const returned = saved.json<FounderBuildTransferReturn>()
  assert.equal(returned.transferSha256, receipt.sha256)
  await checkPreexistingBranchGrants(owner, grantId, async () => {
    assert.equal((await returnRequest()).statusCode, 404)
  })
  assert.equal((await returnRequest()).body, saved.body)
  assert.equal(
    (
      await request(
        returnPath,
        {
          ...report,
          evidence: { ...report.evidence, candidateSha: 'e'.repeat(40) },
        },
        founder,
        returnKey,
      )
    ).statusCode,
    409,
  )
  return returned
}

async function checkTransferReviewBoundary(
  f: TransferFixture,
  root: string,
  transferPath: string,
  returned: FounderBuildTransferReturn,
  old: FounderBuildVerificationTarget,
) {
  const { request, editor } = f
  const now = (await request(transferPath)).json<FounderBuildTransferStatus>()
  assert.equal(now.currentReturn?.id, returned.return.id)
  assert.equal(now.currentReturnScope, 'full_transfer')
  assert.equal(now.sourceCheck, 'awaiting_full_transfer_source_review')
  const a82 = (await request(root + '/destination/source-evidence')).json<FounderBuildSourceDestination>()
  const verification = a82.destination.verification
  assert.ok(verification)
  assert.equal(verification.currentReturnId, returned.return.id)
  assert.deepEqual(verification.checks, { sourceReview: 'pending', deployedApp: 'pending' })
  assert.equal(verification.status, 'reported')
  const historicalSource = a82.sourceEvidenceReceipts[0]
  assert.equal(historicalSource?.matchAtRecord, 'matched')
  const cannotReview = { ...old, returnId: returned.return.id, candidateSha: returned.return.candidateSha ?? '' }
  const excluded = await installReviewer(f, cannotReview, editor, 'source_review')
  const a82Access = root + '/verifications/source-evidence?returnId=' + returned.return.id
  assert.equal((await request(a82Access, undefined, editor)).statusCode, 404)
  assert.equal(
    (
      await request(
        root + '/verifications/source-evidence',
        {
          verification: {
            expectedRevision: 8,
            returnId: returned.return.id,
            kind: 'source_review',
            outcome: 'passed',
            scenario: 'Prior scope',
            expected: 'Full transfer identity',
            observed: 'Only the A68 digest is available here',
          },
          sourceObservation: {
            observedExportManifestSha256: old.exportSha256,
            reviewedCandidateSha: cannotReview.candidateSha,
          },
        },
        editor,
      )
    ).statusCode,
    404,
  )
  await f.owner.query('UPDATE sophia.founder_build_verification_grants SET enabled=false WHERE id=$1', [
    excluded.rows[0]?.id,
  ])

  return { now, a82 }
}

async function retainReadback(bytes: { bundle: Buffer; instructions: string }, readback: object) {
  const out = process.env.SOPHIA_TEST_FOUNDER_TRANSFER_EVIDENCE
  if (out) {
    await Promise.all([
      writeFile(join(out, 'finch-B2.sophia-build-transfer.json'), bytes.bundle),
      writeFile(join(out, 'finch-B2.build-brief.txt'), bytes.instructions),
      writeFile(join(out, 'finch-full-transfer-readback.json'), JSON.stringify(readback, null, 2) + '\n'),
    ])
  }
}

async function checkTransferDiscovery(f: TransferFixture, lookup: string, known: FounderBuildTransferStatus) {
  const { owner, freshRead, sessionPath, otherApprovalId, projectId, sessionId, approval, editor } = f
  const state = () =>
    owner.query(
      `SELECT
        (SELECT revision FROM sophia.founder_build_bindings WHERE (project_id,session_id,approval_id)=($1,$2,$3)),
        (SELECT count(*) FROM sophia.founder_build_transfers WHERE (project_id,session_id,approval_id)=($1,$2,$3)) AS transfers,
        (SELECT count(*) FROM sophia.founder_build_returns WHERE (project_id,session_id,approval_id)=($1,$2,$3)) AS returns,
        (SELECT count(*) FROM sophia.founder_build_transfer_grants WHERE (project_id,session_id,approval_id)=($1,$2,$3)) AS grants,
        (SELECT count(*) FROM sophia.managed_explore_requests WHERE project_id=$1) AS requests,
        (SELECT count(*) FROM sophia.managed_explore_dispatch_turns WHERE (project_id,session_id)=($1,$2)) AS dispatches`,
      [projectId, sessionId, approval.id],
    )
  const before = (await state()).rows
  const found = await freshRead(lookup)
  assert.equal(found.statusCode, 200, found.body)
  assert.equal(found.headers['cache-control'], 'private, no-store')
  assert.deepEqual(found.json(), known)
  assert.equal(known.transfer.manifest.versionId, approval.versionId)
  assert.notEqual(known.transfer.manifest.versionId, f.b3.id)

  const unsealedB3Path = sessionPath + '/handoff/' + otherApprovalId + '/transfers'
  const b3 = await freshRead(unsealedB3Path)
  assert.equal(b3.statusCode, 200, b3.body)
  assert.equal(b3.headers['cache-control'], 'private, no-store')
  assert.deepEqual(b3.json(), { transfer: null })
  for (const path of [lookup, unsealedB3Path]) {
    assert.equal((await freshRead(path, editor)).statusCode, 404)
  }
  for (const id of [projectId, sessionId, approval.id]) {
    assert.equal((await freshRead(lookup.replace(id, randomUUID()))).statusCode, 404)
  }
  const after = (await state()).rows
  assert.deepEqual(after, before)
  return {
    recoveredB2: found.json<FounderBuildTransferStatus>(),
    otherApprovalId,
    unsealedB3: b3.json<unknown>(),
    before,
    after,
  }
}

export async function exerciseFounderBuildTransfer(f: TransferFixture) {
  const checkout = await createVerifierCheckout()
  try {
    const serving = await createVerifierServing(checkout, f.owner)
    try {
      return await exerciseTransfer(f, checkout, serving)
    } finally {
      await serving.close()
    }
  } finally {
    await checkout.close()
  }
}

async function checkEffectScope(
  { owner, request, freshRead }: TransferFixture,
  transferPath: string,
  lookup: string,
  { grantId, bytes }: { grantId: string; bytes: Buffer },
) {
  await owner.query('UPDATE sophia.founder_build_transfer_grants SET run_local_tests=false WHERE grant_id=$1', [
    grantId,
  ])
  assert.equal((await request(transferPath + '/bundle')).statusCode, 409)
  assert.equal((await freshRead(lookup)).statusCode, 409)
  await owner.query('UPDATE sophia.founder_build_transfer_grants SET run_local_tests=true WHERE grant_id=$1', [grantId])
  assert.deepEqual((await request(transferPath + '/bundle')).rawPayload, bytes)
}

async function checkUnsealedTransfer(f: TransferFixture, lookup: string) {
  const unsealed = await f.freshRead(lookup)
  assert.equal(unsealed.statusCode, 200, unsealed.body)
  assert.deepEqual(unsealed.json(), { transfer: null })
}

async function exerciseTransfer(
  f: TransferFixture,
  checkout: VerifierCheckout,
  serving: Awaited<ReturnType<typeof createVerifierServing>>,
) {
  const { owner, request, projectId, sessionPath, founder, approval } = f
  const root = sessionPath + '/handoff/' + approval.id
  const lookup = root + '/transfers'
  await checkUnsealedTransfer(f, lookup)
  const newBrief = await request('/api/v1/projects/' + projectId + '/mission/entries', {
    kind: 'expectation',
    epistemic: 'reported',
    text: 'UNRELATED-NEW-FINCH-BRIEF',
  })
  assert.equal(newBrief.statusCode, 202, newBrief.body)
  const { canary, releaseId } = await clearPersonalCarry(f)
  const { grant, legacy, legacyRequest, exportKey, renderedOnly } = await bindLegacyExport(f, root, checkout.seedCommit)
  const old = await seedOldReview(f, root, legacy)
  const { historical, receipt, transferPath, branchBoundary } = await prepareTransfer(
    f,
    root,
    legacy,
    grant.id,
    releaseId,
  )
  const bytes = await checkTransferBytes(f, transferPath, receipt, canary, checkout.seedCommit)
  await checkEffectScope(f, transferPath, lookup, { grantId: grant.id, bytes: bytes.bundle })
  const artifact = await readFile(new URL('./full-verifier-app.ts', import.meta.url))
  const git = await prepareVerifierGitFixture(checkout, bytes.bundle, implementationBranch, artifact)
  const active = await serving.start(1)
  const returned = await recordTransfer(f, transferPath, receipt, legacy, {
    grantId: grant.id,
    git,
    origin: active.client.origin,
  })
  const { now, a82 } = await checkTransferReviewBoundary(f, root, transferPath, returned, old)
  const discovery = await checkTransferDiscovery(f, lookup, now)
  await owner.query('UPDATE sophia.founder_build_grants SET enabled=false WHERE id=$1', [grant.id])
  assert.equal((await f.freshRead(lookup)).statusCode, 404)
  await owner.query('UPDATE sophia.founder_build_grants SET enabled=true WHERE id=$1', [grant.id])
  assert.deepEqual((await f.freshRead(lookup)).json(), now)
  assert.equal((await request(root + '/exports', legacyRequest, founder, exportKey)).body, renderedOnly.body)
  await retainReadback(bytes, {
    receipt,
    legacy,
    historical,
    returned,
    now,
    a82,
    discovery,
    branchBoundary: {
      ...branchBoundary,
      blockedStatus: { ...branchBoundary.blockedStatus, return: 404, returnReplay: 404 },
    },
    b3: f.b3,
    revokedCarry: releaseId,
  })
  await exerciseFullVerifier(f, root, transferPath, returned, { git, bundle: bytes.bundle, serving, active })
  return transferPath
}
